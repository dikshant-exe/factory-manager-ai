import { Prisma } from "@/generated/prisma/client";
import type { SimulationConfiguration } from "@/features/simulation/schemas";
import { buildWeeklyBuckets, mondayUtc, warehouseStockKey } from "@/features/forecasting/statistics";

const D = Prisma.Decimal;
const four = (value: Prisma.Decimal) => value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
const zero = () => new D(0);
const hundred = new D(100);
const storageLimit = new D("1000000000000000");
const fitsStorage = (value: Prisma.Decimal) => value.abs().lt(storageLimit);
const pctFactor = (pct: string) => new D(1).add(new D(pct).div(hundred));
const change = (baseline: Prisma.Decimal, simulated: Prisma.Decimal) => four(simulated.sub(baseline));
const pctDelta = (baseline: Prisma.Decimal, delta: Prisma.Decimal) => baseline.isZero() ? null : four(delta.mul(hundred).div(baseline)).toFixed(4);
const decimalResult = (value: Prisma.Decimal) => four(value).toFixed(4);

export function isInventoryHistoryComplete(saleLineCount: number, eventCount: number, sourceLimit: number) {
  return saleLineCount < sourceLimit && eventCount < sourceLimit;
}

export type SimulationSale = { currency: string; subtotal: Prisma.Decimal; discountAmount: Prisma.Decimal };
export type SimulationSaleLine = { productId: string; productName: string; sku: string; quantity: Prisma.Decimal; currency: string };
export type SimulationPurchaseLine = { supplierId: string; supplierName: string; currency: string; quantity: Prisma.Decimal; unitCost: Prisma.Decimal };
export type SimulationExpense = { category: string; currency: string; amount: Prisma.Decimal };

