import "server-only";

import { withOrganizationAuthorization } from "@/lib/auth/access";
import type { ForecastHorizon } from "@/features/forecasting/schemas";

export async function getForecastingCenter(horizonDays: ForecastHorizon, requestedRunId?: string) {
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
    const [runs, selected] = await Promise.all([
      tx.forecastRun.findMany({
        where: { organizationId: actor.organizationId, horizonDays },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, createdAt: true, windowDays: true, windowStart: true, windowEnd: true, horizonDays: true, methodVersion: true, dataQuality: true, _count: { select: { snapshots: true } } },
      }),
      tx.forecastRun.findFirst({
        where: { organizationId: actor.organizationId, horizonDays, ...(requestedRunId ? { id: requestedRunId } : {}) },
        orderBy: { createdAt: "desc" },
        include: {
          snapshots: {
            orderBy: [{ kind: "asc" }, { label: "asc" }],
            include: {
              evidence: {
                take: 100,
                include: { event: { select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, createdAt: true } } },
              },
            },
          },
          generatedBy: { select: { name: true } },
        },
      }),
    ]);
    return { runs, selected, role: actor.role };
  });
}
