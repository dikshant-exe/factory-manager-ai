import "server-only";

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { businessEventPayloads, type BusinessEventType } from "@/features/perception/event-schemas";
import { findEventsInOrganization } from "@/features/perception/server/scoped-data";

const eventIdsSchema = z.array(z.string().uuid()).min(1).max(100);
const eventTypeNames = Object.keys(businessEventPayloads) as [BusinessEventType, ...BusinessEventType[]];
const investigationId = z.string().uuid().optional();
const importance = z.enum(["INFO", "WARNING", "HIGH"]);

async function assertEvidenceExists(tx: Prisma.TransactionClient, organizationId: string, ids: string[]) {
  const uniqueIds = [...new Set(ids)];
  const found = await findEventsInOrganization(tx, organizationId, uniqueIds);
  if (found.length !== uniqueIds.length) throw new Error("Evidence must belong to the active organization.");
  return uniqueIds;
}

export async function getBusinessHistory(input: { before?: Date; eventTypes?: string[]; limit?: number } = {}) {
  const args = z.object({ before: z.date().optional(), eventTypes: z.array(z.enum(eventTypeNames)).max(21).optional(), limit: z.number().int().min(1).max(100).default(50) }).parse(input);
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.businessEvent.findMany({
    where: { organizationId: actor.organizationId, ...(args.before ? { createdAt: { lt: args.before } } : {}), ...(args.eventTypes ? { eventType: { in: args.eventTypes } } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: args.limit,
    select: { id: true, eventType: true, category: true, sourceEntityType: true, sourceEntityId: true, payload: true, actorUserId: true, correlationId: true, createdAt: true },
  }));
}

export async function getInvestigations() {
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.businessInvestigation.findMany({
    where: { organizationId: actor.organizationId }, orderBy: { updatedAt: "desc" }, take: 100,
    include: { events: { orderBy: { createdAt: "desc" }, take: 100, include: { event: { select: { id: true, eventType: true, category: true, createdAt: true } } } }, observations: true, findings: true },
  }));
}

export async function createInvestigation(input: { title: string; description?: string; eventIds: string[] }) {
  const args = z.object({ title: z.string().trim().min(1).max(180), description: z.string().trim().max(4000).optional(), eventIds: eventIdsSchema }).parse(input);
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const ids = await assertEvidenceExists(tx, actor.organizationId, args.eventIds);
    const investigation = await tx.businessInvestigation.create({ data: { organizationId: actor.organizationId, title: args.title, description: args.description, openedByUserId: actor.userId } });
    await tx.businessInvestigationEvent.createMany({ data: ids.map((eventId) => ({ organizationId: actor.organizationId, investigationId: investigation.id, eventId })), skipDuplicates: true });
    return { id: investigation.id };
  });
}

export async function recordObservation(input: { idempotencyKey: string; kind: string; title: string; detail: string; importance: z.infer<typeof importance>; eventIds: string[]; investigationId?: string }) {
  const args = z.object({
    idempotencyKey: z.string().trim().min(1).max(180), kind: z.string().trim().min(1).max(80), title: z.string().trim().min(1).max(180),
    detail: z.string().trim().min(1).max(6000), importance, eventIds: eventIdsSchema, investigationId,
  }).parse(input);
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const ids = await assertEvidenceExists(tx, actor.organizationId, args.eventIds);
    if (args.investigationId && !await tx.businessInvestigation.findFirst({ where: { id: args.investigationId, organizationId: actor.organizationId }, select: { id: true } })) throw new Error("Investigation must belong to the active organization.");
    const observation = await tx.businessObservation.upsert({
      where: { organizationId_idempotencyKey: { organizationId: actor.organizationId, idempotencyKey: args.idempotencyKey } },
      create: { organizationId: actor.organizationId, idempotencyKey: args.idempotencyKey, kind: args.kind, title: args.title, detail: args.detail, importance: args.importance, investigationId: args.investigationId, observedAt: new Date() },
      update: {},
      select: { id: true },
    });
    await tx.businessEventEvidence.createMany({ data: ids.map((eventId) => ({ organizationId: actor.organizationId, eventId, observationId: observation.id, relationship: "supports" })), skipDuplicates: true });
    if (args.investigationId) await tx.businessInvestigation.update({ where: { id_organizationId: { id: args.investigationId, organizationId: actor.organizationId } }, data: { status: "INVESTIGATING" } });
    return { id: observation.id };
  });
}

export async function recordFinding(input: { idempotencyKey: string; title: string; explanation: string; method: string; confidence?: string; eventIds: string[]; investigationId?: string }) {
  const args = z.object({
    idempotencyKey: z.string().trim().min(1).max(180), title: z.string().trim().min(1).max(180), explanation: z.string().trim().min(1).max(6000),
    method: z.string().trim().min(1).max(80), confidence: z.string().regex(/^(0(\\.\\d{1,4})?|1(\\.0{1,4})?)$/).optional(), eventIds: eventIdsSchema, investigationId,
  }).parse(input);
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const ids = await assertEvidenceExists(tx, actor.organizationId, args.eventIds);
    if (args.investigationId && !await tx.businessInvestigation.findFirst({ where: { id: args.investigationId, organizationId: actor.organizationId }, select: { id: true } })) throw new Error("Investigation must belong to the active organization.");
    const finding = await tx.businessFinding.upsert({
      where: { organizationId_idempotencyKey: { organizationId: actor.organizationId, idempotencyKey: args.idempotencyKey } },
      create: { organizationId: actor.organizationId, investigationId: args.investigationId, idempotencyKey: args.idempotencyKey, title: args.title, explanation: args.explanation, method: args.method, confidence: args.confidence ? new Prisma.Decimal(args.confidence) : null },
      update: {},
      select: { id: true },
    });
    await tx.businessEventEvidence.createMany({ data: ids.map((eventId) => ({ organizationId: actor.organizationId, eventId, findingId: finding.id, relationship: "supports" })), skipDuplicates: true });
    if (args.investigationId) await tx.businessInvestigation.update({ where: { id_organizationId: { id: args.investigationId, organizationId: actor.organizationId } }, data: { status: "INVESTIGATING" } });
    return { id: finding.id };
  });
}
