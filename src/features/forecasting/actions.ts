"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { forecastHorizonSchema } from "@/features/forecasting/schemas";
import { generateOrganizationForecast } from "@/features/forecasting/server/engine";

export async function generateForecastAction(formData: FormData) {
  const parsed = forecastHorizonSchema.safeParse(formData.get("horizonDays"));
  if (!parsed.success) return;
  const result = await generateOrganizationForecast(parsed.data);
  revalidatePath("/forecasting");
  redirect(`/forecasting?horizonDays=${result.horizonDays}&runId=${result.runId}`);
}
