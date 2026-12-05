import { PerceptionScreen } from "@/features/perception/components/perception-screen";
import { eventFilterSchema, getPerceptionOverview } from "@/features/perception/server/queries";

export default async function PerceptionPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const params = await searchParams;
  const category = eventFilterSchema.parse(params.category ?? "ALL");
  const overview = await getPerceptionOverview(category);
  return <PerceptionScreen overview={overview} category={category} />;
}
