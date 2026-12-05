import { IntelligenceCenter } from "@/features/intelligence/components/intelligence-center";
import { getIntelligenceCenter, severityFilterSchema } from "@/features/intelligence/server/queries";

export default async function IntelligencePage({ searchParams }: { searchParams: Promise<{ severity?: string; analysis?: string; findings?: string; insufficient?: string; coverage?: string }> }) {
  const params = await searchParams;
  const severity = severityFilterSchema.parse(params.severity ?? "ALL");
  const center = await getIntelligenceCenter(severity);
  const analysis = params.analysis === "complete" ? { findings: params.findings, insufficient: params.insufficient, coverage: params.coverage } : undefined;
  return <IntelligenceCenter center={center} severity={severity} analysis={analysis} />;
}
