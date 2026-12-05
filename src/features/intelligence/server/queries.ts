import "server-only";

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { withOrganizationAuthorization } from "@/lib/auth/access";

export const severityFilterSchema = z.enum(["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW"]).catch("ALL");

export async function getIntelligenceCenter(severity: z.infer<typeof severityFilterSchema> = "ALL") {
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
    const where: Prisma.BusinessFindingWhereInput = { organizationId: actor.organizationId, status: { in: ["OPEN", "INVESTIGATING"] }, ...(severity === "ALL" ? {} : { severity }) };
    const [findings, severityCounts, leakRecords, recentInvestigations] = await Promise.all([
      tx.businessFinding.findMany({ where, orderBy: [{ lastDetectedAt: "desc" }], take: 100, include: { evidence: { orderBy: { createdAt: "asc" }, take: 100, include: { event: { select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, createdAt: true } } } }, investigation: { select: { id: true, title: true, status: true } } } }),
      tx.businessFinding.groupBy({ by: ["severity"], where: { organizationId: actor.organizationId, status: { in: ["OPEN", "INVESTIGATING"] } }, _count: { _all: true } }),
      tx.businessFinding.findMany({ where: { organizationId: actor.organizationId, status: { in: ["OPEN", "INVESTIGATING"] }, method: { in: ["purchase.unit_price_increase", "expense.category_increase"] }, financialImpact: { not: null } }, select: { financialImpact: true, impactCurrency: true } }),
      tx.businessInvestigation.findMany({ where: { organizationId: actor.organizationId }, orderBy: { updatedAt: "desc" }, take: 5, include: { findings: { select: { id: true, title: true } } } }),
    ]);
    const potentialLeakTotals = leakRecords.filter((item) => item.financialImpact).reduce<Record<string, string>>((totals, item) => {
      const currency = item.impactCurrency ?? "UNK";
      const value = new Prisma.Decimal(totals[currency] ?? "0").add(item.financialImpact!);
      totals[currency] = value.toFixed(2);
      return totals;
    }, {});
    return { findings, severityCounts, potentialLeakTotals, recentInvestigations, role: actor.role };
  });
}

export async function getIntelligenceFinding(id: string) {
  const findingId = z.string().uuid().parse(id);
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => ({
    finding: await tx.businessFinding.findFirst({
      where: { id: findingId, organizationId: actor.organizationId },
      include: {
        evidence: { orderBy: { createdAt: "asc" }, take: 100, include: { event: { select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, payload: true, createdAt: true } } } },
        activities: { orderBy: { createdAt: "desc" }, take: 50 },
        investigation: { select: { id: true, title: true, status: true } },
        acknowledgedBy: { select: { name: true, email: true } },
      },
    }),
    role: actor.role,
  }));
}
