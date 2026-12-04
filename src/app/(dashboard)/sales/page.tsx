import { SalesScreen } from "@/features/operations/components/transaction-screens";
import { getSales } from "@/features/operations/server/queries";
export default async function SalesPage() { return <SalesScreen records={await getSales()} />; }
