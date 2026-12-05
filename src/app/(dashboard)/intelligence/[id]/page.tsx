import { notFound } from "next/navigation";
import { IntelligenceFindingPage } from "@/features/intelligence/components/intelligence-finding-page";
import { getIntelligenceFinding } from "@/features/intelligence/server/queries";

export default async function FindingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getIntelligenceFinding(id);
  if (!result?.finding) notFound();
  return <IntelligenceFindingPage finding={result.finding} role={result.role} />;
}
