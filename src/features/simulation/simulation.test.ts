import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Prisma } from "@/generated/prisma/client";
import { isInventoryHistoryComplete, simulateFinancialScenario, simulateInventoryScenario } from "@/features/simulation/calculations";
import { runSimulationSchema, saveSimulationScenarioSchema, simulationConfigurationSchema } from "@/features/simulation/schemas";
import { warehouseLedgerBalanceQuery } from "@/features/simulation/server/inventory-ledger-query";
import { classifyBatchReplay } from "@/features/simulation/idempotency";

const D = Prisma.Decimal;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const config = (overrides: Record<string, unknown> = {}) => simulationConfigurationSchema.parse({ salesVolumePercent: "0", sellingPricePercent: "0", purchaseCostPercent: "0", expenseAdjustments: [], ...overrides });

test("combined volume, price, supplier cost, percentage expense and fixed expense changes use Decimal math", () => {
  const supplierId = uuid(1);
  const result = simulateFinancialScenario({
    sales: [{ currency: "USD", subtotal: new D("100"), discountAmount: new D("0") }],
    saleLines: [{ productId: uuid(2), productName: "Pump", sku: "P-1", quantity: new D("10"), currency: "USD" }],
    purchaseLines: [{ supplierId, supplierName: "Steel Co", currency: "USD", quantity: new D("3"), unitCost: new D("10") }],
    expenses: [{ category: "UTILITIES", currency: "USD", amount: new D("20") }],
    configuration: config({ salesVolumePercent: "10", sellingPricePercent: "20", purchaseCostPercent: "10", supplierId, expenseAdjustments: [{ category: "UTILITIES", percentChange: "-50", monthlyFixedChange: "-2" }] }),
    baselineDays: 60,
    defaultCurrency: "USD",
  });
  assert.equal(result.length, 1);
  assert.equal(result[0]!.baseline.revenue, "100.0000");
  assert.equal(result[0]!.simulated.revenue, "132.0000");
  assert.equal(result[0]!.simulated.recordedPurchases, "33.0000");
  assert.equal(result[0]!.simulated.operatingExpenses, "6.0000");
  assert.equal(result[0]!.simulated.recordedBalanceBeforeOtherCosts, "93.0000");
  assert.equal(result[0]!.differences.revenue.percent, "32.0000");
});

test("currency groups remain separate and a supplier-targeted price change leaves other suppliers unchanged", () => {
  const supplierId = uuid(3);
  const result = simulateFinancialScenario({
    sales: [{ currency: "USD", subtotal: new D(100), discountAmount: new D(0) }, { currency: "EUR", subtotal: new D(50), discountAmount: new D(0) }], saleLines: [],
    purchaseLines: [
      { supplierId, supplierName: "Selected", currency: "USD", quantity: new D(1), unitCost: new D(10) },
      { supplierId: uuid(4), supplierName: "Other", currency: "USD", quantity: new D(1), unitCost: new D(5) },
    ], expenses: [{ category: "UTILITIES", currency: "USD", amount: new D(10) }, { category: "UTILITIES", currency: "EUR", amount: new D(10) }], configuration: config({ purchaseCostPercent: "20", supplierId, expenseAdjustments: [{ category: "UTILITIES", percentChange: "10", monthlyFixedChange: "-2" }] }), baselineDays: 180, defaultCurrency: "USD",
  });
  assert.deepEqual(result.map((item) => item.currency), ["EUR", "USD"]);
  assert.equal(result.find((item) => item.currency === "EUR")!.simulated.revenue, "50.0000");
  assert.equal(result.find((item) => item.currency === "USD")!.simulated.recordedPurchases, "17.0000");
  assert.equal(result.find((item) => item.currency === "USD")!.expenseImpacts[0]!.monthlyFixedApplied, "-12.0000");
  assert.equal(result.find((item) => item.currency === "EUR")!.expenseImpacts[0]!.monthlyFixedApplied, "0.0000");
});

test("expense reductions floor at zero and percentage changes from a zero baseline have no percent delta", () => {
  const result = simulateFinancialScenario({
    sales: [], saleLines: [], purchaseLines: [],
    expenses: [{ category: "RENT", currency: "USD", amount: new D("10") }],
    configuration: config({ expenseAdjustments: [{ category: "RENT", percentChange: "-100", monthlyFixedChange: "-100" }] }), baselineDays: 30, defaultCurrency: "USD",
  });
  assert.equal(result[0]!.simulated.operatingExpenses, "0.0000");
  assert.equal(result[0]!.differences.revenue.percent, null);
  assert.equal(result[0]!.expenseImpacts[0]!.reducedToZero, true);
});

