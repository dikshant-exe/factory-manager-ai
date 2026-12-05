import { z } from "zod";

export const forecastHorizonSchema = z.coerce.number().pipe(z.union([z.literal(7), z.literal(30), z.literal(90)]));
export const forecastRunIdSchema = z.string().uuid();
export type ForecastHorizon = z.infer<typeof forecastHorizonSchema>;
export const forecastPointSchema = z.object({
  periodStart: z.iso.datetime(),
  value: z.string().regex(/^-?\d+(\.\d{1,4})?$/),
  lower: z.string().regex(/^-?\d+(\.\d{1,4})?$/),
  upper: z.string().regex(/^-?\d+(\.\d{1,4})?$/),
  weeklyRate: z.string().regex(/^-?\d+(\.\d{1,4})?$/).optional(),
  weeklyLower: z.string().regex(/^-?\d+(\.\d{1,4})?$/).optional(),
  weeklyUpper: z.string().regex(/^-?\d+(\.\d{1,4})?$/).optional(),
  remaining: z.string().regex(/^-?\d+(\.\d{1,4})?$/).optional(),
});
