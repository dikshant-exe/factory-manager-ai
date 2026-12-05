import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";
import type { analysisFindingSchema } from "@/features/intelligence/schemas";

type Finding = z.infer<typeof analysisFindingSchema>;
type Actor = { organizationId: string; userId: string };

/** Persist stable, evidence-validated findings in the caller's authorized transaction. */
export async function persistFindings(tx: Prisma.TransactionClient, actor: Actor, findings: Finding[]) {
  let written = 0;
  for (const finding of findings) {
    if (!finding.evidenceEventIds.length) continue;
    const evidence = await tx.businessEvent.findMany({ where: { organizationId: actor.organizationId, id: { in: finding.evidenceEventIds } }, select: { id: true } });
    if (evidence.length !== new Set(finding.evidenceEventIds).size) continue;
    const existing = await tx.businessFinding.findUnique({ where: { organizationId_idempotencyKey: { organizationId: actor.organizationId, idempotencyKey: finding.key } }, select: { id: true, title: true, explanation: true, severity: true, impactKind: true, financialImpact: true, impactCurrency: true, confidence: true, calculation: true, status: true } });
    const explanation = `${finding.explanation}\n\nRecommended review: ${finding.nextAction}`;
    const wasResolved = existing?.status === "RESOLVED";
    const persisted = await tx.businessFinding.upsert({
      where: { organizationId_idempotencyKey: { organizationId: actor.organizationId, idempotencyKey: finding.key } },
      create: { organizationId: actor.organizationId, idempotencyKey: finding.key, title: finding.title, explanation, method: finding.rule, severity: finding.severity, impactKind: finding.impactKind, financialImpact: finding.financialImpact ? new Prisma.Decimal(finding.financialImpact) : null, impactCurrency: finding.currency, confidence: new Prisma.Decimal(finding.confidence), calculation: finding.calculation, firstDetectedAt: finding.detectedAt, lastDetectedAt: finding.detectedAt },
      update: { title: finding.title, explanation, severity: finding.severity, impactKind: finding.impactKind, financialImpact: finding.financialImpact ? new Prisma.Decimal(finding.financialImpact) : null, impactCurrency: finding.currency, confidence: new Prisma.Decimal(finding.confidence), calculation: finding.calculation, lastDetectedAt: finding.detectedAt, ...(wasResolved ? { status: "OPEN" as const, resolvedAt: null, acknowledgedAt: null, acknowledgedByUserId: null } : {}) },
      select: { id: true },
    });
    await tx.businessEventEvidence.createMany({ data: finding.evidenceEventIds.map((eventId) => ({ organizationId: actor.organizationId, eventId, findingId: persisted.id, relationship: "supports" })), skipDuplicates: true });
    let activity: "DETECTED" | "UPDATED" | "REOPENED" | null = existing ? null : "DETECTED";
    if (wasResolved) activity = "REOPENED";
    else if (existing && (existing.title !== finding.title || existing.explanation !== explanation || existing.severity !== finding.severity || existing.impactKind !== finding.impactKind || existing.impactCurrency !== finding.currency || (finding.financialImpact === null ? existing.financialImpact !== null : !existing.financialImpact?.eq(finding.financialImpact)) || !existing.confidence?.eq(finding.confidence) || JSON.stringify(existing.calculation) !== JSON.stringify(finding.calculation))) activity = "UPDATED";
    if (activity) {
      const fingerprint = createHash("sha256").update(JSON.stringify({ activity, title: finding.title, explanation, severity: finding.severity, impactKind: finding.impactKind, financialImpact: finding.financialImpact, calculation: finding.calculation })).digest("hex").slice(0, 20);
      await tx.intelligenceFindingActivity.createMany({ data: [{ organizationId: actor.organizationId, findingId: persisted.id, activity, idempotencyKey: `${persisted.id}:${activity}:${fingerprint}`, actorUserId: actor.userId, detail: { rule: finding.rule, severity: finding.severity, impactKind: finding.impactKind } }], skipDuplicates: true });
    }
    written++;
  }
  return written;
}
