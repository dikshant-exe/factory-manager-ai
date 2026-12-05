import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { buildWeeklyBuckets, fitsForecastDecimal, mondayUtc, predictsShortage, projectWeeklyTrend, shouldForecastShortage, warehouseStockKey } from "@/features/forecasting/statistics";
import type { ForecastHorizon } from "@/features/forecasting/schemas";

const D = Prisma.Decimal;
const WEEK = 7 * 86_400_000;
const WINDOW_WEEKS = 26;
const WINDOW_DAYS = WINDOW_WEEKS * 7;
const SOURCE_LIMIT = 5_000;
const SUPPORTED_EVENTS = ["SALE_CONFIRMED", "PURCHASE_RECEIVED", "EXPENSE_RECORDED", "STOCK_RECEIVED", "STOCK_REDUCED", "STOCK_ADJUSTED", "STOCK_TRANSFERRED"] as const;

type Tx = Prisma.TransactionClient;
type CurrencyValue = { id: string; occurredAt: Date; currency: string; amount: Prisma.Decimal; eventId: string | null };
type SourceEvent = { id: string; eventType: string; sourceEntityType: string; sourceEntityId: string };

function eventLookup(events: SourceEvent[]) {
  const map = new Map<string, SourceEvent[]>();
  for (const event of events) {
    const key = `${event.sourceEntityType}:${event.sourceEntityId}`;
    map.set(key, [...(map.get(key) ?? []), event]);
  }
  return (type: string, id: string, preference: readonly string[]) => {
    const matches = map.get(`${type}:${id}`) ?? [];
    return preference.map((preferred) => matches.find((event) => event.eventType === preferred)?.id).find(Boolean) ?? matches[0]?.id ?? null;
  };
}

function seriesJson(points: { step: number; value: Prisma.Decimal; lower: Prisma.Decimal; upper: Prisma.Decimal; weeklyRate: Prisma.Decimal; weeklyLower: Prisma.Decimal; weeklyUpper: Prisma.Decimal }[], forecastStart: Date, remaining?: (value: Prisma.Decimal) => Prisma.Decimal) {
  return points.map((point) => {
    const periodStart = new Date(forecastStart.getTime() + (point.step - 1) * WEEK);
    return {
      periodStart: periodStart.toISOString(),
      value: point.value.toFixed(4),
      lower: point.lower.toFixed(4),
      upper: point.upper.toFixed(4),
      weeklyRate: point.weeklyRate.toFixed(4),
      weeklyLower: point.weeklyLower.toFixed(4),
      weeklyUpper: point.weeklyUpper.toFixed(4),
      ...(remaining ? { remaining: remaining(point.value).toFixed(4) } : {}),
    };
  });
}

function forecastGroup(input: {
  kind: "DEMAND" | "INVENTORY_SHORTAGE" | "CASH_FLOW" | "SALES_TREND" | "PURCHASE_COST";
  dimensionKey: string; label: string; unit: string; currency?: string; values: Prisma.Decimal[]; activeWeeks: number;
  evidenceEventIds: string[]; horizonWeeks: number; horizonDays: number; forecastStart: Date; allowNegative?: boolean; stockOnHand?: Prisma.Decimal;
}) {
  const daysInFinalPeriod = input.horizonDays - (input.horizonWeeks - 1) * 7;
  const projection = projectWeeklyTrend(input.values, input.activeWeeks, input.horizonWeeks, input.allowNegative, daysInFinalPeriod);
  const fitsColumns = !!projection && [projection.total, projection.lowerTotal, projection.upperTotal].every(fitsForecastDecimal);
  const warning = !projection
    ? `Insufficient history: requires at least 12 weekly observations and 4 active weeks; observed ${input.values.length} weeks and ${input.activeWeeks} active weeks.`
    : !fitsColumns
      ? "Forecast unavailable: the projected values exceed the supported financial or quantity precision."
    : input.kind === "INVENTORY_SHORTAGE" && input.stockOnHand && predictsShortage(input.stockOnHand, projection.upperTotal)
      ? `Shortage risk: the upper demand estimate exceeds current on-hand stock (${input.stockOnHand.toFixed(4)} ${input.unit}). No replenishment is assumed.`
      : undefined;
  return {
    kind: input.kind,
    dimensionKey: input.dimensionKey,
    label: input.label.slice(0, 180),
    unit: input.unit.slice(0, 24),
    currency: input.currency,
    sampleSize: input.values.length,
    confidence: fitsColumns ? projection!.confidence : new D(0),
    method: "OLS_WEEKLY_TREND_V1",
    forecast: projection && fitsColumns ? {
      points: seriesJson(projection.points, input.forecastStart, input.stockOnHand ? (demand) => input.stockOnHand!.sub(demand) : undefined),
      activeWeeks: input.activeWeeks,
      ...(input.stockOnHand !== undefined ? { stockOnHand: input.stockOnHand.toFixed(4) } : {}),
      totalUncertainty: { lower: projection.lowerTotal.toFixed(4), upper: projection.upperTotal.toFixed(4) },
    } : { points: [], activeWeeks: input.activeWeeks },
    predictedTotal: fitsColumns ? projection!.total : undefined,
    lowerBound: fitsColumns ? projection!.lowerTotal : undefined,
    upperBound: fitsColumns ? projection!.upperTotal : undefined,
    warning,
    evidenceEventIds: input.evidenceEventIds.slice(0, 100),
  };
}

