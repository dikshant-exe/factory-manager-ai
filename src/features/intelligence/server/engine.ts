import "server-only";

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { analyzeBusinessTrends, analyzeExpenses, analyzeInventory, analyzePurchasePrices, analyzeSales, analyzeSuppliers, findInsufficientHistory, type ExpenseFact, type MovementFact, type PurchaseFact, type SaleFact, type ThresholdFact } from "@/features/intelligence/analyzers";
import { analyzerNameSchema, analysisFindingSchema } from "@/features/intelligence/schemas";
import type { OrganizationRole } from "@/lib/auth/authorization-policy";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { persistFindings } from "@/features/intelligence/persistence";

type AnalyzerName = z.infer<typeof analyzerNameSchema> | "businessTrends";
type Actor = { organizationId: string; userId: string; role: OrganizationRole };
type Tx = Prisma.TransactionClient;
const dayMs = 86_400_000;

function indexEvents(events: { id: string; eventType: string; sourceEntityType: string; sourceEntityId: string; payload: Prisma.JsonValue; createdAt: Date }[]) {
  const bySource = new Map<string, typeof events>();
  for (const event of events) { const key = `${event.sourceEntityType}:${event.sourceEntityId}`; const list = bySource.get(key) ?? []; list.push(event); bySource.set(key, list); }
  for (const list of bySource.values()) list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return (type: string, id: string, preference: readonly string[] = []) => {
    const list = bySource.get(`${type}:${id}`) ?? [];
    for (const eventType of preference) { const match = list.find((item) => item.eventType === eventType); if (match) return match.id; }
    return list.at(-1)?.id ?? null;
  };
}

async function loadData(tx: Tx, organizationId: string, now: Date, selected: Set<AnalyzerName>) {
  const since = new Date(now.getTime() - 180 * dayMs);
  const needsExpenses = selected.has("expenses") || selected.has("businessTrends");
  const needsPurchases = selected.has("purchasePrices") || selected.has("suppliers");
  const needsSales = selected.has("sales") || selected.has("businessTrends");
  const needsInventory = selected.has("inventory");
  const sourceTypes = [
    ...(needsExpenses ? ["Expense"] : []),
    ...(needsPurchases ? ["Purchase"] : []),
    ...(needsSales ? ["Sale"] : []),
    ...(needsInventory ? ["InventoryMovement", "Product"] : []),
  ];
  const [events, expenses, purchases, sales, movements, thresholdEvents] = await Promise.all([
    sourceTypes.length ? tx.businessEvent.findMany({ where: { organizationId, createdAt: { gte: since }, sourceEntityType: { in: sourceTypes } }, orderBy: { createdAt: "desc" }, take: 5000, select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, payload: true, createdAt: true } }) : Promise.resolve([]),
    needsExpenses ? tx.expense.findMany({ where: { organizationId, occurredAt: { gte: since, lte: now } }, orderBy: { occurredAt: "desc" }, take: 1000, select: { id: true, category: true, description: true, amount: true, occurredAt: true, supplierId: true, currency: true } }) : Promise.resolve([]),
    needsPurchases ? tx.purchaseItem.findMany({ where: { organizationId, purchase: { organizationId, status: "RECEIVED", occurredAt: { gte: since, lte: now } } }, orderBy: { purchase: { occurredAt: "desc" } }, take: 2000, include: { product: { select: { id: true, name: true, sku: true } }, purchase: { include: { supplier: { select: { id: true, name: true } } } } } }) : Promise.resolve([]),
    needsSales ? tx.sale.findMany({ where: { organizationId, status: { in: ["CONFIRMED", "FULFILLED"] }, occurredAt: { gte: since, lte: now } }, orderBy: { occurredAt: "desc" }, take: 1000, include: { items: { include: { product: { select: { id: true, name: true } } } } } }) : Promise.resolve([]),
    needsInventory ? tx.inventoryMovement.findMany({ where: { organizationId, type: { in: ["ISSUE", "ADJUSTMENT"] }, occurredAt: { gte: since, lte: now } }, orderBy: { occurredAt: "desc" }, take: 2000, include: { product: { select: { id: true, name: true, sku: true, reorderLevel: true } }, warehouse: { select: { id: true, name: true } } } }) : Promise.resolve([]),
    needsInventory ? tx.businessEvent.findMany({ where: { organizationId, eventType: "INVENTORY_REORDER_THRESHOLD_REACHED", createdAt: { gte: since, lte: now } }, orderBy: { createdAt: "desc" }, take: 1000, select: { id: true, payload: true, createdAt: true } }) : Promise.resolve([]),
  ]);
  const eventId = indexEvents(events);
  const expenseFacts: ExpenseFact[] = expenses.map((row) => ({ ...row, eventId: eventId("Expense", row.id, ["EXPENSE_RECORDED"]) }));
  const purchaseFacts: PurchaseFact[] = purchases.map((row) => ({ id: row.id, productId: row.productId, productName: row.product.name, sku: row.product.sku, supplierId: row.purchase.supplierId, supplierName: row.purchase.supplier.name, purchaseId: row.purchaseId, occurredAt: row.purchase.occurredAt, quantity: row.quantity, unitCost: row.unitCost, currency: row.purchase.currency.trim(), eventId: eventId("Purchase", row.purchaseId, ["PURCHASE_RECEIVED"]) }));
  const saleFacts: SaleFact[] = sales.map((row) => ({ id: row.id, occurredAt: row.occurredAt, totalAmount: row.totalAmount, currency: row.currency.trim(), eventId: eventId("Sale", row.id, ["SALE_CONFIRMED"]), items: row.items.map((item) => ({ productId: item.productId, productName: item.product.name, quantity: item.quantity })) }));
  const movementFacts: MovementFact[] = movements.map((row) => ({ id: row.id, productId: row.productId, productName: row.product.name, sku: row.product.sku, warehouseId: row.warehouseId, warehouseName: row.warehouse.name, type: row.type, quantity: row.quantity, occurredAt: row.occurredAt, eventId: eventId("InventoryMovement", row.id), isSaleMovement: row.saleItemId !== null, isPurchaseMovement: row.purchaseItemId !== null, reorderLevel: row.product.reorderLevel }));
  const thresholdFacts: ThresholdFact[] = thresholdEvents.flatMap((row) => {
    const parsed = z.object({ productId: z.string().uuid(), productName: z.string(), warehouseId: z.string().uuid(), warehouseName: z.string() }).safeParse(row.payload);
    return parsed.success ? [{ ...parsed.data, occurredAt: row.createdAt, eventId: row.id }] : [];
  });
  const coverageLimits = [
    ...(events.length === 5000 ? ["Event evidence reached the 5,000-record scan limit."] : []),
    ...(needsExpenses && expenses.length === 1000 ? ["Expense history reached the 1,000-record scan limit."] : []),
    ...(needsPurchases && purchases.length === 2000 ? ["Purchase lines reached the 2,000-record scan limit."] : []),
    ...(needsSales && sales.length === 1000 ? ["Sales history reached the 1,000-record scan limit."] : []),
    ...(needsInventory && movements.length === 2000 ? ["Inventory movements reached the 2,000-record scan limit."] : []),
    ...(needsInventory && thresholdEvents.length === 1000 ? ["Low-stock events reached the 1,000-record scan limit."] : []),
  ];
  return { expenseFacts, purchaseFacts, saleFacts, movementFacts, thresholdFacts, coverageLimits };
}