test("financial simulation marks totals outside DECIMAL(19,4) capacity unavailable", () => {
  const result = simulateFinancialScenario({
    sales: [{ currency: "USD", subtotal: new D("999999999999999.9999"), discountAmount: new D(0) }], saleLines: [], purchaseLines: [], expenses: [], configuration: config({ sellingPricePercent: "1000" }), baselineDays: 180, defaultCurrency: "USD",
  });
  assert.equal(result[0]!.available, false);
  assert.match(result[0]!.warning ?? "", /DECIMAL\(19,4\)/);
});

test("inventory simulation separates warehouses and applies demand change to shortage pressure", () => {
  const asOf = new Date("2026-03-02T00:00:00.000Z");
  const lines = [];
  for (let week = 1; week <= 4; week++) {
    for (const warehouse of [uuid(10), uuid(11)]) lines.push({
      productId: uuid(12), productName: "Pump", sku: "P-1", unit: "unit", isActive: true,
      warehouseId: warehouse, warehouseName: warehouse === uuid(10) ? "Assembly" : "Overflow",
      occurredAt: new Date(asOf.getTime() - (week * 7 - 2) * 86_400_000), quantity: new D(1), eventId: uuid(20 + week),
    });
  }
  const result = simulateInventoryScenario({ saleLines: lines, stockByWarehouse: new Map([[`${uuid(12)}:${uuid(10)}`, new D(1)], [`${uuid(12)}:${uuid(11)}`, new D(20)]]), asOf, salesVolumePercent: "100" });
  const assembly = result.find((item) => item.warehouseName === "Assembly")!;
  const overflow = result.find((item) => item.warehouseName === "Overflow")!;
  assert.equal(assembly.available, true);
  assert.equal(assembly.baseline.currentOnHand, "1.0000");
  assert.ok(new D(assembly.simulated.estimatedShortage!).gt(new D(assembly.baseline.estimatedShortage!)));
  assert.equal(overflow.baseline.currentOnHand, "20.0000");
  assert.equal(overflow.simulated.estimatedShortage, "0.0000");
});

test("inventory simulation reports insufficient recent history rather than inventing demand", () => {
  const asOf = new Date("2026-03-02T00:00:00.000Z");
  const result = simulateInventoryScenario({ saleLines: [{ productId: uuid(30), productName: "Valve", sku: "V-1", unit: "ea", isActive: true, warehouseId: uuid(31), warehouseName: "Main", occurredAt: new Date("2026-02-24T12:00:00Z"), quantity: new D(1), eventId: uuid(32) }], stockByWarehouse: new Map(), asOf, salesVolumePercent: "20" });
  assert.equal(result[0]!.available, false);
  assert.equal(result[0]!.activeWeeks, 1);
  assert.equal(result[0]!.baseline.expected30DayDemand, null);
  assert.match(result[0]!.warning ?? "", /Insufficient recent activity/);
});

test("inventory demand is withheld when the source query hit its row cap", () => {
  const asOf = new Date("2026-03-02T00:00:00.000Z");
  const saleLines = Array.from({ length: 4 }, (_, index) => ({ productId: uuid(35), productName: "Gear", sku: "G-1", unit: "ea", isActive: true, warehouseId: uuid(36), warehouseName: "Main", occurredAt: new Date(asOf.getTime() - (index * 7 + 2) * 86_400_000), quantity: new D(1), eventId: uuid(index + 37) }));
  const result = simulateInventoryScenario({ saleLines, stockByWarehouse: new Map(), asOf, salesVolumePercent: "0", historyComplete: false });
  assert.equal(result[0]!.available, false);
  assert.equal(result[0]!.baseline.expected30DayDemand, null);
  assert.match(result[0]!.warning ?? "", /source query cap/);
});

test("inventory history is incomplete when the business-event evidence query hits its cap", () => {
  assert.equal(isInventoryHistoryComplete(120, 4_999, 5_000), true);
  assert.equal(isInventoryHistoryComplete(120, 5_000, 5_000), false);
  assert.equal(isInventoryHistoryComplete(5_000, 10, 5_000), false);
});

