import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { analysisFindingSchema } from "@/features/intelligence/schemas";
import { INTELLIGENCE_THRESHOLDS as T } from "@/features/intelligence/thresholds";

const D = Prisma.Decimal;
const days = (n: number) => n * 86_400_000;
const sum = (values: Prisma.Decimal[]) => values.reduce((total, value) => total.add(value), new D(0));
const median = (values: Prisma.Decimal[]) => {
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  if (!sorted.length) return new D(0);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : sorted[middle - 1]!.add(sorted[middle]!).div(2);
};
const pctChange = (current: Prisma.Decimal, baseline: Prisma.Decimal) => baseline.gt(0) ? current.sub(baseline).div(baseline) : new D(0);
const recent = (date: Date, now: Date, windowDays: number) => date.getTime() >= now.getTime() - days(windowDays) && date <= now;
const evidence = (rows: { eventId: string | null }[]) => [...new Set(rows.map((row) => row.eventId).filter((id): id is string => !!id))].slice(0, 100);
type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

function finding(input: {
  key: string; rule: string; detectedAt: Date; title: string; explanation: string; nextAction: string; severity: Severity;
  confidence: string; eventIds: string[]; financialImpact?: Prisma.Decimal; currency?: string;
  impactKind?: "CONFIRMED" | "ESTIMATED" | "UNQUANTIFIED"; calculation: Record<string, string>;
}) {
  if (!input.eventIds.length) return null;
  return analysisFindingSchema.parse({
    key: `intelligence:v1:${input.key}`, rule: input.rule, detectedAt: input.detectedAt, title: input.title, explanation: input.explanation,
    nextAction: input.nextAction, severity: input.severity, confidence: input.confidence,
    impactKind: input.impactKind ?? (input.financialImpact ? "ESTIMATED" : "UNQUANTIFIED"),
    financialImpact: input.financialImpact?.toFixed(4) ?? null, currency: input.financialImpact ? input.currency ?? null : null,
    calculation: input.calculation, evidenceEventIds: input.eventIds,
  });
}

export type ExpenseFact = { id: string; category: string; description: string; amount: Prisma.Decimal; occurredAt: Date; supplierId: string | null; eventId: string | null; currency: string };
export function analyzeExpenses(rows: ExpenseFact[], now: Date) {
  const eligible = rows.filter((row) => row.eventId && row.amount.gt(0));
  const out = [];
  for (const expense of eligible.filter((row) => recent(row.occurredAt, now, T.expense.windowDays))) {
    const baseline = eligible.filter((row) => row.category === expense.category && row.currency === expense.currency && row.id !== expense.id && row.occurredAt.getTime() < expense.occurredAt.getTime() && row.occurredAt.getTime() >= expense.occurredAt.getTime() - days(T.expense.baselineDays));
    if (baseline.length < T.expense.minBaselineCount) continue;
    const base = median(baseline.map((row) => row.amount));
    if (base.lte(0) || expense.amount.lt(base.mul(T.expense.largeMultiple)) || expense.amount.sub(base).lt(T.expense.minExcessAmount)) continue;
    const item = finding({ detectedAt: now, key: `expense:large:${expense.id}`, rule: "expense.large_outlier", title: `Unusually large ${expense.category.toLowerCase()} expense`, explanation: `${expense.description} is ${expense.amount.toFixed(2)} ${expense.currency} versus a ${T.expense.baselineDays}-day category median of ${base.toFixed(2)} ${expense.currency} across ${baseline.length} earlier records. This is a statistical outlier, not proof of an error.`, nextAction: "Review the invoice and compare it with the purchase or supplier record.", severity: expense.amount.gte(base.mul(T.expense.severeMultiple)) ? "HIGH" : "MEDIUM", confidence: "0.8500", eventIds: [expense.eventId!], financialImpact: expense.amount.sub(base), currency: expense.currency, calculation: { observedAmount: expense.amount.toString(), baselineMedian: base.toString(), baselineCount: String(baseline.length), thresholdMultiple: T.expense.largeMultiple } });
    if (item) out.push(item);
  }

  for (const category of new Set(eligible.map((row) => row.category + "|" + row.currency))) {
    const [categoryName, currency] = category.split("|");
    const current = eligible.filter((row) => row.category === categoryName && row.currency === currency && recent(row.occurredAt, now, T.expense.windowDays));
    const previous = eligible.filter((row) => row.category === categoryName && row.currency === currency && row.occurredAt.getTime() >= now.getTime() - days(T.expense.windowDays * 2) && row.occurredAt.getTime() < now.getTime() - days(T.expense.windowDays));
    if (current.length < T.expense.minPeriodRecords || previous.length < T.expense.minPeriodRecords) continue;
    const currentSpend = sum(current.map((row) => row.amount)); const previousSpend = sum(previous.map((row) => row.amount));
    const increase = currentSpend.sub(previousSpend); const change = pctChange(currentSpend, previousSpend);
    if (change.lt(T.expense.categoryChangeFraction) || increase.lt(T.expense.minCategoryIncrease)) continue;
    const item = finding({ detectedAt: now, key: `expense:category-rise:${categoryName}:${currency}:${now.toISOString().slice(0, 7)}`, rule: "expense.category_increase", title: `${categoryName!.toLowerCase()} spending increased`, explanation: `Recorded ${categoryName!.toLowerCase()} expenses totaled ${currentSpend.toFixed(2)} ${currency} in the latest 30 days versus ${previousSpend.toFixed(2)} ${currency} in the prior 30 days (${change.mul(100).toFixed(1)}% increase). This comparison is descriptive and does not adjust for seasonality.`, nextAction: "Review the listed expense records and check for known seasonal or one-time costs.", severity: change.gte(1) ? "HIGH" : "MEDIUM", confidence: "0.7500", eventIds: evidence([...current, ...previous]), financialImpact: increase, currency, calculation: { current30DaySpend: currentSpend.toString(), previous30DaySpend: previousSpend.toString(), increase: increase.toString(), changeFraction: change.toString(), currentRecordCount: String(current.length), priorRecordCount: String(previous.length) } });
    if (item) out.push(item);
  }

  const duplicateGroups = new Map<string, ExpenseFact[]>();
  for (const row of eligible) {
    if (!recent(row.occurredAt, now, T.expense.duplicateLookbackDays)) continue;
    const key = [row.category, row.description.trim().toLocaleLowerCase(), row.amount.toFixed(4), row.currency, row.supplierId ?? "none"].join("|");
    const group = duplicateGroups.get(key) ?? []; group.push(row); duplicateGroups.set(key, group);
  }
  for (const [key, group] of duplicateGroups) {
    group.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    if (group.length < 2 || group.at(-1)!.occurredAt.getTime() - group[0]!.occurredAt.getTime() > days(T.expense.duplicateWindowDays)) continue;
    const duplicateKey = createHash("sha256").update(key).digest("hex").slice(0, 32);
    const item = finding({ detectedAt: now, key: `expense:possible-duplicate:${duplicateKey}`, rule: "expense.possible_duplicate", title: "Expenses share a repeated pattern", explanation: `${group.length} records have the same description, category, amount, currency and supplier within seven days. This is a review prompt; duplicate payment is not confirmed.`, nextAction: "Compare the source invoices and payment references before changing any records.", severity: "MEDIUM", confidence: "0.7000", eventIds: evidence(group), impactKind: "UNQUANTIFIED", calculation: { matchingRecordCount: String(group.length), amountPerRecord: group[0]!.amount.toString(), matchingWindowDays: "7" } });
    if (item) out.push(item);
  }
  return out;
}