async function loadForecastFacts(tx: Tx, organizationId: string, windowStart: Date, windowEnd: Date, asOf: Date) {
  const where = { organizationId, occurredAt: { gte: windowStart, lt: windowEnd } };
  const [events, sales, saleLines, expenses, purchases, purchaseLines, movements, stockRows, products] = await Promise.all([
    tx.businessEvent.findMany({ where: { organizationId, eventType: { in: [...SUPPORTED_EVENTS] }, createdAt: { gte: windowStart } }, orderBy: { createdAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true } }),
    tx.sale.findMany({
      where: { ...where, status: { in: ["CONFIRMED", "FULFILLED"] } }, orderBy: { occurredAt: "desc" }, take: SOURCE_LIMIT,
      select: { id: true, occurredAt: true, currency: true, totalAmount: true },
    }),
    tx.saleItem.findMany({ where: { organizationId, sale: { organizationId, status: { in: ["CONFIRMED", "FULFILLED"] }, occurredAt: { gte: windowStart, lt: windowEnd } } }, orderBy: { sale: { occurredAt: "desc" } }, take: SOURCE_LIMIT, include: { sale: { select: { id: true, occurredAt: true, warehouseId: true, warehouse: { select: { name: true } } } }, product: { select: { id: true, name: true, sku: true, unit: true, type: true, isActive: true } } } }),
    tx.expense.findMany({ where, orderBy: { occurredAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, occurredAt: true, currency: true, amount: true } }),
    tx.purchase.findMany({ where: { organizationId, status: "RECEIVED", receivedAt: { gte: windowStart, lt: windowEnd } }, orderBy: { receivedAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, occurredAt: true, receivedAt: true, currency: true, totalAmount: true } }),
    tx.purchaseItem.findMany({ where: { organizationId, purchase: { organizationId, status: "RECEIVED", receivedAt: { gte: windowStart, lt: windowEnd } } }, orderBy: { purchase: { receivedAt: "desc" } }, take: SOURCE_LIMIT, include: { purchase: { select: { id: true, occurredAt: true, receivedAt: true, currency: true } } } }),
    tx.inventoryMovement.findMany({ where: { organizationId, occurredAt: { lt: asOf } }, orderBy: { occurredAt: "desc" }, take: SOURCE_LIMIT, select: { id: true, productId: true, warehouseId: true, sourceWarehouseId: true, type: true, quantity: true, occurredAt: true } }),
    tx.$queryRaw<Array<{ productId: string; warehouseId: string; quantity: string }>>`
      SELECT "productId", "warehouseId", SUM(delta)::text AS quantity FROM (
        SELECT "productId", "warehouseId", CASE
          WHEN "type" = 'RECEIPT'::"InventoryMovementType" THEN "quantity"
          WHEN "type" = 'ISSUE'::"InventoryMovementType" THEN -"quantity"
          WHEN "type" = 'ADJUSTMENT'::"InventoryMovementType" THEN "quantity"
          WHEN "type" = 'TRANSFER'::"InventoryMovementType" THEN "quantity"
          ELSE 0 END AS delta
        FROM "InventoryMovement" WHERE "organizationId" = ${organizationId}::uuid AND "occurredAt" <= ${asOf}
        UNION ALL
        SELECT "productId", "sourceWarehouseId" AS "warehouseId", -"quantity" AS delta
        FROM "InventoryMovement" WHERE "organizationId" = ${organizationId}::uuid AND "occurredAt" <= ${asOf} AND "type" = 'TRANSFER'::"InventoryMovementType"
      ) ledger GROUP BY "productId", "warehouseId"`,
    tx.product.findMany({ where: { organizationId, type: "FINISHED_GOOD" }, select: { id: true, name: true, sku: true, unit: true, isActive: true } }),
  ]);
  const eventIdFor = eventLookup(events);
  const eligibleSales = sales.map((sale) => ({ ...sale, eventId: eventIdFor("Sale", sale.id, ["SALE_CONFIRMED"]) })).filter((sale) => sale.eventId);
  const eligibleSaleLines = saleLines.map((line) => ({ ...line, occurredAt: line.sale.occurredAt, eventId: eventIdFor("Sale", line.sale.id, ["SALE_CONFIRMED"]) })).filter((line) => line.eventId);
  const eligibleExpenses = expenses.map((expense) => ({ ...expense, eventId: eventIdFor("Expense", expense.id, ["EXPENSE_RECORDED"]) })).filter((expense) => expense.eventId);
  const eligiblePurchases = purchases.map((purchase) => ({ ...purchase, eventId: eventIdFor("Purchase", purchase.id, ["PURCHASE_RECEIVED"]) })).filter((purchase) => purchase.eventId);
  const eligiblePurchaseLines = purchaseLines.map((line) => ({ ...line, occurredAt: line.purchase.receivedAt ?? line.purchase.occurredAt, currency: line.purchase.currency.trim(), eventId: eventIdFor("Purchase", line.purchase.id, ["PURCHASE_RECEIVED"]) })).filter((line) => line.eventId);
  const eligibleMovements = movements.map((movement) => ({ ...movement, eventId: eventIdFor("InventoryMovement", movement.id, []) }));
  const quality = [
    { source: "sales", loaded: sales.length, evidenceLinked: eligibleSales.length, truncated: sales.length === SOURCE_LIMIT },
    { source: "sale lines", loaded: saleLines.length, evidenceLinked: eligibleSaleLines.length, truncated: saleLines.length === SOURCE_LIMIT },
    { source: "expenses", loaded: expenses.length, evidenceLinked: eligibleExpenses.length, truncated: expenses.length === SOURCE_LIMIT },
    { source: "received purchases", loaded: purchases.length, evidenceLinked: eligiblePurchases.length, truncated: purchases.length === SOURCE_LIMIT },
    { source: "purchase lines", loaded: purchaseLines.length, evidenceLinked: eligiblePurchaseLines.length, truncated: purchaseLines.length === SOURCE_LIMIT },
    { source: "inventory ledger", loaded: movements.length, evidenceLinked: eligibleMovements.filter((item) => item.eventId).length, truncated: movements.length === SOURCE_LIMIT },
    { source: "source events", loaded: events.length, evidenceLinked: 0, truncated: events.length === SOURCE_LIMIT },
  ];
  return { events, sales: eligibleSales, saleLines: eligibleSaleLines, expenses: eligibleExpenses, purchases: eligiblePurchases, purchaseLines: eligiblePurchaseLines, movements: eligibleMovements, stockRows, products, quality, windowEnd };
}

