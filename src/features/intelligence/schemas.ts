import { z } from "zod";

export const findingSeveritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
export const impactKindSchema = z.enum(["CONFIRMED", "ESTIMATED", "UNQUANTIFIED"]);
export const analyzerNameSchema = z.enum(["expenses", "purchasePrices", "suppliers", "sales", "inventory"]);

export const analysisFindingSchema = z.object({
  key: z.string().min(1).max(180),
  rule: z.string().min(1).max(80),
  detectedAt: z.date(),
  title: z.string().min(1).max(180),
  explanation: z.string().min(1).max(6000),
  nextAction: z.string().min(1).max(500),
  severity: findingSeveritySchema,
  impactKind: impactKindSchema,
  confidence: z.string().regex(/^(0(\.\d{1,4})?|1(\.0{1,4})?)$/),
  financialImpact: z.string().regex(/^\d{1,15}(\.\d{1,4})?$/).nullable(),
  currency: z.string().length(3).nullable(),
  calculation: z.record(z.string(), z.string()),
  evidenceEventIds: z.array(z.string().uuid()).min(1).max(100),
});

export const findingActionSchema = z.object({ findingId: z.string().uuid() });
