import { randomUUID } from "node:crypto";
import { z } from "zod";
import { SimulationCenter } from "@/features/simulation/components/simulation-center";
import { getSimulationCenter } from "@/features/simulation/server/queries";

const id = z.string().uuid();

export default async function SimulationsPage({ searchParams }: { searchParams: Promise<{ batch?: string; error?: string }> }) {
  const params = await searchParams;
  const batch = params.batch && id.safeParse(params.batch).success ? params.batch : undefined;
  const center = await getSimulationCenter(batch);
  return <SimulationCenter center={center} requestKey={randomUUID()} errorMessage={params.error} />;
}
