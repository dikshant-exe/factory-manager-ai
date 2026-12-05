import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@/generated/prisma/client";
import { analyzeBusinessTrends, analyzeExpenses, analyzeInventory, analyzePurchasePrices, analyzeSales, analyzeSuppliers, findInsufficientHistory, type ExpenseFact, type MovementFact, type PurchaseFact, type SaleFact, type ThresholdFact } from "@/features/intelligence/analyzers";
import { persistFindings } from "@/features/intelligence/persistence";
import { acknowledgeFindingInTransaction, resolveFindingInTransaction } from "@/features/intelligence/lifecycle";
import type { analysisFindingSchema } from "@/features/intelligence/schemas";
import type { z } from "zod";

const D = Prisma.Decimal;
const now = new Date("2026-12-05T00:00:00.000Z");
const event = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dateAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

test("expense analyzer finds large spend, category changes and possible duplicates with cited events", () => {
  const rows: ExpenseFact[] = Array.from({ length: 5 }, (_, i) => ({ id: `base-${i}`, category: "MAINTENANCE", description: `Repair ${i}`, amount: new D("100"), occurredAt: dateAgo(80 - i * 10), supplierId: "supplier", eventId: event(i + 1), currency: "USD" }));
  rows.push({ id: "large", category: "MAINTENANCE", description: "Large repair", amount: new D("500"), occurredAt: dateAgo(1), supplierId: "supplier", eventId: event(6), currency: "USD" });
  rows.push({ id: "repeat-a", category: "OTHER", description: "Same invoice", amount: new D("45.50"), occurredAt: dateAgo(3), supplierId: "supplier", eventId: event(7), currency: "USD" });
  rows.push({ id: "repeat-b", category: "OTHER", description: "Same invoice", amount: new D("45.50"), occurredAt: dateAgo(1), supplierId: "supplier", eventId: event(8), currency: "USD" });
  for (let i = 0; i < 3; i++) rows.push({ id: `old-${i}`, category: "UTILITIES", description: "Utility bill", amount: new D("100"), occurredAt: dateAgo(40 + i), supplierId: null, eventId: event(9 + i), currency: "USD" });
  for (let i = 0; i < 3; i++) rows.push({ id: `new-${i}`, category: "UTILITIES", description: "Utility bill", amount: new D("150"), occurredAt: dateAgo(2 + i), supplierId: null, eventId: event(12 + i), currency: "USD" });
  const findings = analyzeExpenses(rows, now);
  assert.ok(findings.some((item) => item.rule === "expense.large_outlier" && item.financialImpact === "400.0000"));
  assert.ok(findings.some((item) => item.rule === "expense.category_increase" && item.financialImpact === "150.0000"));
  assert.ok(findings.some((item) => item.rule === "expense.possible_duplicate"));
  assert.ok(findings.every((item) => item.evidenceEventIds.length > 0));
});

test("purchase and supplier comparisons use Decimal price deltas and sufficient comparable records", () => {
  const facts: PurchaseFact[] = [
    ...[1, 2].map((n) => ({ id: `a-${n}`, productId: "product", productName: "Steel", sku: "ST-1", supplierId: "supplier-a", supplierName: "Supplier A", purchaseId: `pa-${n}`, occurredAt: dateAgo(20 + n), quantity: new D("1"), unitCost: new D("0.10"), currency: "USD", eventId: event(n) })),
    ...[3, 4].map((n) => ({ id: `b-${n}`, productId: "product", productName: "Steel", sku: "ST-1", supplierId: "supplier-b", supplierName: "Supplier B", purchaseId: `pb-${n}`, occurredAt: dateAgo(n), quantity: new D("3"), unitCost: new D(n === 3 ? "0.20" : "0.10"), currency: "USD", eventId: event(n) })),
  ];
  const priceFindings = analyzePurchasePrices(facts, now);
  const price = priceFindings.find((item) => item.rule === "purchase.unit_price_increase");
  assert.equal(price?.financialImpact, "0.3000");
  assert.equal(price?.calculation.additionalCost, "0.3");
  const supplier = analyzeSuppliers(facts, now).find((item) => item.rule === "supplier.comparable_price_spread");
  assert.ok(supplier);
  assert.equal(supplier?.financialImpact, "0.1500");
  assert.equal(supplier?.evidenceEventIds.length, 4);
});

