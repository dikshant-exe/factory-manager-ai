import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { failureStatus, processClaimedBatch, retryDelayMs } from "@/features/perception/processing";
import { analyzeWithinTransaction } from "@/features/intelligence/server/engine";

const MAX_BATCH = 20;
const leaseMs = 120_000;

export async function processOrganizationEvents() {
  const claimToken = randomUUID();
  const claimed = await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => tx.$queryRaw<Array<{ id: string }>>`
    WITH ready AS (
      SELECT "id" FROM "BusinessEvent"
      WHERE "organizationId" = ${actor.organizationId}::uuid
        AND (("processingStatus" = 'PENDING'::"BusinessEventProcessingStatus" AND "availableAt" <= now())
          OR ("processingStatus" = 'PROCESSING'::"BusinessEventProcessingStatus" AND "claimedAt" < now() - (${leaseMs} * interval '1 millisecond')))
      ORDER BY "createdAt", "id"
      FOR UPDATE SKIP LOCKED
      LIMIT ${MAX_BATCH}
    )
    UPDATE "BusinessEvent" AS event
    SET "processingStatus" = 'PROCESSING'::"BusinessEventProcessingStatus",
        "processingAttempts" = event."processingAttempts" + 1,
        "claimedAt" = now(), "claimToken" = ${claimToken}::uuid, "lastError" = NULL
    FROM ready WHERE event."id" = ready."id"
    RETURNING event."id"::text AS id`);

  return processClaimedBatch(
    claimed,
    ({ id }) => processOne(id, claimToken),
    ({ id }) => recordFailure(id, claimToken),
  );
}

async function processOne(id: string, claimToken: string) {
  await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const event = await tx.businessEvent.findFirst({ where: { id, organizationId: actor.organizationId, processingStatus: "PROCESSING", claimToken }, select: { id: true, eventType: true, payload: true, processingAttempts: true } });
    if (!event) return false;

    if (event.eventType === "INVENTORY_REORDER_THRESHOLD_REACHED") {
      const payload = z.object({ productId: z.string().uuid(), productName: z.string().min(1), warehouseId: z.string().uuid(), warehouseName: z.string().min(1), onHand: z.string(), reorderLevel: z.string(), unit: z.string() }).parse(event.payload);
      const observation = await tx.businessObservation.upsert({
        where: { organizationId_idempotencyKey: { organizationId: actor.organizationId, idempotencyKey: `${event.id}:reorder` } },
        create: { organizationId: actor.organizationId, idempotencyKey: `${event.id}:reorder`, kind: "REORDER_THRESHOLD_REACHED", importance: "WARNING", title: `${payload.productName} is at its reorder threshold`, detail: `${payload.warehouseName} has ${payload.onHand} ${payload.unit} on hand; configured reorder level is ${payload.reorderLevel} ${payload.unit}.` },
        update: {}, select: { id: true },
      });
      await tx.businessEventEvidence.upsert({
        where: { organizationId_eventId_observationId: { organizationId: actor.organizationId, eventId: event.id, observationId: observation.id } },
        create: { organizationId: actor.organizationId, eventId: event.id, observationId: observation.id, relationship: "observed_from" },
        update: {},
      });
    }

    if (["EXPENSE_RECORDED", "PURCHASE_RECEIVED", "SALE_CONFIRMED", "STOCK_RECEIVED", "STOCK_REDUCED", "STOCK_ADJUSTED", "STOCK_TRANSFERRED", "INVENTORY_REORDER_THRESHOLD_REACHED"].includes(event.eventType)) {
      await analyzeWithinTransaction(tx, actor, event.eventType);
    }

    const updated = await tx.businessEvent.updateMany({ where: { id, organizationId: actor.organizationId, processingStatus: "PROCESSING", claimToken }, data: { processingStatus: "PROCESSED", processedAt: new Date(), claimedAt: null, claimToken: null, lastError: null } });
    if (!updated.count) throw new Error("Event claim expired before completion.");
    return true;
  });
}

async function recordFailure(id: string, claimToken: string) {
  await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const current = await tx.businessEvent.findFirst({ where: { id, organizationId: actor.organizationId, processingStatus: "PROCESSING", claimToken }, select: { processingAttempts: true } });
    if (!current) return;
    const status = failureStatus(current.processingAttempts);
    const availableAt = new Date(Date.now() + retryDelayMs(current.processingAttempts));
    await tx.businessEvent.updateMany({ where: { id, organizationId: actor.organizationId, processingStatus: "PROCESSING", claimToken }, data: { processingStatus: status, availableAt, claimedAt: null, claimToken: null, lastError: "Processing failed. This event is retained for a safe retry." } });
  });
}

export async function replayFailedOrganizationEvent(id: string) {
  const eventId = z.string().uuid().parse(id);
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => tx.businessEvent.updateMany({
    where: { id: eventId, organizationId: actor.organizationId, processingStatus: "FAILED" },
    data: { processingStatus: "PENDING", processingAttempts: 0, availableAt: new Date(), claimedAt: null, claimToken: null, processedAt: null, lastError: null },
  }));
}

export type EventProcessingResult = Awaited<ReturnType<typeof processOrganizationEvents>>;
