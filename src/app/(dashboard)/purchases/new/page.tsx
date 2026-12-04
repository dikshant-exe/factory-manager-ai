import { PurchaseForm } from "@/features/operations/components/transaction-screens";
import { getTransactionOptions } from "@/features/operations/server/queries";
export default async function NewPurchasePage() { return <PurchaseForm options={await getTransactionOptions()} />; }
