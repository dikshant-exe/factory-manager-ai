import { PartnersScreen } from "@/features/operations/components/screens";
import { getPartners } from "@/features/operations/server/queries";
export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) { const { q = "" } = await searchParams; return <PartnersScreen kind="supplier" records={await getPartners("supplier", q.slice(0, 80))} search={q.slice(0, 80)} />; }
