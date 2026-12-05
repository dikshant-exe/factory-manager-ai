import "server-only";

import { withOrganizationAuthorization } from "@/lib/auth/access";

export async function getSimulationCenter(batchKey?: string) {
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
    const [scenarios, history, latest, suppliers] = await Promise.all([
      tx.simulationScenario.findMany({
        where: { organizationId: actor.organizationId, isArchived: false },
        orderBy: { updatedAt: "desc" }, take: 50,
        select: { id: true, name: true, description: true, type: true, configuration: true, version: true, updatedAt: true, _count: { select: { runs: true } } },
      }),
      tx.simulationRun.findMany({
        where: { organizationId: actor.organizationId },
        orderBy: { createdAt: "desc" }, take: 30,
        select: { id: true, requestKey: true, scenarioName: true, scenarioVersion: true, baselineStart: true, baselineEnd: true, baselineDays: true, methodVersion: true, createdAt: true, _count: { select: { snapshots: true } } },
      }),
      batchKey ? Promise.resolve(null) : tx.simulationRun.findFirst({ where: { organizationId: actor.organizationId }, orderBy: { createdAt: "desc" }, select: { requestKey: true } }),
      tx.supplier.findMany({ where: { organizationId: actor.organizationId, isActive: true }, orderBy: { name: "asc" }, take: 200, select: { id: true, name: true } }),
    ]);
    const selectedKey = batchKey ?? latest?.requestKey;
    const selectedRuns = selectedKey ? await tx.simulationRun.findMany({
      where: { organizationId: actor.organizationId, requestKey: selectedKey },
      orderBy: { createdAt: "asc" },
      include: {
        snapshots: {
          orderBy: [{ type: "asc" }, { dimensionKey: "asc" }],
          include: { evidence: { take: 100, include: { event: { select: { id: true, eventType: true, createdAt: true } } } } },
        },
      },
    }) : [];
    return { scenarios, history, selectedRuns, selectedKey, suppliers, role: actor.role };
  });
}