export function simulateFinancialScenario(input: {
  sales: readonly SimulationSale[];
  saleLines: readonly SimulationSaleLine[];
  purchaseLines: readonly SimulationPurchaseLine[];
  expenses: readonly SimulationExpense[];
  configuration: SimulationConfiguration;
  baselineDays: number;
  defaultCurrency: string;
}) {
  const currencies = new Set([
    ...input.sales.map((item) => item.currency.trim()),
    ...input.purchaseLines.map((item) => item.currency.trim()),
    ...input.expenses.map((item) => item.currency.trim()),
    ...(input.configuration.expenseAdjustments.some((item) => !new D(item.monthlyFixedChange).isZero()) ? [input.defaultCurrency.trim()] : []),
  ]);
  const volume = pctFactor(input.configuration.salesVolumePercent);
  const price = pctFactor(input.configuration.sellingPricePercent);
  const revenueFactor = volume.mul(price);
  const purchaseFactor = pctFactor(input.configuration.purchaseCostPercent);
  const results = [...currencies].sort().map((currency) => {
    const sales = input.sales.filter((item) => item.currency.trim() === currency);
    const purchases = input.purchaseLines.filter((item) => item.currency.trim() === currency);
    const expenses = input.expenses.filter((item) => item.currency.trim() === currency);
    const baselineRevenue = sales.reduce((sum, item) => sum.add(item.subtotal.sub(item.discountAmount)), zero());
    const simulatedRevenue = baselineRevenue.mul(revenueFactor);
    const baselinePurchases = purchases.reduce((sum, item) => sum.add(item.quantity.mul(item.unitCost)), zero());
    const baselineExpenses = expenses.reduce((sum, item) => sum.add(item.amount), zero());
    const changedPurchases = purchases.reduce((sum, item) => sum.add(item.quantity.mul(item.unitCost).mul(!input.configuration.supplierId || item.supplierId === input.configuration.supplierId ? purchaseFactor : 1)), zero());
    const expenseByCategory = new Map<string, Prisma.Decimal>();
    for (const item of expenses) expenseByCategory.set(item.category, (expenseByCategory.get(item.category) ?? zero()).add(item.amount));
    const months = new D(input.baselineDays).div(30);
    const expenseImpacts = input.configuration.expenseAdjustments.map((adjustment) => {
      const baseline = expenseByCategory.get(adjustment.category) ?? zero();
      const fixed = currency === input.defaultCurrency.trim() ? new D(adjustment.monthlyFixedChange).mul(months) : zero();
      const unbounded = baseline.mul(pctFactor(adjustment.percentChange)).add(fixed);
      const simulated = unbounded.lt(0) ? zero() : unbounded;
      return { category: adjustment.category, baseline: decimalResult(baseline), simulated: decimalResult(simulated), difference: decimalResult(change(baseline, simulated)), percentChange: adjustment.percentChange, monthlyFixedApplied: decimalResult(fixed), reducedToZero: unbounded.lt(0) };
    });
    let simulatedExpenses = baselineExpenses;
    for (const impact of expenseImpacts) simulatedExpenses = simulatedExpenses.add(new D(impact.difference));
    const baselineBalance = baselineRevenue.sub(baselinePurchases).sub(baselineExpenses);
    const simulatedBalance = simulatedRevenue.sub(changedPurchases).sub(simulatedExpenses);
    const revenueDelta = change(baselineRevenue, simulatedRevenue);
    const purchaseDelta = change(baselinePurchases, changedPurchases);
    const expenseDelta = change(baselineExpenses, simulatedExpenses);
    const balanceDelta = change(baselineBalance, simulatedBalance);
    const supplierTotals = new Map<string, { name: string; baseline: Prisma.Decimal; simulated: Prisma.Decimal }>();
    for (const line of purchases) {
      const current = supplierTotals.get(line.supplierId) ?? { name: line.supplierName, baseline: zero(), simulated: zero() };
      const amount = line.quantity.mul(line.unitCost);
      current.baseline = current.baseline.add(amount);
      current.simulated = current.simulated.add(amount.mul(!input.configuration.supplierId || line.supplierId === input.configuration.supplierId ? purchaseFactor : 1));
      supplierTotals.set(line.supplierId, current);
    }
    const productTotals = new Map<string, { name: string; sku: string; baseline: Prisma.Decimal }>();
    for (const line of input.saleLines) {
      if (line.currency.trim() !== currency) continue;
      const current = productTotals.get(line.productId) ?? { name: line.productName, sku: line.sku, baseline: zero() };
      current.baseline = current.baseline.add(line.quantity);
      productTotals.set(line.productId, current);
    }
    const values = [baselineRevenue, simulatedRevenue, baselinePurchases, changedPurchases, baselineExpenses, simulatedExpenses, baselineBalance, simulatedBalance, revenueDelta, purchaseDelta, expenseDelta, balanceDelta];
    const available = values.every(fitsStorage);
    return {
      type: "FINANCIAL" as const,
      dimensionKey: currency,
      currency,
      available,
      warning: available ? null : "Financial results exceed supported DECIMAL(19,4) precision and are not available.",
      baseline: {
        revenue: decimalResult(baselineRevenue),
        recordedPurchases: decimalResult(baselinePurchases),
        operatingExpenses: decimalResult(baselineExpenses),
        recordedBalanceBeforeOtherCosts: decimalResult(baselineBalance),
      },
      simulated: {
        revenue: decimalResult(simulatedRevenue),
        recordedPurchases: decimalResult(changedPurchases),
        operatingExpenses: decimalResult(simulatedExpenses),
        recordedBalanceBeforeOtherCosts: decimalResult(simulatedBalance),
      },
      differences: {
        revenue: { amount: decimalResult(revenueDelta), percent: pctDelta(baselineRevenue, revenueDelta) },
        recordedPurchases: { amount: decimalResult(purchaseDelta), percent: pctDelta(baselinePurchases, purchaseDelta) },
        operatingExpenses: { amount: decimalResult(expenseDelta), percent: pctDelta(baselineExpenses, expenseDelta) },
        recordedBalanceBeforeOtherCosts: { amount: decimalResult(balanceDelta), percent: pctDelta(baselineBalance, balanceDelta) },
      },
      supplierImpacts: [...supplierTotals.entries()].map(([supplierId, item]) => ({ supplierId, supplierName: item.name, baseline: decimalResult(item.baseline), simulated: decimalResult(item.simulated), difference: decimalResult(change(item.baseline, item.simulated)) })),
      expenseImpacts,
      productVolumeImpacts: [...productTotals.entries()].map(([productId, item]) => ({ productId, name: item.name, sku: item.sku, baselineQuantity: decimalResult(item.baseline), simulatedQuantity: decimalResult(item.baseline.mul(volume)), difference: decimalResult(change(item.baseline, item.baseline.mul(volume))) })),
      assumptions: { salesVolumePercent: input.configuration.salesVolumePercent, sellingPricePercent: input.configuration.sellingPricePercent, purchaseCostPercent: input.configuration.purchaseCostPercent, supplierId: input.configuration.supplierId ?? null, monthsRepresented: decimalResult(months) },
      explanation: "Revenue uses recorded sale subtotal less recorded discount, excluding tax, then scales by the volume and price assumptions. Purchase cost changes apply to recorded received purchase lines. Expense changes apply to recorded category totals; fixed monthly changes are prorated across the baseline window and expenses are floored at zero. Recorded balance is revenue less purchases and operating expenses; it is not profit because accounting and cost-of-goods-sold data are incomplete.",
    };
  });
  return results;
}

export function positiveShortage(demand: Prisma.Decimal, onHand: Prisma.Decimal) {
  const shortage = demand.sub(onHand);
  return shortage.gt(0) ? four(shortage) : zero();
}