export type PurchaseFact = { id: string; productId: string; productName: string; sku: string; supplierId: string; supplierName: string; purchaseId: string; occurredAt: Date; quantity: Prisma.Decimal; unitCost: Prisma.Decimal; currency: string; eventId: string | null };
export function analyzePurchasePrices(rows: PurchaseFact[], now: Date) {
  const eligible = rows.filter((row) => row.eventId && recent(row.occurredAt, now, T.purchase.lookbackDays) && row.quantity.gt(0) && row.unitCost.gte(0));
  const out = [];
  const groups = new Map<string, PurchaseFact[]>();
  for (const row of eligible) { const key = `${row.productId}|${row.supplierId}|${row.currency}`; const list = groups.get(key) ?? []; list.push(row); groups.set(key, list); }
  for (const [key, group] of groups) {
    group.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    for (let i = 1; i < group.length; i++) {
      const current = group[i]!; const previous = group[i - 1]!;
      if (current.unitCost.lte(previous.unitCost) || previous.unitCost.lte(0)) continue;
      const change = pctChange(current.unitCost, previous.unitCost);
      if (change.lt(T.purchase.priceIncreaseFraction)) continue;
      const impact = current.unitCost.sub(previous.unitCost).mul(current.quantity);
      const item = finding({ detectedAt: now, key: `purchase:price-rise:${key}:${current.id}`, rule: "purchase.unit_price_increase", title: `${current.productName} purchase price increased`, explanation: `${current.supplierName} charged ${current.unitCost.toFixed(4)} ${current.currency} per unit, up ${change.mul(100).toFixed(1)}% from ${previous.unitCost.toFixed(4)} on the previous comparable purchase. The ${impact.toFixed(2)} ${current.currency} difference is estimated against that prior unit price for this received quantity; it is not a full margin calculation.`, nextAction: "Compare the two purchase documents and confirm unit, grade and delivery terms match.", severity: change.gte(T.purchase.severeIncreaseFraction) ? "HIGH" : "MEDIUM", confidence: "0.9000", eventIds: [previous.eventId!, current.eventId!], financialImpact: impact, currency: current.currency, calculation: { previousUnitCost: previous.unitCost.toString(), currentUnitCost: current.unitCost.toString(), quantity: current.quantity.toString(), additionalCost: impact.toString(), changeFraction: change.toString(), previousPurchaseId: previous.purchaseId, currentPurchaseId: current.purchaseId } });
      if (item) out.push(item);
    }
  }
  return out;
}

