import assert from "node:assert/strict";
import { test } from "node:test";
import { businessEventPayloads, eventCategoryByType } from "@/features/perception/event-schemas";
import { failureStatus, processClaimedBatch, retryDelayMs } from "@/features/perception/processing";
import { findEventsInOrganization } from "@/features/perception/server/scoped-data";
import type { Prisma } from "@/generated/prisma/client";
import { recordBusinessEvent } from "@/features/perception/server/event-writer-core";

const base = {
  productId: "1f34dfcb-34b9-4ed5-92f8-2f527a4fb099",
  sku: "RM-STEEL",
  name: "Steel Coil",
};

test("event payloads are typed and reject missing or invalid source data", () => {
  assert.deepEqual(businessEventPayloads.PRODUCT_CREATED.parse({ ...base, productType: "RAW_MATERIAL" }), { ...base, productType: "RAW_MATERIAL" });
  assert.throws(() => businessEventPayloads.PRODUCT_CREATED.parse({ ...base, productType: "NOT_A_PRODUCT" }));
  assert.throws(() => businessEventPayloads.STOCK_RECEIVED.parse({ movementId: base.productId, productId: base.productId, productName: "Steel", warehouseId: "bad", warehouseName: "Main", quantity: "-5" }));
  assert.equal(eventCategoryByType.SALE_CONFIRMED, "SALES");
});

test("event creation derives tenant and actor identity from the server transaction context", async () => {
  const organizationId = "f2125323-7a26-4c48-9fcb-1e0fa75db7a1";
  const userId = "8f3f892e-9fc8-4750-8592-a00e02a47768";
  let created: unknown;
  const transaction = {
    businessEvent: {
      create: async (args: unknown) => { created = args; return { id: base.productId, createdAt: new Date(0) }; },
    },
  } as unknown as Prisma.TransactionClient;
  await recordBusinessEvent(transaction, { organizationId, userId }, {
    type: "PRODUCT_CREATED",
    sourceEntityType: "Product",
    sourceEntityId: base.productId,
    payload: { ...base, productType: "RAW_MATERIAL" },
    idempotencyKey: "op-key",
  });
  const data = (created as { data: Record<string, unknown> }).data;
  assert.equal(data.organizationId, organizationId);
  assert.equal(data.actorUserId, userId);
  assert.equal(data.eventType, "PRODUCT_CREATED");
  assert.equal(data.category, "PRODUCT");
  assert.equal(data.idempotencyKey, "op-key:PRODUCT_CREATED");
  assert.equal("organizationId" in (data.payload as object), false);
});

test("event insertion errors propagate so the enclosing Prisma transaction can roll back", async () => {
  const transaction = {
    businessEvent: { create: async () => { throw new Error("storage error"); } },
  } as unknown as Prisma.TransactionClient;
  await assert.rejects(recordBusinessEvent(transaction, { organizationId: base.productId, userId: base.productId }, {
    type: "PRODUCT_CREATED",
    sourceEntityType: "Product",
    sourceEntityId: base.productId,
    payload: { ...base, productType: "RAW_MATERIAL" },
  }), /storage error/);
});

test("processing retries with bounded exponential backoff and dead-letter limit", () => {
  assert.equal(retryDelayMs(1), 30_000);
  assert.equal(retryDelayMs(4), 240_000);
  assert.equal(retryDelayMs(100), 3_840_000);
  assert.equal(failureStatus(7), "PENDING");
  assert.equal(failureStatus(8), "FAILED");
});

test("claimed-event orchestration skips duplicate claims and isolates failures", async () => {
  const handled: string[] = [];
  const failures: string[] = [];
  const result = await processClaimedBatch(
    [{ id: "event-a" }, { id: "event-a" }, { id: "event-b" }],
    async ({ id }) => { handled.push(id); if (id === "event-b") throw new Error("transient"); },
    async ({ id }) => { failures.push(id); },
  );
  assert.deepEqual(handled, ["event-a", "event-b"]);
  assert.deepEqual(failures, ["event-b"]);
  assert.deepEqual(result, { processed: 1, failed: 1, skipped: 0 });
});

test("a claim lost to another worker is counted as skipped", async () => {
  const result = await processClaimedBatch([{ id: "event-a" }], async () => false, async () => assert.fail("must not record a failure for an expired claim"));
  assert.deepEqual(result, { processed: 0, failed: 0, skipped: 1 });
});

test("evidence retrieval constrains IDs to the authenticated organization", async () => {
  const organizationId = "f2125323-7a26-4c48-9fcb-1e0fa75db7a1";
  let received: unknown;
  const transaction = {
    businessEvent: {
      findMany: async (args: unknown) => { received = args; return []; },
    },
  } as unknown as Prisma.TransactionClient;
  await findEventsInOrganization(transaction, organizationId, [base.productId]);
  assert.deepEqual(received, {
    where: { organizationId, id: { in: [base.productId] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, eventType: true, category: true, sourceEntityType: true, sourceEntityId: true, payload: true, createdAt: true },
  });
});
