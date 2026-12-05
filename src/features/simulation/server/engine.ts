import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { isInventoryHistoryComplete, simulateFinancialScenario, simulateInventoryScenario } from "@/features/simulation/calculations";
import { warehouseLedgerBalanceQuery } from "@/features/simulation/server/inventory-ledger-query";
import { classifyBatchReplay } from "@/features/simulation/idempotency";
import { simulationConfigurationSchema, type SimulationConfiguration } from "@/features/simulation/schemas";
import { warehouseStockKey } from "@/features/forecasting/statistics";

const D = Prisma.Decimal;
const BASELINE_DAYS = 180;
const SOURCE_LIMIT = 5_000;
const INVENTORY_IMPACT_LIMIT = 250;
const EVENTS = ["SALE_CONFIRMED", "PURCHASE_RECEIVED", "EXPENSE_RECORDED", "STOCK_RECEIVED", "STOCK_REDUCED", "STOCK_ADJUSTED", "STOCK_TRANSFERRED"] as const;
type Tx = Prisma.TransactionClient;

type SourceEvent = { id: string; eventType: string; sourceEntityType: string; sourceEntityId: string };
function eventLookup(events: SourceEvent[]) {
  const bySource = new Map<string, SourceEvent[]>();
  for (const event of events) {
    const key = `${event.sourceEntityType}:${event.sourceEntityId}`;
    const values = bySource.get(key) ?? [];
    values.push(event);
    bySource.set(key, values);
  }
  return (type: string, id: string, preferred: readonly string[] = []) => {
    const matches = bySource.get(`${type}:${id}`) ?? [];
    return preferred.map((eventType) => matches.find((event) => event.eventType === eventType)?.id).find(Boolean) ?? matches[0]?.id ?? null;
  };
}

function isUniqueCollision(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function json(value: unknown) {
  return value as Prisma.InputJsonValue;
}

async function loadSimulationData(tx: Tx, organizationId: string, start: Date, end: Date, asOf: Date) {
  const [organization, events, sales, saleLines, purchaseLines, expenses, movements, balances] = await Promise.all([
    tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { defaultCurrency: true } }),
    tx.businessEvent.findMany({ where: { organizationId, eventType: { in: [...EVENTS] }, createdAt: { gte: start, lte: asOf } }, orderBy: { createdAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true } }),
    tx.sale.findMany({ where: { organizationId, status: { in: ["CONFIRMED", "FULFILLED"] }, occurredAt: { gte: start, lte: end } }, orderBy: { occurredAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, occurredAt: true, currency: true, subtotal: true, discountAmount: true } }),
    tx.saleItem.findMany({ where: { organizationId, sale: { organizationId, status: { in: ["CONFIRMED", "FULFILLED"] }, occurredAt: { gte: start, lte: end } } }, orderBy: { sale: { occurredAt: "desc" } }, take: SOURCE_LIMIT, include: { sale: { select: { id: true, occurredAt: true, currency: true, warehouseId: true, warehouse: { select: { name: true } } } }, product: { select: { id: true, name: true, sku: true, unit: true, isActive: true } } } }),
    tx.purchaseItem.findMany({ where: { organizationId, purchase: { organizationId, status: "RECEIVED", receivedAt: { gte: start, lte: end } } }, orderBy: { purchase: { receivedAt: "desc" } }, take: SOURCE_LIMIT, include: { purchase: { select: { id: true, supplierId: true, supplier: { select: { name: true } }, currency: true, receivedAt: true } } } }),
    tx.expense.findMany({ where: { organizationId, occurredAt: { gte: start, lte: end } }, orderBy: { occurredAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, category: true, currency: true, amount: true } }),
    tx.inventoryMovement.findMany({ where: { organizationId, occurredAt: { lte: asOf } }, orderBy: { occurredAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, productId: true, warehouseId: true, sourceWarehouseId: true, type: true, occurredAt: true } }),
    tx.$queryRaw<Array<{ productId: string; warehouseId: string; quantity: string }>>(warehouseLedgerBalanceQuery(organizationId, asOf)),
  ]);
  const getEvent = eventLookup(events);
  const eligibleSales = sales.map((item) => ({ ...item, eventId: getEvent("Sale", item.id, ["SALE_CONFIRMED"]) })).filter((item) => item.eventId);
  const eligibleLines = saleLines.map((item) => ({ ...item, eventId: getEvent("Sale", item.sale.id, ["SALE_CONFIRMED"]) })).filter((item) => item.eventId);
  const eligiblePurchases = purchaseLines.map((item) => ({ ...item, eventId: getEvent("Purchase", item.purchase.id, ["PURCHASE_RECEIVED"]) })).filter((item) => item.eventId);
  const eligibleExpenses = expenses.map((item) => ({ ...item, eventId: getEvent("Expense", item.id, ["EXPENSE_RECORDED"]) })).filter((item) => item.eventId);
  const eligibleMovements = movements.map((item) => ({ ...item, eventId: getEvent("InventoryMovement", item.id) }));
  return {
    defaultCurrency: organization.defaultCurrency.trim(),
    sales: eligibleSales,
    saleLines: eligibleLines,
    purchaseLines: eligiblePurchases,
    expenses: eligibleExpenses,
    movements: eligibleMovements,
    stock: new Map(balances.map((item) => [warehouseStockKey(item.productId, item.warehouseId), new D(item.quantity)])),
    saleLineSourceComplete: isInventoryHistoryComplete(saleLines.length, events.length, SOURCE_LIMIT),
    quality: [
      { source: "sales", loaded: sales.length, evidenceLinked: eligibleSales.length, truncated: sales.length === SOURCE_LIMIT },
      { source: "sale lines", loaded: saleLines.length, evidenceLinked: eligibleLines.length, truncated: saleLines.length === SOURCE_LIMIT },
      { source: "received purchase lines", loaded: purchaseLines.length, evidenceLinked: eligiblePurchases.length, truncated: purchaseLines.length === SOURCE_LIMIT },
      { source: "expenses", loaded: expenses.length, evidenceLinked: eligibleExpenses.length, truncated: expenses.length === SOURCE_LIMIT },
      { source: "movement evidence", loaded: movements.length, evidenceLinked: eligibleMovements.filter((item) => item.eventId).length, truncated: movements.length === SOURCE_LIMIT },
      { source: "business events", loaded: events.length, evidenceLinked: 0, truncated: events.length === SOURCE_LIMIT },
      { source: "current stock balance groups", loaded: balances.length, evidenceLinked: 0, truncated: false },
    ],
  };
}