export function analyzeSuppliers(rows: PurchaseFact[], now: Date) {
  const eligible = rows.filter((row) => row.eventId && recent(row.occurredAt, now, T.purchase.lookbackDays) && row.quantity.gt(0));
  const out = [];
  const productGroups = new Map<string, PurchaseFact[]>();
  for (const row of eligible) { const key = `${row.productId}|${row.currency}`; const list = productGroups.get(key) ?? []; list.push(row); productGroups.set(key, list); }
  for (const [key, group] of productGroups) {
    const bySupplier = new Map<string, PurchaseFact[]>();
    for (const row of group) { const list = bySupplier.get(row.supplierId) ?? []; list.push(row); bySupplier.set(row.supplierId, list); }
    const averages = [...bySupplier.values()].filter((items) => items.length >= T.purchase.minSupplierSamples).map((items) => ({ items, cost: sum(items.map((row) => row.unitCost.mul(row.quantity))).div(sum(items.map((row) => row.quantity))) })).sort((a, b) => a.cost.comparedTo(b.cost));
    if (averages.length < 2) continue;
    const low = averages[0]!; const high = averages.at(-1)!; const spread = pctChange(high.cost, low.cost);
    if (spread.lt(T.purchase.supplierSpreadFraction)) continue;
    const highSupplier = high.items[0]!; const lowSupplier = low.items[0]!; const latestHigh = [...high.items].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())[0]!;
    const impact = high.cost.sub(low.cost).mul(latestHigh.quantity);
    const item = finding({ detectedAt: now, key: `supplier:comparable-price:${key}`, rule: "supplier.comparable_price_spread", title: `Comparable suppliers have different ${highSupplier.productName} prices`, explanation: `Quantity-weighted ${T.purchase.lookbackDays}-day prices are ${high.cost.toFixed(4)} ${highSupplier.currency} from ${highSupplier.supplierName} and ${low.cost.toFixed(4)} from ${lowSupplier.supplierName}, a ${spread.mul(100).toFixed(1)}% spread. Each comparison has at least ${T.purchase.minSupplierSamples} received purchase lines. Differences in quality or terms may explain the spread.`, nextAction: "Check product specifications, freight and payment terms before considering a supplier change.", severity: spread.gte(T.purchase.severeIncreaseFraction) ? "HIGH" : "MEDIUM", confidence: "0.8000", eventIds: evidence([...high.items, ...low.items]), financialImpact: impact, currency: highSupplier.currency, calculation: { higherSupplierWeightedUnitCost: high.cost.toString(), lowerSupplierWeightedUnitCost: low.cost.toString(), quantityBasis: latestHigh.quantity.toString(), estimatedDifference: impact.toString(), higherSupplierId: highSupplier.supplierId, lowerSupplierId: lowSupplier.supplierId } });
    if (item) out.push(item);
  }

  const supplierGroups = new Map<string, PurchaseFact[]>();
  for (const row of eligible) { const key = `${row.supplierId}|${row.currency}`; const list = supplierGroups.get(key) ?? []; list.push(row); supplierGroups.set(key, list); }
  for (const [key, group] of supplierGroups) {
    const windows = [group.filter((row) => row.occurredAt.getTime() >= now.getTime() - days(T.purchase.supplierPatternDays)), group.filter((row) => row.occurredAt.getTime() >= now.getTime() - days(T.purchase.supplierPatternDays * 2) && row.occurredAt.getTime() < now.getTime() - days(T.purchase.supplierPatternDays))];
    const totals = windows.map((items) => ({ items, purchases: new Set(items.map((row) => row.purchaseId)), spend: sum(items.map((row) => row.quantity.mul(row.unitCost))) }));
    const current = totals[0]!; const previous = totals[1]!;
    if (current.purchases.size < T.purchase.minPatternPurchases || previous.purchases.size < T.purchase.minPatternPurchases || previous.spend.lte(0)) continue;
    const change = pctChange(current.spend, previous.spend);
    if (change.abs().lt(T.purchase.supplierSpendChangeFraction)) continue;
    const increase = change.gt(0);
    const item = finding({ detectedAt: now, key: `supplier:pattern:${key}:${now.toISOString().slice(0, 7)}`, rule: "supplier.purchase_pattern_change", title: `Purchasing pattern changed for ${group[0]!.supplierName}`, explanation: `Recorded received-purchase spend was ${current.spend.toFixed(2)} ${group[0]!.currency} across ${current.purchases.size} purchases in the latest 30 days versus ${previous.spend.toFixed(2)} across ${previous.purchases.size} purchases in the prior 30 days (${change.mul(100).toFixed(1)}%). Product mix and order size can explain this change.`, nextAction: "Review the linked purchase lines and confirm the volume and product mix change is expected.", severity: change.abs().gte(1) ? "HIGH" : "MEDIUM", confidence: "0.7000", eventIds: evidence([...current.items, ...previous.items]), impactKind: "UNQUANTIFIED", calculation: { currentSpend: current.spend.toString(), previousSpend: previous.spend.toString(), spendChangeFraction: change.toString(), currentPurchaseCount: String(current.purchases.size), previousPurchaseCount: String(previous.purchases.size), direction: increase ? "INCREASE" : "DECREASE", windowDays: "30" } });
    if (item) out.push(item);
  }

  const spendRows = eligible;
  const purchases = new Map<string, PurchaseFact[]>();
  for (const row of spendRows) { const list = purchases.get(row.purchaseId) ?? []; list.push(row); purchases.set(row.purchaseId, list); }
  const purchaseTotals = [...purchases.values()].map((items) => ({ items, total: sum(items.map((row) => row.unitCost.mul(row.quantity))) }));
  const supplierTotals = new Map<string, { facts: PurchaseFact[]; total: Prisma.Decimal }>();
  for (const row of spendRows) { const entry = supplierTotals.get(row.supplierId) ?? { facts: [], total: new D(0) }; entry.facts.push(row); entry.total = entry.total.add(row.unitCost.mul(row.quantity)); supplierTotals.set(row.supplierId, entry); }
  const total = sum([...supplierTotals.values()].map((entry) => entry.total));
  const top = [...supplierTotals.values()].sort((a, b) => b.total.comparedTo(a.total))[0];
  if (purchaseTotals.length >= T.purchase.concentrationMinPurchases && supplierTotals.size >= T.purchase.concentrationMinSuppliers && top && total.gt(0)) {
    const share = top.total.div(total);
    if (share.gte(T.purchase.concentrationShare)) {
      const topSupplier = top.facts[0]!; const item = finding({ detectedAt: now, key: `supplier:concentration:${now.toISOString().slice(0, 7)}`, rule: "supplier.purchase_concentration", title: "Purchasing is concentrated with one supplier", explanation: `${topSupplier.supplierName} represents ${(share.mul(100)).toFixed(1)}% of recorded received-purchase spend across ${purchaseTotals.length} purchases and ${supplierTotals.size} suppliers in the last ${T.purchase.lookbackDays} days. This may increase supply risk; concentration alone does not indicate poor performance.`, nextAction: "Review critical-material dependency and confirm your contingency supply options.", severity: share.gte(T.purchase.severeConcentrationShare) ? "HIGH" : "MEDIUM", confidence: "0.8500", eventIds: evidence(top.facts), impactKind: "UNQUANTIFIED", calculation: { topSupplierSpend: top.total.toString(), totalSpend: total.toString(), share: share.toString(), purchaseCount: String(purchaseTotals.length), supplierCount: String(supplierTotals.size), windowDays: String(T.purchase.lookbackDays) } });
      if (item) out.push(item);
    }
  }
  return out;
}

