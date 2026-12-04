import { aggregateRequirements, hasAvailableStock } from "@/features/operations/calculations";
import type { Prisma } from "@/generated/prisma/client";

/** Lock all affected products first, then check aggregate demand inside the same DB transaction. */
export async function lockAndCheckStockRequirements(
  items: readonly { productId: string; quantity: string }[],
  lockProducts: (productIds: string[]) => Promise<void>,
  readStock: (productId: string) => Promise<Prisma.Decimal>,
) {
  const requirements = aggregateRequirements(items);
  await lockProducts([...requirements.keys()].sort());
  for (const [productId, required] of requirements) {
    if (!hasAvailableStock(await readStock(productId), required)) {
      throw new Error("Insufficient stock for one or more products.");
    }
  }
}
