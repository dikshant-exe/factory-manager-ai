import { notFound } from "next/navigation";
import { CustomerDetailView } from "@/features/operations/components/screens-detail";
import { getCustomer } from "@/features/operations/server/queries";
export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; const record = await getCustomer(id); if (!record) notFound(); return <CustomerDetailView record={record} />; }