export type SaleFact = { id: string; occurredAt: Date; totalAmount: Prisma.Decimal; currency: string; eventId: string | null; items: { productId: string; productName: string; quantity: Prisma.Decimal }[] };
export function analyzeSales(rows: SaleFact[], now: Date) {
  const eligible = rows.filter((row) => row.eventId && recent(row.occurredAt, now, T.sales.comparisonDays * 2));
  const current = eligible.filter((row) => recent(row.occurredAt, now, T.sales.comparisonDays));
  const previous = eligible.filter((row) => row.occurredAt.getTime() >= now.getTime() - days(T.sales.comparisonDays * 2) && row.occurredAt.getTime() < now.getTime() - days(T.sales.comparisonDays));
  const out = [];
  for (const currency of new Set([...current, ...previous].map((row) => row.currency))) {
    const a = current.filter((row) => row.currency === currency); const b = previous.filter((row) => row.currency === currency);
    if (a.length < T.sales.minSales || b.length < T.sales.minSales) continue;
    const nowTotal = sum(a.map((row) => row.totalAmount)); const priorTotal = sum(b.map((row) => row.totalAmount));
    const change = pctChange(nowTotal, priorTotal);
    if (change.abs().lt(T.sales.revenueChangeFraction)) continue;
    const isDrop = change.lt(0); const gap = isDrop ? priorTotal.sub(nowTotal) : undefined;
    const item = finding({ detectedAt: now, key: `sales:revenue-trend:${currency}:${now.toISOString().slice(0, 7)}`, rule: "sales.revenue_trend", title: isDrop ? "Recorded sales revenue declined" : "Recorded sales revenue increased", explanation: `Confirmed sale totals were ${nowTotal.toFixed(2)} ${currency} in the latest ${T.sales.comparisonDays} days versus ${priorTotal.toFixed(2)} ${currency} in the prior ${T.sales.comparisonDays} days (${change.mul(100).toFixed(1)}%). At least ${T.sales.minSales} sales exist in each window. Seasonality, price mix and incomplete periods are not modeled.`, nextAction: isDrop ? "Review affected customer and product activity before attributing the decline." : "Review product and customer mix to understand the recorded increase.", severity: isDrop ? (change.lte(T.sales.severeDeclineFraction) ? "HIGH" : "MEDIUM") : "LOW", confidence: "0.7500", eventIds: evidence([...a, ...b]), ...(gap ? { financialImpact: gap, currency } : { impactKind: "UNQUANTIFIED" as const }), calculation: { current30DayRevenue: nowTotal.toString(), previous30DayRevenue: priorTotal.toString(), changeFraction: change.toString(), currentSaleCount: String(a.length), previousSaleCount: String(b.length), windowDays: String(T.sales.comparisonDays) } });
    if (item) out.push(item);
  }
  const productGroups = new Map<string, { productName: string; current: { quantity: Prisma.Decimal; events: string[]; count: number }; previous: { quantity: Prisma.Decimal; events: string[]; count: number } }>();
  for (const row of eligible) for (const line of row.items) {
    const entry = productGroups.get(line.productId) ?? { productName: line.productName, current: { quantity: new D(0), events: [], count: 0 }, previous: { quantity: new D(0), events: [], count: 0 } };
    const bucket = recent(row.occurredAt, now, 30) ? entry.current : entry.previous; bucket.quantity = bucket.quantity.add(line.quantity); bucket.count++; if (row.eventId) bucket.events.push(row.eventId); productGroups.set(line.productId, entry);
  }
  for (const [productId, entry] of productGroups) {
    if (entry.current.count < T.sales.minSales || entry.previous.count < T.sales.minSales || entry.previous.quantity.lte(0)) continue;
    const change = pctChange(entry.current.quantity, entry.previous.quantity); if (change.abs().lt(T.sales.productChangeFraction)) continue;
    const isDrop = change.lt(0); const item = finding({ detectedAt: now, key: `sales:product-trend:${productId}:${now.toISOString().slice(0, 7)}`, rule: "sales.product_demand_change", title: `${entry.productName} sales pattern changed`, explanation: `Recorded quantity changed ${change.mul(100).toFixed(1)}% between the last two ${T.sales.comparisonDays}-day windows (${entry.previous.quantity.toString()} to ${entry.current.quantity.toString()} units across ${entry.previous.count} and ${entry.current.count} sale lines). This is a signal for review, not a demand forecast.`, nextAction: "Check customer mix, stock availability and any known one-time orders.", severity: isDrop ? "MEDIUM" : "LOW", confidence: "0.7000", eventIds: [...new Set([...entry.current.events, ...entry.previous.events])].slice(0, 100), impactKind: "UNQUANTIFIED", calculation: { currentQuantity: entry.current.quantity.toString(), previousQuantity: entry.previous.quantity.toString(), changeFraction: change.toString(), windowDays: String(T.sales.comparisonDays) } });
    if (item) out.push(item);
  }
  return out;
}

