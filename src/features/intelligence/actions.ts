"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { analyzeOrganization } from "@/features/intelligence/server/engine";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { findingActionSchema } from "@/features/intelligence/schemas";
import { acknowledgeFindingInTransaction, resolveFindingInTransaction } from "@/features/intelligence/lifecycle";

const readId = (formData: FormData) => findingActionSchema.safeParse({ findingId: formData.get("findingId") });

export async function analyzeOrganizationAction() {
  const result = await analyzeOrganization();
  revalidatePath("/intelligence");
  const insufficient = encodeURIComponent(result.insufficient.join(","));
  const coverage = encodeURIComponent(result.coverageLimits.join(","));
  redirect(`/intelligence?analysis=complete&findings=${result.persistedFindings}&insufficient=${insufficient}&coverage=${coverage}`);
}

export async function acknowledgeFindingAction(formData: FormData) {
  const parsed = readId(formData);
  if (!parsed.success) return;
  await withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => acknowledgeFindingInTransaction(tx, actor, parsed.data.findingId));
  revalidatePath("/intelligence");
}

export async function resolveFindingAction(formData: FormData) {
  const parsed = readId(formData);
  if (!parsed.success) return;
  await withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => resolveFindingInTransaction(tx, actor, parsed.data.findingId));
  revalidatePath("/intelligence");
}

export async function investigateFindingAction(formData: FormData) {
  const parsed = readId(formData);
  if (!parsed.success) return;
  const investigationId = await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const finding = await tx.businessFinding.findFirst({ where: { id: parsed.data.findingId, organizationId: actor.organizationId }, include: { evidence: { select: { eventId: true } } } });
    if (!finding || finding.status === "RESOLVED" || finding.status === "DISMISSED") return null;
    if (finding.investigationId) return finding.investigationId;
    const eventIds = [...new Set(finding.evidence.map((item) => item.eventId))];
    if (!eventIds.length) return null;
    const investigation = await tx.businessInvestigation.upsert({
      where: { organizationId_idempotencyKey: { organizationId: actor.organizationId, idempotencyKey: `intelligence:finding:${finding.id}` } },
      create: { organizationId: actor.organizationId, idempotencyKey: `intelligence:finding:${finding.id}`, title: `Investigation: ${finding.title}`.slice(0, 180), description: finding.explanation, openedByUserId: actor.userId },
      update: {},
    });
    await tx.businessInvestigationEvent.createMany({ data: eventIds.map((eventId) => ({ organizationId: actor.organizationId, investigationId: investigation.id, eventId })), skipDuplicates: true });
    await tx.businessFinding.update({ where: { id_organizationId: { id: finding.id, organizationId: actor.organizationId } }, data: { investigationId: investigation.id, status: "INVESTIGATING" } });
    await tx.intelligenceFindingActivity.createMany({ data: [{ organizationId: actor.organizationId, findingId: finding.id, activity: "INVESTIGATION_STARTED", idempotencyKey: `${finding.id}:INVESTIGATION_STARTED:${investigation.id}`, actorUserId: actor.userId, detail: { investigationId: investigation.id } }], skipDuplicates: true });
    return investigation.id;
  });
  revalidatePath("/intelligence");
  if (investigationId) redirect(`/intelligence/${parsed.data.findingId}`);
}