function configurationFromJson(value: Prisma.JsonValue): SimulationConfiguration {
  return simulationConfigurationSchema.parse(value);
}

async function runsForRequest(requestKey: string, scenarioIds: string[]) {
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => tx.simulationRun.findMany({
    where: { organizationId: actor.organizationId, requestKey, scenarioId: { in: scenarioIds } },
    select: { id: true, scenarioId: true },
  }));
}

export async function runSimulationBatch(requestKey: string, scenarioIds: string[]) {
  try {
    return await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
      const existing = await tx.simulationRun.findMany({ where: { organizationId: actor.organizationId, requestKey, scenarioId: { in: scenarioIds } }, select: { id: true, scenarioId: true } });
      const replayState = classifyBatchReplay(existing.map((item) => item.scenarioId), scenarioIds);
      if (replayState === "DUPLICATE") {
        return { requestKey, runIds: existing.map((item) => item.id), baselineDays: BASELINE_DAYS };
      }
      if (replayState === "CONFLICT") throw new Error("SIM:This request key is already associated with a different scenario selection. Refresh and run again.");
      const scenarios = await tx.simulationScenario.findMany({ where: { organizationId: actor.organizationId, id: { in: scenarioIds }, isArchived: false }, orderBy: { createdAt: "asc" } });
      if (scenarios.length !== scenarioIds.length) throw new Error("One or more selected scenarios are unavailable in this organization.");
      const asOf = new Date();
      const baselineStart = new Date(asOf.getTime() - BASELINE_DAYS * 86_400_000);
      const data = await loadSimulationData(tx, actor.organizationId, baselineStart, asOf, asOf);
      const runIds: string[] = [];
      for (const scenario of scenarios) {
        const configuration = configurationFromJson(scenario.configuration);
        if (configuration.supplierId && !(await tx.supplier.findFirst({ where: { id: configuration.supplierId, organizationId: actor.organizationId }, select: { id: true } }))) throw new Error("A selected supplier is no longer available in this organization. Edit the scenario before running it.");
        const financial = simulateFinancialScenario({
          sales: data.sales.map((item) => ({ currency: item.currency, subtotal: item.subtotal, discountAmount: item.discountAmount })),
          saleLines: data.saleLines.map((item) => ({ productId: item.productId, productName: item.product.name, sku: item.product.sku, quantity: item.quantity, currency: item.sale.currency })),
          purchaseLines: data.purchaseLines.map((item) => ({ supplierId: item.purchase.supplierId, supplierName: item.purchase.supplier.name, currency: item.purchase.currency, quantity: item.quantity, unitCost: item.unitCost })),
          expenses: data.expenses.map((item) => ({ category: item.category, currency: item.currency, amount: item.amount })),
          configuration,
          baselineDays: BASELINE_DAYS,
          defaultCurrency: data.defaultCurrency,
        });
        const inventory = simulateInventoryScenario({
          saleLines: data.saleLines.map((item) => ({ productId: item.productId, productName: item.product.name, sku: item.product.sku, unit: item.product.unit, isActive: item.product.isActive, warehouseId: item.sale.warehouseId, warehouseName: item.sale.warehouse?.name ?? null, occurredAt: item.sale.occurredAt, quantity: item.quantity, eventId: item.eventId! })),
          stockByWarehouse: data.stock,
          asOf,
          salesVolumePercent: configuration.salesVolumePercent,
          historyComplete: data.saleLineSourceComplete,
        }).sort((a, b) => a.dimensionKey.localeCompare(b.dimensionKey));
        const inventorySnapshotData = inventory.slice(0, INVENTORY_IMPACT_LIMIT);
        const quality = [...data.quality, { source: "inventory impact dimensions", loaded: inventory.length, evidenceLinked: inventorySnapshotData.length, truncated: inventory.length > INVENTORY_IMPACT_LIMIT }];
        const run = await tx.simulationRun.create({ data: {
          organizationId: actor.organizationId, scenarioId: scenario.id, scenarioName: scenario.name, scenarioVersion: scenario.version, requestKey,
          executedByUserId: actor.userId, baselineStart, baselineEnd: asOf, baselineDays: BASELINE_DAYS,
          methodVersion: "DETERMINISTIC_SCENARIO_V1", configuration: json({ scenarioType: scenario.type, assumptions: configuration }), dataQuality: json(quality),
        }, select: { id: true } });
        runIds.push(run.id);
        const financialSnapshots = financial.map((result) => ({ id: randomUUID(), organizationId: actor.organizationId, runId: run.id, type: "FINANCIAL" as const, dimensionKey: result.dimensionKey, currency: result.currency, result: json(result) }));
        const inventorySnapshot = { id: randomUUID(), organizationId: actor.organizationId, runId: run.id, type: "INVENTORY" as const, dimensionKey: "product-warehouse", currency: null, result: json({ available: inventorySnapshotData.some((item) => item.available), impacts: inventorySnapshotData, warning: inventory.length ? null : "No eligible finished-goods sales with assigned warehouses were found in the comparison window.", omittedImpacts: Math.max(0, inventory.length - inventorySnapshotData.length) }) };
        await tx.simulationSnapshot.createMany({ data: [...financialSnapshots, inventorySnapshot] });
        const financialEvidenceByCurrency = new Map(financial.map((result) => [result.currency, new Set<string>()]));
        for (const item of data.sales) financialEvidenceByCurrency.get(item.currency.trim())?.add(item.eventId!);
        for (const item of data.purchaseLines) financialEvidenceByCurrency.get(item.purchase.currency.trim())?.add(item.eventId!);
        for (const item of data.expenses) financialEvidenceByCurrency.get(item.currency.trim())?.add(item.eventId!);
        const evidence = financialSnapshots.flatMap((snapshot) => [...(financialEvidenceByCurrency.get(snapshot.currency!.trim()) ?? [])].slice(0, 100).map((eventId) => ({ id: randomUUID(), organizationId: actor.organizationId, snapshotId: snapshot.id, eventId })));
        const inventoryEvidence = new Set<string>();
        for (const item of inventorySnapshotData) for (const eventId of item.evidenceEventIds) inventoryEvidence.add(eventId);
        const inventoryKeys = new Set(inventorySnapshotData.map((item) => item.dimensionKey));
        for (const item of data.movements) if (item.eventId) {
          const destinationKey = warehouseStockKey(item.productId, item.warehouseId);
          const sourceKey = item.type === "TRANSFER" && item.sourceWarehouseId ? warehouseStockKey(item.productId, item.sourceWarehouseId) : null;
          if (inventoryKeys.has(destinationKey) || (sourceKey && inventoryKeys.has(sourceKey))) inventoryEvidence.add(item.eventId);
        }
        evidence.push(...[...inventoryEvidence].slice(0, 100).map((eventId) => ({ id: randomUUID(), organizationId: actor.organizationId, snapshotId: inventorySnapshot.id, eventId })));
        if (evidence.length) await tx.simulationEvidence.createMany({ data: evidence, skipDuplicates: true });
      }
      return { requestKey, runIds, baselineDays: BASELINE_DAYS };
    }, Prisma.TransactionIsolationLevel.RepeatableRead);
  } catch (error) {
    if (!isUniqueCollision(error)) throw error;
    const existing = await runsForRequest(requestKey, scenarioIds);
    if (classifyBatchReplay(existing.map((item) => item.scenarioId), scenarioIds) !== "DUPLICATE") throw error;
    return { requestKey, runIds: existing.map((item) => item.id), baselineDays: BASELINE_DAYS };
  }
}