export type MovementFact = { id: string; productId: string; productName: string; sku: string; warehouseId: string; warehouseName: string; type: string; quantity: Prisma.Decimal; occurredAt: Date; eventId: string | null; isSaleMovement: boolean; isPurchaseMovement: boolean; reorderLevel: Prisma.Decimal };
export type ThresholdFact = { productId: string; productName: string; warehouseId: string; warehouseName: string; occurredAt: Date; eventId: string | null };
export function analyzeInventory(movements: MovementFact[], thresholds: ThresholdFact[], now: Date) {
  const eligible = movements.filter((row) => row.eventId && !row.isSaleMovement && !row.isPurchaseMovement && recent(row.occurredAt, now, T.inventory.lookbackDays));
  const out = [];
  const groups = new Map<string, MovementFact[]>();
  for (const row of eligible) { const key = `${row.productId}|${row.warehouseId}`; const list = groups.get(key) ?? []; list.push(row); groups.set(key, list); }
  for (const [key, group] of groups) {
    const reductions = group.filter((row) => row.type === "ISSUE" || (row.type === "ADJUSTMENT" && row.quantity.lt(0))).filter((row) => recent(row.occurredAt, now, T.inventory.reductionWindowDays));
    if (reductions.length >= T.inventory.minReductions) {
      const item = finding({ detectedAt: now, key: `inventory:repeated-reductions:${key}:${now.toISOString().slice(0, 7)}`, rule: "inventory.repeated_reductions", title: `Repeated stock reductions for ${group[0]!.productName}`, explanation: `${reductions.length} manual issue or negative adjustment movements were recorded at ${group[0]!.warehouseName} within ${T.inventory.reductionWindowDays} days. Sales-linked issues are excluded. The pattern can indicate wastage or corrections but does not establish a cause.`, nextAction: "Review the linked movements and physical stock-count notes with the warehouse team.", severity: reductions.length >= T.inventory.severeReductions ? "HIGH" : "MEDIUM", confidence: "0.8000", eventIds: evidence(reductions), impactKind: "UNQUANTIFIED", calculation: { movementCount: String(reductions.length), windowDays: String(T.inventory.reductionWindowDays), excludedSalesMovements: "true" } });
      if (item) out.push(item);
    }
    const adjustments = group.filter((row) => row.type === "ADJUSTMENT").sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    for (let i = T.inventory.adjustmentSampleSize; i < adjustments.length; i++) {
      const current = adjustments[i]!; if (!recent(current.occurredAt, now, T.inventory.reductionWindowDays)) continue;
      const baseline = adjustments.slice(Math.max(0, i - T.inventory.adjustmentSampleSize), i).map((row) => row.quantity.abs()); if (baseline.length < T.inventory.adjustmentSampleSize) continue;
      const base = median(baseline); const observed = current.quantity.abs(); if (base.lte(0) || observed.lt(base.mul(T.inventory.adjustmentOutlierMultiple))) continue;
      const item = finding({ detectedAt: now, key: `inventory:adjustment-outlier:${current.id}`, rule: "inventory.adjustment_outlier", title: `Unusual stock adjustment for ${current.productName}`, explanation: `A ${observed.toString()} ${current.productName} adjustment at ${current.warehouseName} is at least ${T.inventory.adjustmentOutlierMultiple} times the median of the ${T.inventory.adjustmentSampleSize} previous adjustments (${base.toString()}). Large adjustments can have legitimate causes and need review.`, nextAction: "Verify the adjustment against the source count and approval record.", severity: observed.gte(base.mul(T.inventory.severeAdjustmentMultiple)) ? "HIGH" : "MEDIUM", confidence: "0.8500", eventIds: [current.eventId!], impactKind: "UNQUANTIFIED", calculation: { observedQuantity: observed.toString(), priorMedian: base.toString(), priorSampleSize: String(T.inventory.adjustmentSampleSize), thresholdMultiple: T.inventory.adjustmentOutlierMultiple } });
      if (item) out.push(item);
    }
  }
  const thresholdGroups = new Map<string, ThresholdFact[]>();
  for (const row of thresholds.filter((item) => item.eventId && recent(item.occurredAt, now, T.inventory.thresholdLookbackDays))) { const key = `${row.productId}|${row.warehouseId}`; const group = thresholdGroups.get(key) ?? []; group.push(row); thresholdGroups.set(key, group); }
  for (const [key, group] of thresholdGroups) if (group.length >= T.inventory.minThresholdCrossings) {
    const item = finding({ detectedAt: now, key: `inventory:recurring-low-stock:${key}:${now.toISOString().slice(0, 7)}`, rule: "inventory.recurring_low_stock", title: `Recurring low-stock condition for ${group[0]!.productName}`, explanation: `The configured reorder threshold was crossed ${group.length} times at ${group[0]!.warehouseName} in the last ${T.inventory.thresholdLookbackDays} days. These are recorded threshold-crossing events, not a prediction of stockout date.`, nextAction: "Review replenishment timing and supplier lead times for this product.", severity: group.length >= T.inventory.severeThresholdCrossings ? "HIGH" : "MEDIUM", confidence: "0.9000", eventIds: evidence(group), impactKind: "UNQUANTIFIED", calculation: { thresholdCrossings: String(group.length), windowDays: String(T.inventory.thresholdLookbackDays) } });
    if (item) out.push(item);
  }
  return out;
}