test("supplier analyzer labels material purchasing pattern changes without claiming cost impact", () => {
  const facts: PurchaseFact[] = [];
  for (let i = 0; i < 3; i++) facts.push({ id: `prior-${i}`, productId: `p-${i}`, productName: "Material", sku: "M", supplierId: "supplier", supplierName: "Supplier", purchaseId: `old-${i}`, occurredAt: dateAgo(35 + i), quantity: new D("1"), unitCost: new D("100"), currency: "USD", eventId: event(70 + i) });
  for (let i = 0; i < 3; i++) facts.push({ id: `current-${i}`, productId: `p-${i}`, productName: "Material", sku: "M", supplierId: "supplier", supplierName: "Supplier", purchaseId: `new-${i}`, occurredAt: dateAgo(1 + i), quantity: new D("1"), unitCost: new D("200"), currency: "USD", eventId: event(73 + i) });
  const finding = analyzeSuppliers(facts, now).find((item) => item.rule === "supplier.purchase_pattern_change");
  assert.equal(finding?.impactKind, "UNQUANTIFIED");
  assert.equal(finding?.calculation.currentPurchaseCount, "3");
  assert.equal(finding?.evidenceEventIds.length, 6);
});

test("sales analyzer detects a supported revenue drop and product quantity change", () => {
  const rows: SaleFact[] = [];
  for (let i = 0; i < 3; i++) rows.push({ id: `prior-${i}`, occurredAt: dateAgo(40 + i), totalAmount: new D("200"), currency: "USD", eventId: event(20 + i), items: [{ productId: "product", productName: "Motor", quantity: new D("10") }] });
  for (let i = 0; i < 3; i++) rows.push({ id: `current-${i}`, occurredAt: dateAgo(1 + i), totalAmount: new D("100"), currency: "USD", eventId: event(23 + i), items: [{ productId: "product", productName: "Motor", quantity: new D("5") }] });
  const findings = analyzeSales(rows, now);
  assert.ok(findings.some((item) => item.rule === "sales.revenue_trend" && item.financialImpact === "300.0000"));
  assert.ok(findings.some((item) => item.rule === "sales.product_demand_change"));
  assert.ok(findings.every((item) => item.evidenceEventIds.length > 0));
});

test("business trend analyzer identifies revenue-expense divergence without calculating profit", () => {
  const sales: SaleFact[] = [];
  const expenses: ExpenseFact[] = [];
  for (let i = 0; i < 3; i++) {
    sales.push({ id: `s-old-${i}`, occurredAt: dateAgo(40 + i), totalAmount: new D("200"), currency: "USD", eventId: event(80 + i), items: [] });
    sales.push({ id: `s-new-${i}`, occurredAt: dateAgo(1 + i), totalAmount: new D("100"), currency: "USD", eventId: event(83 + i), items: [] });
    expenses.push({ id: `e-old-${i}`, category: "OTHER", description: "Expense", amount: new D("100"), occurredAt: dateAgo(40 + i), supplierId: null, eventId: event(86 + i), currency: "USD" });
    expenses.push({ id: `e-new-${i}`, category: "OTHER", description: "Expense", amount: new D("150"), occurredAt: dateAgo(1 + i), supplierId: null, eventId: event(89 + i), currency: "USD" });
  }
  const finding = analyzeBusinessTrends(expenses, sales, now)[0];
  assert.equal(finding?.impactKind, "UNQUANTIFIED");
  assert.equal(finding?.financialImpact, null);
  assert.equal(finding?.calculation.currentExpenses, "450");
  assert.equal(finding?.evidenceEventIds.length, 12);
});

test("inventory rules detect repeated manual reductions, adjustment outliers and recurring threshold crossings", () => {
  const moves: MovementFact[] = [];
  for (let i = 0; i < 5; i++) moves.push({ id: `adjust-${i}`, productId: "product", productName: "Steel", sku: "ST-1", warehouseId: "warehouse", warehouseName: "Main", type: "ADJUSTMENT", quantity: new D("2"), occurredAt: dateAgo(60 - i), eventId: event(30 + i), isSaleMovement: false, isPurchaseMovement: false, reorderLevel: new D("0") });
  moves.push({ id: "large-adjust", productId: "product", productName: "Steel", sku: "ST-1", warehouseId: "warehouse", warehouseName: "Main", type: "ADJUSTMENT", quantity: new D("20"), occurredAt: dateAgo(1), eventId: event(35), isSaleMovement: false, isPurchaseMovement: false, reorderLevel: new D("0") });
  for (let i = 0; i < 3; i++) moves.push({ id: `issue-${i}`, productId: "product", productName: "Steel", sku: "ST-1", warehouseId: "warehouse", warehouseName: "Main", type: "ISSUE", quantity: new D("1"), occurredAt: dateAgo(i + 1), eventId: event(36 + i), isSaleMovement: false, isPurchaseMovement: false, reorderLevel: new D("0") });
  const thresholds: ThresholdFact[] = [1, 2].map((n) => ({ productId: "product", productName: "Steel", warehouseId: "warehouse", warehouseName: "Main", occurredAt: dateAgo(n), eventId: event(40 + n) }));
  const findings = analyzeInventory(moves, thresholds, now);
  assert.ok(findings.some((item) => item.rule === "inventory.adjustment_outlier"));
  assert.ok(findings.some((item) => item.rule === "inventory.repeated_reductions"));
  assert.ok(findings.some((item) => item.rule === "inventory.recurring_low_stock"));
});

