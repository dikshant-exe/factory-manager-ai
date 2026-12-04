import { Prisma } from "@/generated/prisma/client";

const MAX_STORED_AMOUNT = new Prisma.Decimal("1000000000000000");

export function amount(value: string) {
  return new Prisma.Decimal(value).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

export function lineTotal(quantity: string, price: string) {
  return enforceStorageRange(amount(quantity).mul(amount(price)));
}

export function sumAmounts(values: readonly Prisma.Decimal[]) {
  return enforceStorageRange(values.reduce((total, value) => total.add(value), new Prisma.Decimal(0)));
}

function enforceStorageRange(value: Prisma.Decimal) {
  const rounded = value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  if (rounded.abs().gte(MAX_STORED_AMOUNT)) throw new Error("OP:This total exceeds the supported financial precision.");
  return rounded;
}

export function availableStock(receipts: readonly Prisma.Decimal[], issues: readonly Prisma.Decimal[], adjustments: readonly Prisma.Decimal[]) {
  return sumAmounts([...receipts, ...adjustments, ...issues.map((issue) => issue.neg())]);
}

export function aggregateRequirements(items: readonly { productId: string; quantity: string }[]) {
  const totals = new Map<string, Prisma.Decimal>();
  for (const item of items) totals.set(item.productId, (totals.get(item.productId) ?? new Prisma.Decimal(0)).add(amount(item.quantity)));
  return totals;
}

export function hasAvailableStock(onHand: Prisma.Decimal, required: Prisma.Decimal) {
  return onHand.gte(required);
}