export function analyzeBusinessTrends(expenses: ExpenseFact[], sales: SaleFact[], now: Date) {
  const out = [];
  const currencies = new Set([...expenses.map((row) => row.currency), ...sales.map((row) => row.currency)]);
  const windowMs = T.businessTrends.windowDays * 86_400_000;
  for (const currency of currencies) {
    const bounds = [now.getTime() - 2 * windowMs, now.getTime() - windowMs];
    const salesCurrent = sales.filter((row) => row.currency === currency && row.eventId && row.occurredAt.getTime() >= bounds[1]! && row.occurredAt <= now);
    const salesPrior = sales.filter((row) => row.currency === currency && row.eventId && row.occurredAt.getTime() >= bounds[0]! && row.occurredAt.getTime() < bounds[1]!);
    const expenseCurrent = expenses.filter((row) => row.currency === currency && row.eventId && row.occurredAt.getTime() >= bounds[1]! && row.occurredAt <= now);
    const expensePrior = expenses.filter((row) => row.currency === currency && row.eventId && row.occurredAt.getTime() >= bounds[0]! && row.occurredAt.getTime() < bounds[1]!);
    if (salesCurrent.length < T.businessTrends.minSales || salesPrior.length < T.businessTrends.minSales || expenseCurrent.length < T.businessTrends.minExpenses || expensePrior.length < T.businessTrends.minExpenses) continue;
    const revenueCurrent = sum(salesCurrent.map((row) => row.totalAmount)); const revenuePrior = sum(salesPrior.map((row) => row.totalAmount));
    const spendCurrent = sum(expenseCurrent.map((row) => row.amount)); const spendPrior = sum(expensePrior.map((row) => row.amount));
    if (revenuePrior.lte(0) || spendPrior.lte(0)) continue;
    const revenueChange = pctChange(revenueCurrent, revenuePrior); const spendChange = pctChange(spendCurrent, spendPrior);
    if (revenueChange.gt(T.businessTrends.revenueDeclineFraction) || spendChange.lt(T.businessTrends.expenseIncreaseFraction)) continue;
    const item = finding({ detectedAt: now, key: `business:pressure:${currency}:${now.toISOString().slice(0, 7)}`, rule: "business.revenue_expense_divergence", title: "Sales and expense trends are moving in opposite directions", explanation: `Recorded sales revenue decreased ${revenueChange.abs().mul(100).toFixed(1)}% while recorded expenses increased ${spendChange.mul(100).toFixed(1)}% between consecutive ${T.businessTrends.windowDays}-day windows. The figures are descriptive; this is not a profit calculation and does not adjust for seasonality or accounting completeness.`, nextAction: "Review the linked sales and expenses, then assess cash flow with complete accounting records.", severity: "HIGH", confidence: "0.7500", eventIds: evidence([...salesCurrent, ...salesPrior, ...expenseCurrent, ...expensePrior]), impactKind: "UNQUANTIFIED", calculation: { currentRevenue: revenueCurrent.toString(), previousRevenue: revenuePrior.toString(), currentExpenses: spendCurrent.toString(), previousExpenses: spendPrior.toString(), revenueChangeFraction: revenueChange.toString(), expenseChangeFraction: spendChange.toString(), windowDays: String(T.businessTrends.windowDays) } });
    if (item) out.push(item);
  }
  return out;
}

