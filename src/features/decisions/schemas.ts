import { z } from "zod";

export const decisionStatusSchema = z.enum(["DETECTED", "PROPOSED", "UNDER_REVIEW", "APPROVED", "REJECTED", "EXECUTING", "COMPLETED", "FAILED", "CANCELLED", "EXPIRED"]);
export const decisionActionTypeSchema = z.enum(["INVENTORY_REORDER_REVIEW", "INVENTORY_INVESTIGATION", "SUPPLIER_REVIEW", "EXPENSE_REVIEW", "SALES_REVIEW", "SCENARIO_REVIEW"]);
export const decisionListFilterSchema = z.object({ status: decisionStatusSchema.optional().catch(undefined), priority: z.enum(["ALL", "HIGH", "MEDIUM", "LOW"]).catch("ALL"), severity: z.enum(["ALL", "LOW", "MEDIUM", "HIGH", "CRITICAL"]).catch("ALL"), category: z.enum(["ALL", "INVENTORY", "SUPPLIER", "EXPENSE", "SALES", "OPERATIONS", "SCENARIO_REVIEW"]).catch("ALL") });
export const decisionIdSchema = z.object({ decisionId: z.string().uuid(), version: z.coerce.number().int().positive() });
export const rejectDecisionSchema = decisionIdSchema.extend({ reason: z.string().trim().min(8, "Explain why this decision is being rejected.").max(1000) });

export const decisionActionParametersSchema = z.object({
  taskTitle: z.string().trim().min(1).max(180),
  taskDescription: z.string().trim().min(1).max(2000),
  sourceType: z.enum(["FINDING", "FORECAST", "SIMULATION"]),
  sourceId: z.string().uuid(),
});

export type DecisionStatus = z.infer<typeof decisionStatusSchema>;
export type DecisionActionType = z.infer<typeof decisionActionTypeSchema>;
export type DecisionActionParameters = z.infer<typeof decisionActionParametersSchema>;
