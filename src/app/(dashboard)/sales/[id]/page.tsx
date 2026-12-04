import { notFound } from "next/navigation";
import { SaleDetail } from "@/features/operations/components/transaction-screens";
import { getSale } from "@/features/operations/server/queries";
export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const sale = await getSale(id); if (!sale) notFound(); return <SaleDetail sale={sale} />; }
