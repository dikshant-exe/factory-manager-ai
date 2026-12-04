import { PartnersScreen } from "@/features/operations/components/screens";
import { getPartners } from "@/features/operations/server/queries";
export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) { const { q = "" } = await searchParams; return <PartnersScreen kind="customer" records={await getPartners("customer", q.slice(0, 80))} search={q.slice(0, 80)} />; }
