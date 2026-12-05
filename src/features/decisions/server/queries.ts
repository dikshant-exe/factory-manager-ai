import "server-only";

import { z } from "zod";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { decisionListFilterSchema } from "@/features/decisions/schemas";

export async function getDecisionCenter(rawFilter: unknown) {
  const filter = decisionListFilterSchema.parse(rawFilter);
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
    const [decisions, counts, tasks] = await Promise.all([
      tx.decision.findMany({
        where: { organizationId: actor.organizationId, ...(filter.status ? { status: filter.status } : {}), ...(filter.severity === "ALL" ? {} : { severity: filter.severity }), ...(filter.category === "ALL" ? {} : { category: filter.category }), ...(filter.priority === "HIGH" ? { priority: { gte: 80 } } : filter.priority === "MEDIUM" ? { priority: { gte: 50, lt: 80 } } : filter.priority === "LOW" ? { priority: { lt: 50 } } : {}) },
        orderBy: [{ priority: "desc" }, { createdAt: "desc" }], take: 100,
        select: { id: true, status: true, category: true, severity: true, priority: true, title: true, explanation: true, recommendedAction: true, estimatedImpact: true, impactCurrency: true, impactKind: true, confidence: true, dataQuality: true, version: true, expiresAt: true, createdAt: true, _count: { select: { evidence: true, approvals: true, executions: true } } },
      }),
      tx.decision.groupBy({ by: ["status"], where: { organizationId: actor.organizationId }, _count: { _all: true } }),
      tx.operationalTask.findMany({ where: { organizationId: actor.organizationId }, orderBy: { createdAt: "desc" }, take: 25, select: { id: true, type: true, status: true, title: true, createdAt: true, decision: { select: { id: true, title: true } }, execution: { select: { id: true, status: true, completedAt: true } } } }),
    ]);
    return { decisions, counts, tasks, role: actor.role };
  });
}

export async function getDecisionDetail(rawId: string) {
  const id = z.string().uuid().parse(rawId);
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
    const decision = await tx.decision.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        evidence: { orderBy: { createdAt: "asc" }, include: { finding: { select: { id: true, title: true, method: true, status: true, severity: true } }, forecastSnapshot: { select: { id: true, label: true, kind: true, warning: true, sampleSize: true, confidence: true, method: true, run: { select: { id: true, createdAt: true, horizonDays: true } } } }, simulationRun: { select: { id: true, scenarioName: true, scenarioVersion: true, createdAt: true } }, businessEvent: { select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, createdAt: true } } } },
        activities: { orderBy: { createdAt: "desc" }, take: 50, include: { actor: { select: { name: true, email: true } } } },
        approvals: { orderBy: { createdAt: "desc" }, take: 20, include: { approver: { select: { name: true, email: true } } } },
        executions: { orderBy: { createdAt: "desc" }, take: 10, include: { task: true, activities: { orderBy: { createdAt: "desc" }, take: 20 }, evidence: { include: { decisionEvidence: { select: { id: true, type: true, sourceId: true, note: true } } } } } },
        tasks: { orderBy: { createdAt: "desc" }, take: 20 },
      },
    });
    return { decision, role: actor.role };
  });
}
