import { ForecastingCenter } from "@/features/forecasting/components/forecasting-center";
import { forecastHorizonSchema, forecastRunIdSchema } from "@/features/forecasting/schemas";
import { getForecastingCenter } from "@/features/forecasting/server/queries";

export default async function ForecastingPage({ searchParams }: { searchParams: Promise<{ horizonDays?: string | string[]; runId?: string | string[] }> }) {
  const params = await searchParams;
  const horizonResult = forecastHorizonSchema.safeParse(typeof params.horizonDays === "string" ? params.horizonDays : "30");
  const horizonDays = horizonResult.success ? horizonResult.data : 30;
  const runId = typeof params.runId === "string" && forecastRunIdSchema.safeParse(params.runId).success ? params.runId : undefined;
  const center = await getForecastingCenter(horizonDays, runId);
  return <ForecastingCenter center={center} horizonDays={horizonDays} />;
}
