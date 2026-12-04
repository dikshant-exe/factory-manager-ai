import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@/generated/prisma/client";
import { aggregateRequirements, amount, availableStock, hasAvailableStock, lineTotal, sumAmounts } from "@/features/operations/calculations";
import { lockAndCheckStockRequirements } from "@/features/operations/stock-workflow";
import { movementInput, productInput, purchaseInput, saleInput } from "@/features/operations/schemas";

test("financial calculations use decimal arithmetic without binary rounding", () => {
  assert.equal(lineTotal("0.1", "0.2").toFixed(4), "0.0200");
  assert.equal(sumAmounts([amount("0.1"), amount("0.2")]).toFixed(4), "0.3000");
  assert.throws(() => lineTotal("999999999999999", "2"), /supported financial precision/);
});

test("stock ledger math includes signed adjustments and issues", () => {
  const result = availableStock([amount("12.5")], [amount("3.25")], [amount("-1.5")]);
  assert.equal(result.toFixed(4), "7.7500");
  assert.equal(hasAvailableStock(result, amount("7.75")), true);
  assert.equal(hasAvailableStock(result, amount("7.7501")), false);
});

test("duplicate sale lines aggregate stock requirements by product", () => {
  const requirements = aggregateRequirements([{ productId: "one", quantity: "3.125" }, { productId: "one", quantity: "2.875" }, { productId: "two", quantity: "1" }]);
  assert.equal(requirements.get("one")?.toFixed(4), "6.0000");
  assert.equal(requirements.size, 2);
});

test("sale stock workflow locks products before reading aggregate availability", async () => {
  const order: string[] = [];
  await lockAndCheckStockRequirements(
    [{ productId: "z", quantity: "2" }, { productId: "a", quantity: "1" }, { productId: "z", quantity: "3" }],
    async (ids) => { order.push(`lock:${ids.join(",")}`); },
    async (id) => { order.push(`read:${id}`); return amount(id === "z" ? "5" : "1"); },
  );
  assert.deepEqual(order, ["lock:a,z", "read:z", "read:a"]);
  await assert.rejects(() => lockAndCheckStockRequirements(
    [{ productId: "a", quantity: "2" }], async () => {}, async () => amount("1"),
  ), /Insufficient stock/);
});

test("forms reject invalid money, missing sale items and cross-type stock quantities", () => {
  assert.equal(productInput.safeParse({ sku: "", name: "", type: "OTHER", unit: "kg", reorderLevel: "-1" }).success, false);
  assert.equal(saleInput.safeParse({ warehouseId: "not-a-uuid", discountAmount: "0", idempotencyKey: "x", items: [] }).success, false);
  assert.equal(purchaseInput.safeParse({ supplierId: "bad", warehouseId: "bad", idempotencyKey: "x", items: [] }).success, false);
  assert.equal(movementInput.safeParse({ productId: "not-a-uuid", warehouseId: "not-a-uuid", type: "ISSUE", quantity: "-2", idempotencyKey: "x" }).success, false);
  assert.ok(new Prisma.Decimal("0.1").add(new Prisma.Decimal("0.2")).eq(amount("0.3")));
});

test("business forms discard browser supplied tenant and actor identifiers", () => {
  const parsed = saleInput.parse({ warehouseId: "8af3a1fc-a95c-4ef6-b0b0-02822bc5854c", discountAmount: "0", idempotencyKey: "8af3a1fc-a95c-4ef6-b0b0-02822bc5854c", items: [{ productId: "8af3a1fc-a95c-4ef6-b0b0-02822bc5854c", quantity: "1" }], organizationId: "attacker-org", userId: "attacker-user" });
  assert.equal("organizationId" in parsed, false);
  assert.equal("userId" in parsed, false);
});
