import type { Prisma } from "@/generated/prisma/client";

export function findEventsInOrganization(transaction: Prisma.TransactionClient, organizationId: string, eventIds: readonly string[]) {
  return transaction.businessEvent.findMany({
    where: { organizationId, id: { in: [...eventIds] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, eventType: true, category: true, sourceEntityType: true, sourceEntityId: true, payload: true, createdAt: true },
  });
}

export function findEventInOrganization(transaction: Prisma.TransactionClient, organizationId: string, eventId: string) {
  return transaction.businessEvent.findFirst({
    where: { id: eventId, organizationId },
    select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, payload: true, createdAt: true },
  });
}
