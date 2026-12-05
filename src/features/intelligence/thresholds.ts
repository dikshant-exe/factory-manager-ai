/** Central, code-configurable rule thresholds. Monetary thresholds use organization currency. */
export const INTELLIGENCE_THRESHOLDS = {
  expense: { baselineDays: 90, windowDays: 30, minBaselineCount: 5, largeMultiple: "3", severeMultiple: "6", minExcessAmount: "50", categoryChangeFraction: "0.30", minCategoryIncrease: "100", minPeriodRecords: 3, duplicateLookbackDays: 30, duplicateWindowDays: 7 },
  purchase: { lookbackDays: 90, priceIncreaseFraction: "0.15", severeIncreaseFraction: "0.30", minSupplierSamples: 2, supplierSpreadFraction: "0.15", supplierPatternDays: 30, minPatternPurchases: 3, supplierSpendChangeFraction: "0.50", concentrationMinPurchases: 5, concentrationMinSuppliers: 2, concentrationShare: "0.80", severeConcentrationShare: "0.95" },
  sales: { comparisonDays: 30, minSales: 3, revenueChangeFraction: "0.30", severeDeclineFraction: "-0.50", productChangeFraction: "0.50" },
  inventory: { lookbackDays: 90, reductionWindowDays: 30, minReductions: 3, severeReductions: 5, adjustmentSampleSize: 5, adjustmentOutlierMultiple: "3", severeAdjustmentMultiple: "6", thresholdLookbackDays: 90, minThresholdCrossings: 2, severeThresholdCrossings: 4 },
  businessTrends: { windowDays: 30, minSales: 3, minExpenses: 3, revenueDeclineFraction: "-0.20", expenseIncreaseFraction: "0.20" },
} as const;