test("warehouse ledger query binds tenant and as-of values and nets both sides of transfers", () => {
  const organizationId = uuid(50);
  const asOf = new Date("2026-03-01T00:00:00.000Z");
  const query = warehouseLedgerBalanceQuery(organizationId, asOf);
  assert.match(query.text, /"organizationId" = \$1::uuid/);
  assert.match(query.text, /"type" = 'RECEIPT'/);
  assert.match(query.text, /"type" = 'ISSUE'[\s\S]*THEN -"quantity"/);
  assert.match(query.text, /"type" = 'ADJUSTMENT'[\s\S]*THEN "quantity"/);
  assert.match(query.text, /"type" = 'TRANSFER'[\s\S]*THEN "quantity"/);
  assert.match(query.text, /"sourceWarehouseId" AS "warehouseId", -"quantity"/);
  assert.deepEqual(query.values, [organizationId, asOf, organizationId, asOf]);
});

test("concurrent idempotent batch retries return completed runs and reject token reuse", () => {
  assert.equal(classifyBatchReplay([], [uuid(60), uuid(61)]), "NEW");
  assert.equal(classifyBatchReplay([uuid(60), uuid(61)], [uuid(61), uuid(60)]), "DUPLICATE");
  assert.equal(classifyBatchReplay([uuid(60)], [uuid(60), uuid(61)]), "CONFLICT");
  assert.equal(classifyBatchReplay([uuid(60)], [uuid(61)]), "CONFLICT");
});

test("simulation migration defines forced tenant RLS, composite evidence keys and immutable history guards", () => {
  const migration = readFileSync("prisma/migrations/20261206120000_simulation_engine/migration.sql", "utf8");
  assert.match(migration, /ALTER TABLE "SimulationScenario" FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /ARRAY\['SimulationRun', 'SimulationSnapshot', 'SimulationEvidence'\]/);
  assert.match(migration, /ALTER TABLE %I FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /current_setting\('app.current_organization_id'/);
  assert.match(migration, /FOREIGN KEY \("scenarioId", "organizationId"\) REFERENCES "SimulationScenario"\("id", "organizationId"\)/);
  assert.match(migration, /FOREIGN KEY \("snapshotId", "organizationId"\) REFERENCES "SimulationSnapshot"\("id", "organizationId"\)/);
  assert.match(migration, /FOREIGN KEY \("eventId", "organizationId"\) REFERENCES "BusinessEvent"\("id", "organizationId"\)/);
  assert.match(migration, /CREATE TRIGGER "SimulationRun_immutable" BEFORE UPDATE OR DELETE/);
  assert.match(migration, /CREATE TRIGGER "SimulationSnapshot_immutable" BEFORE UPDATE OR DELETE/);
  assert.match(migration, /CREATE TRIGGER "SimulationEvidence_immutable" BEFORE UPDATE OR DELETE/);
  assert.match(migration, /CREATE TRIGGER "SimulationScenario_preserve_history" BEFORE DELETE/);
});

test("scenario validation rejects out-of-range changes, duplicate expense categories and duplicate batch IDs", () => {
  assert.equal(simulationConfigurationSchema.safeParse({ salesVolumePercent: "-101", sellingPricePercent: "0", purchaseCostPercent: "0", expenseAdjustments: [] }).success, false);
  assert.equal(simulationConfigurationSchema.safeParse({ salesVolumePercent: "0", sellingPricePercent: "0", purchaseCostPercent: "0", expenseAdjustments: [{ category: "RENT", percentChange: "-100.01", monthlyFixedChange: "5" }] }).success, false);
  assert.equal(simulationConfigurationSchema.safeParse({ salesVolumePercent: "10", sellingPricePercent: "0", purchaseCostPercent: "0", expenseAdjustments: [{ category: "RENT", percentChange: "1", monthlyFixedChange: "0" }, { category: "RENT", percentChange: "0", monthlyFixedChange: "2" }] }).success, false);
  assert.equal(runSimulationSchema.safeParse({ requestKey: uuid(40), scenarioIds: [uuid(41), uuid(41)] }).success, false);
  assert.equal(runSimulationSchema.safeParse({ requestKey: uuid(40), scenarioIds: [uuid(41), uuid(42)] }).success, true);
  const scenario = { name: "Volume case", type: "SALES", configuration: { salesVolumePercent: "10", sellingPricePercent: "0", purchaseCostPercent: "0", expenseAdjustments: [] }, organizationId: uuid(43), createdByUserId: uuid(44) };
  const parsed = saveSimulationScenarioSchema.safeParse(scenario);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal("organizationId" in parsed.data, false);
    assert.equal("createdByUserId" in parsed.data, false);
  }
  assert.equal(saveSimulationScenarioSchema.safeParse({ ...scenario, type: "SUPPLIER_COST" }).success, false);
});