function analyzerResults(data: Awaited<ReturnType<typeof loadData>>, names: Set<AnalyzerName>, now: Date) {
  const results = [];
  if (names.has("expenses")) results.push(...analyzeExpenses(data.expenseFacts, now));
  if (names.has("purchasePrices")) results.push(...analyzePurchasePrices(data.purchaseFacts, now));
  if (names.has("suppliers")) results.push(...analyzeSuppliers(data.purchaseFacts, now));
  if (names.has("sales")) results.push(...analyzeSales(data.saleFacts, now));
  if (names.has("inventory")) results.push(...analyzeInventory(data.movementFacts, data.thresholdFacts, now));
  if (names.has("businessTrends")) results.push(...analyzeBusinessTrends(data.expenseFacts, data.saleFacts, now));
  return results.map((item) => analysisFindingSchema.parse(item));
}

export async function analyzeOrganization(names?: readonly AnalyzerName[]) {
  const selected = new Set<AnalyzerName>(names ?? ["expenses", "purchasePrices", "suppliers", "sales", "inventory", "businessTrends"]);
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const now = new Date(); const data = await loadData(tx, actor.organizationId, now, selected);
    const findings = analyzerResults(data, selected, now); const persisted = await persistFindings(tx, actor, findings);
    const insufficient = findInsufficientHistory(data.expenseFacts, data.purchaseFacts, data.saleFacts, data.movementFacts, data.thresholdFacts, now);
    return { evaluatedRules: findings.length, persistedFindings: persisted, insufficient, coverageLimits: data.coverageLimits };
  });
}

export async function analyzeWithinTransaction(tx: Tx, actor: Actor, eventType: string) {
  const names: AnalyzerName[] = eventType === "EXPENSE_RECORDED" ? ["expenses", "businessTrends"]
    : eventType === "PURCHASE_RECEIVED" ? ["purchasePrices", "suppliers"]
      : eventType === "SALE_CONFIRMED" ? ["sales", "businessTrends"]
        : ["inventory"];
  const selected = new Set<AnalyzerName>(names);
  const now = new Date(); const data = await loadData(tx, actor.organizationId, now, selected);
  await persistFindings(tx, actor, analyzerResults(data, selected, now));
}