function aggregateFacts(data: Awaited<ReturnType<typeof loadForecastFacts>>, windowStart: Date, horizonDays: number, forecastStart: Date) {
  const horizonWeeks = Math.ceil(horizonDays / 7);
  const candidates: ReturnType<typeof forecastGroup>[] = [];
  const saleCurrencies = new Set(data.sales.map((sale) => sale.currency.trim()));
  for (const currency of saleCurrencies) {
    const rows = data.sales.filter((sale) => sale.currency.trim() === currency).map((sale) => ({ occurredAt: sale.occurredAt, amount: sale.totalAmount, eventId: sale.eventId }));
    const buckets = buildWeeklyBuckets(rows, windowStart, data.windowEnd, (row) => row.occurredAt, (row) => row.amount);
    candidates.push(forecastGroup({ kind: "SALES_TREND", dimensionKey: currency, label: `Sales revenue · ${currency}`, unit: currency, currency, ...buckets, horizonWeeks, horizonDays, forecastStart }));
  }

  const demandByProduct = new Map<string, { product: (typeof data.products)[number]; rows: { occurredAt: Date; amount: Prisma.Decimal; eventId: string; warehouseId: string | null; warehouseName: string | null }[] }>();
  const productMap = new Map(data.products.map((product) => [product.id, product]));
  for (const line of data.saleLines) {
    if (line.product.type !== "FINISHED_GOOD") continue;
    const entry = demandByProduct.get(line.productId) ?? { product: productMap.get(line.productId) ?? line.product, rows: [] };
    entry.rows.push({ occurredAt: line.occurredAt, amount: line.quantity, eventId: line.eventId!, warehouseId: line.sale.warehouseId, warehouseName: line.sale.warehouse?.name ?? null });
    demandByProduct.set(line.productId, entry);
  }
  const allDemandRows = [...demandByProduct.values()].sort((a, b) => b.rows.length - a.rows.length || a.product.sku.localeCompare(b.product.sku));
  const demandRows = allDemandRows.slice(0, 12);
  const stockByProduct = new Map(data.stockRows.map((row) => [warehouseStockKey(row.productId, row.warehouseId), new D(row.quantity)]));
  const movementEvidence = new Map<string, string[]>();
  for (const movement of data.movements) if (movement.eventId) {
    for (const warehouseId of new Set([movement.warehouseId, movement.type === "TRANSFER" ? movement.sourceWarehouseId : null].filter((id): id is string => !!id))) {
      const key = `${movement.productId}:${warehouseId}`;
      movementEvidence.set(key, [...(movementEvidence.get(key) ?? []), movement.eventId]);
    }
  }
  for (const entry of demandRows) {
    const product = entry.product;
    const buckets = buildWeeklyBuckets(entry.rows, windowStart, data.windowEnd, (row) => row.occurredAt, (row) => row.amount);
    const evidenceEventIds = [...new Set([...buckets.evidenceEventIds, ...(movementEvidence.get(product.id) ?? []).slice(0, 20)])].slice(0, 100);
    candidates.push(forecastGroup({ kind: "DEMAND", dimensionKey: product.id, label: `${product.name} · ${product.sku}`, unit: product.unit, ...buckets, evidenceEventIds, horizonWeeks, horizonDays, forecastStart }));
    if (product.isActive) {
      const byWarehouse = new Map<string, { name: string; rows: typeof entry.rows }>();
      for (const row of entry.rows) {
        const warehouseId = row.warehouseId;
        if (warehouseId === null || !shouldForecastShortage(product.isActive, warehouseId)) continue;
        const warehouseName = row.warehouseName ?? "Warehouse";
        const group = byWarehouse.get(warehouseId) ?? { name: warehouseName, rows: [] };
        group.rows.push(row);
        byWarehouse.set(warehouseId, group);
      }
      for (const [warehouseId, group] of byWarehouse) {
        const warehouseBuckets = buildWeeklyBuckets(group.rows, windowStart, data.windowEnd, (row) => row.occurredAt, (row) => row.amount);
        const stock = stockByProduct.get(warehouseStockKey(product.id, warehouseId)) ?? new D(0);
        const warehouseEvidence = [...new Set([...warehouseBuckets.evidenceEventIds, ...(movementEvidence.get(`${product.id}:${warehouseId}`) ?? []).slice(0, 20)])].slice(0, 100);
        candidates.push(forecastGroup({ kind: "INVENTORY_SHORTAGE", dimensionKey: `${product.id}:${warehouseId}`, label: `${product.name} · ${product.sku} · ${group.name}`, unit: product.unit, ...warehouseBuckets, evidenceEventIds: warehouseEvidence, horizonWeeks, horizonDays, forecastStart, stockOnHand: stock }));
      }
    }
  }

  const currencies = new Set([...data.sales.map((row) => row.currency.trim()), ...data.expenses.map((row) => row.currency.trim()), ...data.purchases.map((row) => row.currency.trim())]);
  const cashflowFacts: CurrencyValue[] = [
    ...data.sales.map((row) => ({ id: row.id, occurredAt: row.occurredAt, currency: row.currency.trim(), amount: row.totalAmount, eventId: row.eventId })),
    ...data.expenses.map((row) => ({ id: row.id, occurredAt: row.occurredAt, currency: row.currency.trim(), amount: row.amount.neg(), eventId: row.eventId })),
    ...data.purchases.map((row) => ({ id: row.id, occurredAt: row.receivedAt ?? row.occurredAt, currency: row.currency.trim(), amount: row.totalAmount.neg(), eventId: row.eventId })),
  ];
  for (const currency of currencies) {
    const rows = cashflowFacts.filter((row) => row.currency === currency);
    const buckets = buildWeeklyBuckets(rows, windowStart, data.windowEnd, (row) => row.occurredAt, (row) => row.amount);
    candidates.push(forecastGroup({ kind: "CASH_FLOW", dimensionKey: currency, label: `Recorded net movement · ${currency}`, unit: currency, currency, ...buckets, horizonWeeks, horizonDays, forecastStart, allowNegative: true }));
  }

  const costByCurrency = new Set(data.purchaseLines.map((line) => line.currency));
  for (const currency of costByCurrency) {
    const rows = data.purchaseLines.filter((line) => line.currency === currency).map((line) => ({ occurredAt: line.occurredAt, amount: line.quantity.mul(line.unitCost), eventId: line.eventId! }));
    const buckets = buildWeeklyBuckets(rows, windowStart, data.windowEnd, (row) => row.occurredAt, (row) => row.amount);
    candidates.push(forecastGroup({ kind: "PURCHASE_COST", dimensionKey: currency, label: `Received purchase costs · ${currency}`, unit: currency, currency, ...buckets, horizonWeeks, horizonDays, forecastStart }));
  }
  return {
    candidates,
    demandQuality: { source: "finished-goods demand series", loaded: allDemandRows.length, evidenceLinked: demandRows.length, truncated: allDemandRows.length > demandRows.length },
  };
}