test("analyzers return no alerts without event evidence or sufficient history", () => {
  const expense: ExpenseFact = { id: "one", category: "OTHER", description: "single record", amount: new D("9999"), occurredAt: dateAgo(1), supplierId: null, eventId: null, currency: "USD" };
  const purchase: PurchaseFact = { id: "one", productId: "p", productName: "P", sku: "P", supplierId: "s", supplierName: "S", purchaseId: "po", occurredAt: dateAgo(1), quantity: new D("1"), unitCost: new D("999"), currency: "USD", eventId: null };
  assert.deepEqual(analyzeExpenses([expense], now), []);
  assert.deepEqual(analyzePurchasePrices([purchase], now), []);
  assert.deepEqual(analyzeSuppliers([purchase], now), []);
  assert.deepEqual(analyzeSales([], now), []);
  assert.deepEqual(analyzeInventory([], [], now), []);
  assert.ok(findInsufficientHistory([expense], [purchase], [], [], [], now).includes("expense baselines"));
});

test("insufficient-history reporting evaluates comparable groups, not just organization-wide row counts", () => {
  const rows: ExpenseFact[] = Array.from({ length: 6 }, (_, i) => ({ id: `expense-${i}`, category: `CATEGORY_${i}`, description: "Expense", amount: new D("10"), occurredAt: dateAgo(i), supplierId: null, eventId: event(110 + i), currency: "USD" }));
  assert.ok(findInsufficientHistory(rows, [], [], [], [], now).includes("expense baselines"));
});

test("finding persistence is organization-scoped and repeated scans deduplicate history", async () => {
  const organizationId = "00000000-0000-4000-8000-000000000101"; const userId = "00000000-0000-4000-8000-000000000102";
  const candidate: z.infer<typeof analysisFindingSchema> = { key: "intelligence:v1:test:stable", rule: "test.rule", detectedAt: now, title: "Evidence finding", explanation: "Verified evidence supports this review.", nextAction: "Review the source.", severity: "MEDIUM", impactKind: "UNQUANTIFIED", confidence: "0.8000", financialImpact: null, currency: null, calculation: { records: "2" }, evidenceEventIds: [event(50)] };
  const saved = new Map<string, Record<string, unknown>>(); const activities = new Set<string>(); const evidenceScopes: unknown[] = []; let upserts = 0;
  const tx = {
    businessEvent: { findMany: async (args: unknown) => { evidenceScopes.push(args); return [{ id: event(50) }]; } },
    businessFinding: {
      findUnique: async ({ where }: { where: { organizationId_idempotencyKey: { organizationId: string; idempotencyKey: string } } }) => saved.get(`${where.organizationId_idempotencyKey.organizationId}:${where.organizationId_idempotencyKey.idempotencyKey}`) ?? null,
      upsert: async ({ where, create }: { where: { organizationId_idempotencyKey: { organizationId: string; idempotencyKey: string } }; create: Record<string, unknown> }) => { upserts++; const key = `${where.organizationId_idempotencyKey.organizationId}:${where.organizationId_idempotencyKey.idempotencyKey}`; const row = saved.get(key) ?? { ...create, id: "00000000-0000-4000-8000-000000000150", status: "OPEN" }; saved.set(key, row); return { id: row.id }; },
    },
    businessEventEvidence: { createMany: async () => ({ count: 1 }) },
    intelligenceFindingActivity: { createMany: async ({ data }: { data: { idempotencyKey: string }[] }) => { for (const item of data) activities.add(item.idempotencyKey); return { count: 1 }; } },
  } as unknown as Prisma.TransactionClient;
  assert.equal(await persistFindings(tx, { organizationId, userId }, [candidate]), 1);
  assert.equal(await persistFindings(tx, { organizationId, userId }, [candidate]), 1);
  assert.equal(upserts, 2);
  assert.equal(activities.size, 1);
  assert.ok(evidenceScopes.every((scope) => JSON.stringify(scope).includes(organizationId)));
});

