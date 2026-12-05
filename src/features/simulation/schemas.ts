import { z } from "zod";

const id = z.string().uuid();
const percent = z.string().trim().regex(/^-?\d{1,4}(?:\.\d{1,2})?$/, "Enter a percentage with up to two decimal places.");
const moneyDelta = z.string().trim().regex(/^-?\d{1,15}(?:\.\d{1,4})?$/, "Enter an amount with up to four decimal places.");
const categories = ["MATERIALS", "PAYROLL", "UTILITIES", "RENT", "MAINTENANCE", "SHIPPING", "OTHER"] as const;
export const simulationScenarioTypeSchema = z.enum(["SALES", "SUPPLIER_COST", "OPERATING_EXPENSE", "INVENTORY", "COMBINED"]);

export const expenseAdjustmentSchema = z.object({
  category: z.enum(categories),
  percentChange: percent,
  monthlyFixedChange: moneyDelta,
});

export const simulationConfigurationSchema = z.object({
  salesVolumePercent: percent,
  sellingPricePercent: percent,
  purchaseCostPercent: percent,
  supplierId: id.optional(),
  expenseAdjustments: z.array(expenseAdjustmentSchema).max(categories.length),
}).superRefine((config, context) => {
  const volume = Number(config.salesVolumePercent);
  const price = Number(config.sellingPricePercent);
  const purchase = Number(config.purchaseCostPercent);
  if (volume < -100 || volume > 500) context.addIssue({ code: "custom", path: ["salesVolumePercent"], message: "Sales volume change must be between -100% and 500%." });
  if (price < -100 || price > 1000) context.addIssue({ code: "custom", path: ["sellingPricePercent"], message: "Price change must be between -100% and 1,000%." });
  if (purchase < -100 || purchase > 1000) context.addIssue({ code: "custom", path: ["purchaseCostPercent"], message: "Purchase cost change must be between -100% and 1,000%." });
  config.expenseAdjustments.forEach((adjustment, index) => {
    const expensePercent = Number(adjustment.percentChange);
    if (expensePercent < -100 || expensePercent > 1000) context.addIssue({ code: "custom", path: ["expenseAdjustments", index, "percentChange"], message: "Expense change must be between -100% and 1,000%." });
  });
  if (new Set(config.expenseAdjustments.map((item) => item.category)).size !== config.expenseAdjustments.length) context.addIssue({ code: "custom", path: ["expenseAdjustments"], message: "Each expense category can only be changed once." });
  const active = volume !== 0 || price !== 0 || purchase !== 0 || config.expenseAdjustments.some((item) => Number(item.percentChange) !== 0 || Number(item.monthlyFixedChange) !== 0);
  if (!active) context.addIssue({ code: "custom", message: "Enter at least one non-zero scenario change." });
  if (config.supplierId && purchase === 0) context.addIssue({ code: "custom", path: ["supplierId"], message: "Enter a purchase cost change when targeting a supplier." });
});

export const saveSimulationScenarioSchema = z.object({
  scenarioId: id.optional(),
  type: simulationScenarioTypeSchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  configuration: simulationConfigurationSchema,
}).superRefine((scenario, context) => {
  const { configuration: config, type } = scenario;
  const sales = Number(config.salesVolumePercent) !== 0 || Number(config.sellingPricePercent) !== 0;
  const volume = Number(config.salesVolumePercent) !== 0;
  const purchase = Number(config.purchaseCostPercent) !== 0;
  const expenses = config.expenseAdjustments.some((item) => Number(item.percentChange) !== 0 || Number(item.monthlyFixedChange) !== 0);
  const invalid = type === "SALES" ? (!sales || purchase || expenses)
    : type === "SUPPLIER_COST" ? (!purchase || sales || expenses)
      : type === "OPERATING_EXPENSE" ? (!expenses || sales || purchase)
        : type === "INVENTORY" ? (!volume || Number(config.sellingPricePercent) !== 0 || purchase || expenses)
          : false;
  if (invalid) context.addIssue({ code: "custom", path: ["type"], message: "The assumptions must match the selected scenario type. Choose Combined to mix supported changes." });
});

export const runSimulationSchema = z.object({
  requestKey: id,
  scenarioIds: z.array(id).min(1).max(10),
}).refine((value) => new Set(value.scenarioIds).size === value.scenarioIds.length, { path: ["scenarioIds"], message: "Select each scenario once." });

export const archiveSimulationSchema = z.object({ scenarioId: id });

export type SimulationConfiguration = z.infer<typeof simulationConfigurationSchema>;
export type ExpenseAdjustment = z.infer<typeof expenseAdjustmentSchema>;