export function findInsufficientHistory(expenses: ExpenseFact[], purchases: PurchaseFact[], sales: SaleFact[], movements: MovementFact[], thresholds: ThresholdFact[], now: Date) {
  const expenseRows = expenses.filter((row) => row.eventId);
  const expenseBaseline = expenseRows.some((current) => recent(current.occurredAt, now, T.expense.windowDays) && expenseRows.filter((row) => row.id !== current.id && row.category === current.category && row.currency === current.currency && row.occurredAt.getTime() < current.occurredAt.getTime() && row.occurredAt.getTime() >= current.occurredAt.getTime() - days(T.expense.baselineDays)).length >= T.expense.minBaselineCount);
  const expenseTrend = new Set(expenseRows.map((row) => `${row.category}|${row.currency}`)).size > 0 && [...new Set(expenseRows.map((row) => `${row.category}|${row.currency}`))].some((key) => {
    const [category, currency] = key.split("|");
    return expenseRows.filter((row) => row.category === category && row.currency === currency && recent(row.occurredAt, now, T.expense.windowDays)).length >= T.expense.minPeriodRecords
      && expenseRows.filter((row) => row.category === category && row.currency === currency && row.occurredAt.getTime() >= now.getTime() - days(T.expense.windowDays * 2) && row.occurredAt.getTime() < now.getTime() - days(T.expense.windowDays)).length >= T.expense.minPeriodRecords;
  });
  const duplicatePattern = new Map<string, ExpenseFact[]>();
  for (const row of expenseRows.filter((item) => recent(item.occurredAt, now, T.expense.duplicateLookbackDays))) { const key = [row.category, row.description.trim().toLocaleLowerCase(), row.amount.toFixed(4), row.currency, row.supplierId ?? "none"].join("|"); const group = duplicatePattern.get(key) ?? []; group.push(row); duplicatePattern.set(key, group); }
  const hasDuplicateSample = [...duplicatePattern.values()].some((group) => group.length >= 2);

  const purchaseRows = purchases.filter((row) => row.eventId && row.quantity.gt(0));
  const purchaseGroups = new Map<string, PurchaseFact[]>();
  for (const row of purchaseRows.filter((item) => recent(item.occurredAt, now, T.purchase.lookbackDays))) { const key = `${row.productId}|${row.supplierId}|${row.currency}`; const group = purchaseGroups.get(key) ?? []; group.push(row); purchaseGroups.set(key, group); }
  const hasPurchaseComparison = [...purchaseGroups.values()].some((group) => group.length >= 2);
  const comparableProducts = [...new Set(purchaseRows.filter((row) => recent(row.occurredAt, now, T.purchase.lookbackDays)).map((row) => `${row.productId}|${row.currency}`))];
  const hasSupplierComparison = comparableProducts.some((key) => {
    const group = purchaseRows.filter((row) => recent(row.occurredAt, now, T.purchase.lookbackDays) && `${row.productId}|${row.currency}` === key);
    return new Set(group.map((row) => row.supplierId)).size >= 2 && [...new Set(group.map((row) => row.supplierId))].filter((supplierId) => group.filter((row) => row.supplierId === supplierId).length >= T.purchase.minSupplierSamples).length >= 2;
  });
  const hasSupplierPattern = [...new Set(purchaseRows.map((row) => `${row.supplierId}|${row.currency}`))].some((key) => {
    const [supplierId, currency] = key.split("|");
    const recentPurchases = new Set(purchaseRows.filter((row) => row.supplierId === supplierId && row.currency === currency && recent(row.occurredAt, now, T.purchase.supplierPatternDays)).map((row) => row.purchaseId));
    const previousPurchases = new Set(purchaseRows.filter((row) => row.supplierId === supplierId && row.currency === currency && row.occurredAt.getTime() >= now.getTime() - days(T.purchase.supplierPatternDays * 2) && row.occurredAt.getTime() < now.getTime() - days(T.purchase.supplierPatternDays)).map((row) => row.purchaseId));
    return recentPurchases.size >= T.purchase.minPatternPurchases && previousPurchases.size >= T.purchase.minPatternPurchases;
  });
  const hasSupplierConcentration = new Set(purchaseRows.filter((row) => recent(row.occurredAt, now, T.purchase.lookbackDays)).map((row) => row.purchaseId)).size >= T.purchase.concentrationMinPurchases
    && new Set(purchaseRows.filter((row) => recent(row.occurredAt, now, T.purchase.lookbackDays)).map((row) => row.supplierId)).size >= T.purchase.concentrationMinSuppliers;

  const saleRows = sales.filter((row) => row.eventId && recent(row.occurredAt, now, T.sales.comparisonDays * 2));
  const hasSalesTrend = [...new Set(saleRows.map((row) => row.currency))].some((currency) => saleRows.filter((row) => row.currency === currency && recent(row.occurredAt, now, T.sales.comparisonDays)).length >= T.sales.minSales && saleRows.filter((row) => row.currency === currency && row.occurredAt.getTime() >= now.getTime() - days(T.sales.comparisonDays * 2) && row.occurredAt.getTime() < now.getTime() - days(T.sales.comparisonDays)).length >= T.sales.minSales);

  const movementRows = movements.filter((row) => row.eventId && !row.isSaleMovement && !row.isPurchaseMovement && recent(row.occurredAt, now, T.inventory.lookbackDays));
  const hasInventoryPattern = [...new Set(movementRows.map((row) => `${row.productId}|${row.warehouseId}`))].some((key) => {
    const group = movementRows.filter((row) => `${row.productId}|${row.warehouseId}` === key);
    return group.filter((row) => (row.type === "ISSUE" || (row.type === "ADJUSTMENT" && row.quantity.lt(0))) && recent(row.occurredAt, now, T.inventory.reductionWindowDays)).length >= T.inventory.minReductions
      || group.filter((row) => row.type === "ADJUSTMENT").length > T.inventory.adjustmentSampleSize
      || thresholds.filter((row) => row.eventId && `${row.productId}|${row.warehouseId}` === key && recent(row.occurredAt, now, T.inventory.thresholdLookbackDays)).length >= T.inventory.minThresholdCrossings;
  });

  const hasBusinessTrend = [...new Set([...saleRows.map((row) => row.currency), ...expenseRows.map((row) => row.currency)])].some((currency) => {
    const boundary = now.getTime() - days(T.businessTrends.windowDays);
    const prior = boundary - days(T.businessTrends.windowDays);
    return saleRows.filter((row) => row.currency === currency && row.occurredAt.getTime() >= boundary).length >= T.businessTrends.minSales
      && saleRows.filter((row) => row.currency === currency && row.occurredAt.getTime() >= prior && row.occurredAt.getTime() < boundary).length >= T.businessTrends.minSales
      && expenseRows.filter((row) => row.currency === currency && row.occurredAt.getTime() >= boundary).length >= T.businessTrends.minExpenses
      && expenseRows.filter((row) => row.currency === currency && row.occurredAt.getTime() >= prior && row.occurredAt.getTime() < boundary).length >= T.businessTrends.minExpenses;
  });
  return [
    ...(!expenseBaseline && !expenseTrend && !hasDuplicateSample ? ["expense baselines"] : []),
    ...(!hasPurchaseComparison ? ["purchase price comparisons"] : []),
    ...(!hasSupplierComparison && !hasSupplierPattern && !hasSupplierConcentration ? ["supplier comparisons and patterns"] : []),
    ...(!hasSalesTrend ? ["sales trend comparisons"] : []),
    ...(!hasInventoryPattern ? ["inventory pattern history"] : []),
    ...(!hasBusinessTrend ? ["cross-department trend history"] : []),
  ];
}