export async function generateOrganizationForecast(horizonDays: ForecastHorizon) {
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const forecastStart = new Date();
    const windowEnd = mondayUtc(forecastStart);
    const windowStart = new Date(windowEnd.getTime() - WINDOW_WEEKS * WEEK);
    const data = await loadForecastFacts(tx, actor.organizationId, windowStart, windowEnd, forecastStart);
    const aggregate = aggregateFacts(data, windowStart, horizonDays, forecastStart);
    const candidates = aggregate.candidates;
    const run = await tx.forecastRun.create({
      data: { organizationId: actor.organizationId, generatedByUserId: actor.userId, windowDays: WINDOW_DAYS, windowStart, windowEnd, horizonDays, methodVersion: "OLS_WEEKLY_TREND_V1", dataQuality: [...data.quality, aggregate.demandQuality] as Prisma.InputJsonValue },
      select: { id: true, organizationId: true, createdAt: true },
    });
    const snapshots = candidates.map((candidate) => ({
      id: randomUUID(), organizationId: actor.organizationId, runId: run.id, kind: candidate.kind, dimensionKey: candidate.dimensionKey,
      label: candidate.label, unit: candidate.unit, currency: candidate.currency ?? null, sampleSize: candidate.sampleSize,
      confidence: candidate.confidence, method: candidate.method, forecast: candidate.forecast as Prisma.InputJsonValue,
      predictedTotal: candidate.predictedTotal ?? null, lowerBound: candidate.lowerBound ?? null, upperBound: candidate.upperBound ?? null, warning: candidate.warning ?? null,
    }));
    if (snapshots.length) await tx.forecastSnapshot.createMany({ data: snapshots });
    const evidence = candidates.flatMap((candidate, index) => candidate.evidenceEventIds.map((eventId) => ({
      id: randomUUID(), organizationId: actor.organizationId, snapshotId: snapshots[index]!.id, eventId,
    })));
    if (evidence.length) await tx.forecastEvidence.createMany({ data: evidence, skipDuplicates: true });
    const forecastsCreated = snapshots.length;
    return { runId: run.id, generatedAt: run.createdAt, forecastsCreated, horizonDays, dataQuality: [...data.quality, aggregate.demandQuality] };
  });
}
