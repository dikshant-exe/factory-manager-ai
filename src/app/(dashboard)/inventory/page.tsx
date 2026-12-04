import { InventoryScreen } from "@/features/operations/components/screens";
import { getInventory } from "@/features/operations/server/queries";
export default async function InventoryPage() { return <InventoryScreen data={await getInventory()} />; }
