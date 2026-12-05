import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { businessEventPayloads, eventCategoryByType, type BusinessEventType } from "@/features/perception/event-schemas";

type Actor = { organizationId: string; userId: string };

export async function recordBusinessEvent<T extends BusinessEventType>(
  transaction: Prisma.TransactionClient,
  actor: Actor,
  event: {
    type: T;
    sourceEntityType: string;
    sourceEntityId: string;
    payload: unknown;
    correlationId?: string;
    idempotencyKey?: string;
  },
) {
  const payload = businessEventPayloads[event.type].parse(event.payload);
  const idempotencyKey = event.idempotencyKey
    ? (event.idempotencyKey + ":" + event.type).slice(0, 160)
    : randomUUID();
  return transaction.businessEvent.create({
    data: {
      organizationId: actor.organizationId,
      eventType: event.type,
      category: eventCategoryByType[event.type],
      sourceEntityType: event.sourceEntityType,
      sourceEntityId: event.sourceEntityId,
      payload: payload as Prisma.InputJsonValue,
      actorUserId: actor.userId,
      correlationId: event.correlationId,
      idempotencyKey,
    },
    select: { id: true, createdAt: true },
  });
}
