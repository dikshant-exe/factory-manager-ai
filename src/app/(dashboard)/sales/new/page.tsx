import { SaleForm } from "@/features/operations/components/transaction-screens";
import { getTransactionOptions } from "@/features/operations/server/queries";
export default async function NewSalePage() { return <SaleForm options={await getTransactionOptions()} />; }