export type InventoryScenarioSaleLine = {
  productId: string; productName: string; sku: string; unit: string; isActive: boolean;
  warehouseId: string | null; warehouseName: string | null; occurredAt: Date;
  quantity: Prisma.Decimal; eventId: string;
};

export function simulateInventoryScenario(input: {
  saleLines: readonly InventoryScenarioSaleLine[];
  stockByWarehouse: ReadonlyMap<string, Prisma.Decimal>;
  asOf: Date;
  salesVolumePercent: string;
  historyComplete?: boolean;
}) {
  const end = mondayUtc(input.asOf);
  const start = new Date(end.getTime() - 8 * 7 * 86_400_000);
  const grouped = new Map<string, { product: InventoryScenarioSaleLine; rows: InventoryScenarioSaleLine[] }>();
  for (const line of input.saleLines) {
    if (!line.isActive || !line.warehouseId || !line.warehouseName) continue;
    const key = warehouseStockKey(line.productId, line.warehouseId);
    const group = grouped.get(key) ?? { product: line, rows: [] };
    group.rows.push(line);
    grouped.set(key, group);
  }
  const volumeFactor = pctFactor(input.salesVolumePercent);
  return [...grouped.entries()].map(([key, group]) => {
    const buckets = buildWeeklyBuckets(group.rows, start, end, (row) => row.occurredAt, (row) => row.quantity);
    const total = buckets.values.reduce((sum, value) => sum.add(value), zero());
    const onHand = input.stockByWarehouse.get(key) ?? zero();
    const hasHistory = buckets.activeWeeks >= 4;
    const demandCandidate = hasHistory ? four(total.mul(30).div(56)) : null;
    const simulatedCandidate = demandCandidate ? four(demandCandidate.mul(volumeFactor)) : null;
    const baselineShortageCandidate = demandCandidate ? positiveShortage(demandCandidate, onHand) : null;
    const simulatedShortageCandidate = simulatedCandidate ? positiveShortage(simulatedCandidate, onHand) : null;
    const hasValidLedger = onHand.gte(0);
    const hasValidPrecision = [onHand, demandCandidate, simulatedCandidate, baselineShortageCandidate, simulatedShortageCandidate].every((value) => value === null || fitsStorage(value));
    const sourceComplete = input.historyComplete !== false;
    const available = hasHistory && sourceComplete && hasValidLedger && hasValidPrecision;
    const baselineDemand = available ? demandCandidate : null;
    const simulatedDemand = available ? simulatedCandidate : null;
    const baselineShortage = available ? baselineShortageCandidate : null;
    const simulatedShortage = available ? simulatedShortageCandidate : null;
    return {
      type: "INVENTORY" as const,
      dimensionKey: key,
      currency: null,
      available,
      warning: available ? null : !hasHistory ? `Insufficient recent activity: observed ${buckets.activeWeeks} of 8 weeks; at least 4 active weeks are required.` : !sourceComplete ? "Recent sales lines reached the source query cap; 30-day demand is withheld because the warehouse baseline may be incomplete." : !hasValidLedger ? "Inventory ledger reports negative on-hand stock; demand pressure is unavailable until the ledger is corrected." : "Inventory demand or stock exceeds supported DECIMAL(19,4) precision; this impact is unavailable.",
      productId: group.product.productId,
      productName: group.product.productName,
      sku: group.product.sku,
      unit: group.product.unit,
      warehouseId: group.product.warehouseId,
      warehouseName: group.product.warehouseName,
      sampleWeeks: buckets.values.length,
      activeWeeks: buckets.activeWeeks,
      baseline: { expected30DayDemand: baselineDemand ? decimalResult(baselineDemand) : null, currentOnHand: decimalResult(onHand), estimatedShortage: baselineShortage ? decimalResult(baselineShortage) : null },
      simulated: { expected30DayDemand: simulatedDemand ? decimalResult(simulatedDemand) : null, currentOnHand: decimalResult(onHand), estimatedShortage: simulatedShortage ? decimalResult(simulatedShortage) : null },
      difference: { demand: baselineDemand && simulatedDemand ? decimalResult(change(baselineDemand, simulatedDemand)) : null, shortage: baselineShortage && simulatedShortage ? decimalResult(change(baselineShortage, simulatedShortage)) : null },
      evidenceEventIds: buckets.evidenceEventIds.slice(0, 100),
      explanation: "Thirty-day demand is estimated as average weekly sales across the prior eight completed UTC weeks, multiplied by 30/7. The sales-volume assumption scales that demand. Current warehouse stock is reconstructed from the full inventory movement ledger, including receipts, issues, signed adjustments, and both sides of transfers. This is a deterministic pressure estimate, not a purchase recommendation or stock reservation.",
    };
  });
}
