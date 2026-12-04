import { PurchasesScreen } from "@/features/operations/components/transaction-screens";
import { getPurchases } from "@/features/operations/server/queries";
export default async function PurchasesPage() { return <PurchasesScreen records={await getPurchases()} />; }
