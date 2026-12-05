import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { recommendationFromFinding, recommendationFromShortage, recommendationFromSimulation, selectUniqueRecommendations } from "@/features/decisions/generation";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { decisionActionFingerprint } from "@/features/decisions/fingerprint";

const json = (value: unknown) => value as Prisma.InputJsonValue;

export async function generateOrganizationDecisions() {
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const [findings, forecastRun, simulationRuns] = await Promise.all([
      tx.businessFinding.findMany({ where: { organizationId: actor.organizationId, status: { in: ["OPEN", "INVESTIGATING"] } }, orderBy: [{ severity: "desc" }, { lastDetectedAt: "desc" }], take: 200, include: { evidence: { take: 100, select: { eventId: true } } } }),
      tx.forecastRun.findFirst({ where: { organizationId: actor.organizationId }, orderBy: { createdAt: "desc" }, include: { snapshots: { where: { kind: "INVENTORY_SHORTAGE" }, take: 250, include: { evidence: { take: 100, select: { eventId: true } } } } } }),
      tx.simulationRun.findMany({ where: { organizationId: actor.organizationId }, orderBy: { createdAt: "desc" }, take: 20, include: { snapshots: { where: { type: "FINANCIAL" }, take: 20, select: { type: true, result: true } } } }),
    ]);
    const recommendations = selectUniqueRecommendations([
      ...findings.map((finding) => recommendationFromFinding({ ...finding, financialImpact: finding.financialImpact?.toFixed(4) ?? null, impactCurrency: finding.impactCurrency?.trim() ?? null, confidence: finding.confidence?.toFixed(4) ?? null })).filter((item): item is NonNullable<typeof item> => item !== null),
      ...(forecastRun?.snapshots.map((snapshot) => recommendationFromShortage({ ...snapshot, confidence: snapshot.confidence.toFixed(4) })) ?? []).filter((item): item is NonNullable<typeof item> => item !== null),
      ...simulationRuns.map((run) => recommendationFromSimulation({ ...run, snapshots: run.snapshots })).filter((item): item is NonNullable<typeof item> => item !== null),
    ]);
    let created = 0;
    for (const recommendation of recommendations) {
      const decisionId = randomUUID();
      const inserted = await tx.decision.createMany({ data: [{
        id: decisionId, organizationId: actor.organizationId, identityKey: recommendation.identityKey, status: "PROPOSED",
        category: recommendation.category, severity: recommendation.severity, priority: recommendation.priority,
        title: recommendation.title, explanation: recommendation.explanation, expectedBenefits: json(recommendation.benefits), possibleRisks: json(recommendation.risks),
        recommendedAction: recommendation.action, actionType: recommendation.actionType, actionParameters: json(recommendation.parameters), parametersHash: decisionActionFingerprint(recommendation.actionType, recommendation.parameters),
        estimatedImpact: recommendation.estimatedImpact ? new Prisma.Decimal(recommendation.estimatedImpact) : null,
        impactCurrency: recommendation.impactCurrency, impactKind: recommendation.impactKind,
        confidence: recommendation.confidence ? new Prisma.Decimal(recommendation.confidence) : null,
        dataQuality: json(recommendation.dataQuality), createdByUserId: actor.userId, expiresAt: new Date(Date.now() + 30 * 86_400_000),
      }], skipDuplicates: true });
      if (!inserted.count) continue;
      created++;
      await tx.decisionActivity.createMany({ data: [
        { organizationId: actor.organizationId, decisionId, activity: "DETECTED", idempotencyKey: `${decisionId}:detected`, toStatus: "DETECTED", actorUserId: actor.userId, reason: "A deterministic rule matched verified organization-scoped source evidence.", detail: json({ identityKey: recommendation.identityKey }) },
        { organizationId: actor.organizationId, decisionId, activity: "PROPOSED", idempotencyKey: `${decisionId}:proposed`, fromStatus: "DETECTED", toStatus: "PROPOSED", actorUserId: actor.userId, reason: "The detected condition was classified as a review proposal; no operational action was taken.", detail: json({ source: recommendation.dataQuality.source }) },
      ] });
      const evidence = recommendation.evidence.map((item) => ({
        id: randomUUID(), organizationId: actor.organizationId, decisionId, type: item.type, sourceId: item.sourceId, note: item.note ?? null,
        findingId: item.type === "FINDING" ? item.sourceId : null,
        forecastSnapshotId: item.type === "FORECAST" ? item.sourceId : null,
        simulationRunId: item.type === "SIMULATION" ? item.sourceId : null,
        businessEventId: item.type === "BUSINESS_EVENT" ? item.sourceId : null,
      }));
      if (evidence.length) await tx.decisionEvidence.createMany({ data: evidence, skipDuplicates: true });
    }
    return { considered: recommendations.length, created };
  });
}
