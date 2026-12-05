import { Prisma } from "@/generated/prisma/client";
import { findingActionSchema } from "@/features/intelligence/schemas";

type Actor = { organizationId: string; userId: string };

export async function acknowledgeFindingInTransaction(tx: Prisma.TransactionClient, actor: Actor, rawId: string) {
  const { findingId } = findingActionSchema.parse({ findingId: rawId });
  const finding = await tx.businessFinding.findFirst({ where: { id: findingId, organizationId: actor.organizationId }, select: { id: true, status: true, acknowledgedAt: true } });
  if (!finding || finding.acknowledgedAt || finding.status === "RESOLVED" || finding.status === "DISMISSED") return false;
  const now = new Date();
  const updated = await tx.businessFinding.updateMany({ where: { id: finding.id, organizationId: actor.organizationId, acknowledgedAt: null, status: { in: ["OPEN", "INVESTIGATING"] } }, data: { acknowledgedAt: now, acknowledgedByUserId: actor.userId } });
  if (!updated.count) return false;
  await tx.intelligenceFindingActivity.createMany({ data: [{ organizationId: actor.organizationId, findingId: finding.id, activity: "ACKNOWLEDGED", idempotencyKey: `${finding.id}:ACKNOWLEDGED:${now.toISOString()}`, actorUserId: actor.userId }], skipDuplicates: true });
  return true;
}

export async function resolveFindingInTransaction(tx: Prisma.TransactionClient, actor: Actor, rawId: string) {
  const { findingId } = findingActionSchema.parse({ findingId: rawId });
  const finding = await tx.businessFinding.findFirst({ where: { id: findingId, organizationId: actor.organizationId }, select: { id: true, status: true } });
  if (!finding || finding.status === "RESOLVED" || finding.status === "DISMISSED") return false;
  const now = new Date();
  const updated = await tx.businessFinding.updateMany({ where: { id: finding.id, organizationId: actor.organizationId, status: { in: ["OPEN", "INVESTIGATING"] } }, data: { status: "RESOLVED", resolvedAt: now } });
  if (!updated.count) return false;
  await tx.intelligenceFindingActivity.createMany({ data: [{ organizationId: actor.organizationId, findingId: finding.id, activity: "RESOLVED", idempotencyKey: `${finding.id}:RESOLVED:${now.toISOString()}`, actorUserId: actor.userId }], skipDuplicates: true });
  return true;
}
