import { notFound } from "next/navigation";
import { SupplierDetailView } from "@/features/operations/components/screens-detail";
import { getSupplier } from "@/features/operations/server/queries";
export default async function SupplierDetailPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const record = await getSupplier(id); if (!record) notFound(); return <SupplierDetailView record={record} />; }