test("finding persistence rejects evidence outside the active organization", async () => {
  const candidate: z.infer<typeof analysisFindingSchema> = { key: "intelligence:v1:test:foreign", rule: "test.rule", detectedAt: now, title: "Foreign evidence", explanation: "Evidence test.", nextAction: "Review.", severity: "HIGH", impactKind: "UNQUANTIFIED", confidence: "0.8000", financialImpact: null, currency: null, calculation: {}, evidenceEventIds: [event(60)] };
  let findingWrites = 0;
  const tx = { businessEvent: { findMany: async ({ where }: { where: { organizationId: string } }) => where.organizationId === "org-current" ? [] : [{ id: event(60) }] }, businessFinding: { upsert: async () => { findingWrites++; return { id: event(61) }; } } } as unknown as Prisma.TransactionClient;
  assert.equal(await persistFindings(tx, { organizationId: "org-current", userId: "actor" }, [candidate]), 0);
  assert.equal(findingWrites, 0);
});

test("a still-detected resolved finding reopens with fresh acknowledgement state and lifecycle history", async () => {
  const organizationId = event(120); const findingId = event(121); const eventId = event(122);
  const candidate: z.infer<typeof analysisFindingSchema> = { key: "intelligence:v1:test:reopen", rule: "test.rule", detectedAt: now, title: "Reopened condition", explanation: "Evidence still supports this condition.", nextAction: "Review again.", severity: "HIGH", impactKind: "UNQUANTIFIED", confidence: "0.8000", financialImpact: null, currency: null, calculation: {}, evidenceEventIds: [eventId] };
  let updated: Record<string, unknown> | undefined; let activity: string | undefined;
  const tx = {
    businessEvent: { findMany: async () => [{ id: eventId }] },
    businessFinding: {
      findUnique: async () => ({ id: findingId, title: candidate.title, explanation: `${candidate.explanation}\n\nRecommended review: ${candidate.nextAction}`, severity: candidate.severity, impactKind: candidate.impactKind, financialImpact: null, impactCurrency: null, confidence: new D(candidate.confidence), calculation: candidate.calculation, status: "RESOLVED" }),
      upsert: async ({ update }: { update: Record<string, unknown> }) => { updated = update; return { id: findingId }; },
    },
    businessEventEvidence: { createMany: async () => ({ count: 1 }) },
    intelligenceFindingActivity: { createMany: async ({ data }: { data: { activity: string }[] }) => { activity = data[0]?.activity; return { count: 1 }; } },
  } as unknown as Prisma.TransactionClient;
  await persistFindings(tx, { organizationId, userId: event(123) }, [candidate]);
  assert.equal(updated?.status, "OPEN");
  assert.equal(updated?.resolvedAt, null);
  assert.equal(updated?.acknowledgedAt, null);
  assert.equal(updated?.acknowledgedByUserId, null);
  assert.equal(activity, "REOPENED");
});

test("acknowledgement and resolution scope reads, writes and audit actors to authenticated identity", async () => {
  const findingId = event(101); const organizationId = event(102); const userId = event(103);
  const readScopes: unknown[] = []; const writes: unknown[] = []; const activities: unknown[] = [];
  const tx = {
    businessFinding: {
      findFirst: async (args: unknown) => { readScopes.push(args); return { id: findingId, status: "OPEN", acknowledgedAt: null }; },
      updateMany: async (args: unknown) => { writes.push(args); return { count: 1 }; },
    },
    intelligenceFindingActivity: { createMany: async (args: unknown) => { activities.push(args); return { count: 1 }; } },
  } as unknown as Prisma.TransactionClient;
  assert.equal(await acknowledgeFindingInTransaction(tx, { organizationId, userId }, findingId), true);
  assert.equal(await resolveFindingInTransaction(tx, { organizationId, userId }, findingId), true);
  assert.ok(readScopes.every((item) => JSON.stringify(item).includes(organizationId)));
  assert.ok(writes.every((item) => JSON.stringify(item).includes(organizationId)));
  assert.ok(activities.every((item) => JSON.stringify(item).includes(userId)));
});

test("lifecycle mutation does not acknowledge or resolve a finding from another organization", async () => {
  let updates = 0; let audits = 0;
  const tx = {
    businessFinding: { findFirst: async () => null, updateMany: async () => { updates++; return { count: 1 }; } },
    intelligenceFindingActivity: { createMany: async () => { audits++; return { count: 1 }; } },
  } as unknown as Prisma.TransactionClient;
  assert.equal(await acknowledgeFindingInTransaction(tx, { organizationId: event(104), userId: event(105) }, event(106)), false);
  assert.equal(await resolveFindingInTransaction(tx, { organizationId: event(104), userId: event(105) }, event(106)), false);
  assert.equal(updates, 0);
  assert.equal(audits, 0);
});
