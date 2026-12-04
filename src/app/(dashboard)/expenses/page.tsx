import { ExpensesScreen } from "@/features/operations/components/transaction-screens";
import { getExpenses, getPartners } from "@/features/operations/server/queries";
export default async function ExpensesPage() { const [records, suppliers] = await Promise.all([getExpenses(), getPartners("supplier")]); return <ExpensesScreen records={records} suppliers={suppliers} />; }
