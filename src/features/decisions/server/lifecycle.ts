import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { decisionActionParametersSchema, type DecisionStatus } from "@/features/decisions/schemas";
import { requireDecisionTransition } from "@/features/decisions/lifecycle";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { decisionActionFingerprint } from "@/features/decisions/fingerprint";
import { classifyExecutionReplay } from "@/features/decisions/execution-replay";
import { isAuthorizedDecisionApprover } from "@/features/decisions/approval-authority";

const json = (value: unknown) => value as Prisma.InputJsonValue;
const approvalsExpireMs = 72 * 60 * 60 * 1000;
const actionSources: Record<string, readonly string[]> = {
  INVENTORY_REORDER_REVIEW: ["FINDING", "FORECAST"],
  INVENTORY_INVESTIGATION: ["FINDING"],
  SUPPLIER_REVIEW: ["FINDING", "SIMULATION"],
  EXPENSE_REVIEW: ["FINDING"],
  SALES_REVIEW: ["FINDING"],
  SCENARIO_REVIEW: ["SIMULATION"],
};

function validateRegisteredAction(actionType: string, parameters: { sourceType: string }) {
  const allowedSources = actionSources[actionType];
  if (!allowedSources || !allowedSources.includes(parameters.sourceType)) throw new Error("This action and its evidence type are not supported by the execution registry.");
}

async function lockDecision(tx: Prisma.TransactionClient, organizationId: string, decisionId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Decision" WHERE "id" = ${decisionId}::uuid AND "organizationId" = ${organizationId}::uuid FOR UPDATE`;
  return tx.decision.findFirst({ where: { id: decisionId, organizationId } });
}

function recordTransition(tx: Prisma.TransactionClient, actor: { userId: string; organizationId: string }, decision: { id: string; version: number; status: DecisionStatus }, to: DecisionStatus, reason: string | undefined, detail?: unknown) {
  requireDecisionTransition(decision.status, to);
  const version = decision.version + 1;
  return tx.decision.update({
    where: { id_organizationId: { id: decision.id, organizationId: actor.organizationId } },
    data: { status: to, version },
  }).then(async () => {
    await tx.decisionActivity.create({ data: {
      organizationId: actor.organizationId, decisionId: decision.id,
      activity: to, idempotencyKey: `${decision.id}:v${version}:${to}`, fromStatus: decision.status, toStatus: to,
      actorUserId: actor.userId, reason, detail: detail === undefined ? undefined : json(detail),
    } });
    return version;
  });
}

export async function moveDecisionToReview(decisionId: string, expectedVersion: number) {
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const decision = await lockDecision(tx, actor.organizationId, decisionId);
    if (!decision || decision.version !== expectedVersion) throw new Error("Decision changed or is unavailable. Refresh the page.");
    if (decision.expiresAt && decision.expiresAt <= new Date()) {
      await recordTransition(tx, actor, decision, "EXPIRED", "Review deadline passed.");
      return false;
    }
    await recordTransition(tx, actor, decision, "UNDER_REVIEW", "An authorized reviewer opened the evidence-backed proposal for review.");
    return true;
  });
}

export async function decideApproval(decisionId: string, expectedVersion: number, approved: boolean, reason?: string) {
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const decision = await lockDecision(tx, actor.organizationId, decisionId);
    if (!decision || decision.version !== expectedVersion) throw new Error("Decision changed or is unavailable. Refresh the page.");
    if (decision.status !== "UNDER_REVIEW") throw new Error("Only a decision under review can be approved or rejected.");
    if (decision.expiresAt && decision.expiresAt <= new Date()) {
      await recordTransition(tx, actor, decision, "EXPIRED", "Review deadline passed before approval.");
      return false;
    }
    const parameters = decisionActionParametersSchema.parse(decision.actionParameters);
    validateRegisteredAction(decision.actionType, parameters);
    if (decisionActionFingerprint(decision.actionType, parameters) !== decision.parametersHash) throw new Error("Decision action parameters changed; regenerate this recommendation before approval.");
    const members = await tx.membership.count({ where: { organizationId: actor.organizationId } });
    if (members > 1 && decision.createdByUserId === actor.userId) throw new Error("A different organization member must approve this decision.");
    const nextStatus = approved ? "APPROVED" : "REJECTED";
    const transitionReason = approved ? "Approved after human review; the stored action and parameters passed the fingerprint check." : reason;
    const version = await recordTransition(tx, actor, decision, nextStatus, transitionReason);
    await tx.decisionApproval.create({ data: {
      organizationId: actor.organizationId, decisionId, status: approved ? "APPROVED" : "REJECTED",
      decisionVersion: version, parametersHash: decision.parametersHash, approverUserId: actor.userId,
      reason: transitionReason, expiresAt: approved ? new Date(Math.min(Date.now() + approvalsExpireMs, decision.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER)) : null,
    } });
    return true;
  });
}

async function sourceStillValid(tx: Prisma.TransactionClient, organizationId: string, type: "FINDING" | "FORECAST" | "SIMULATION", id: string) {
  if (type === "FINDING") return !!(await tx.businessFinding.findFirst({ where: { id, organizationId, status: { in: ["OPEN", "INVESTIGATING"] } }, select: { id: true } }));
  if (type === "FORECAST") return !!(await tx.forecastSnapshot.findFirst({ where: { id, organizationId, kind: "INVENTORY_SHORTAGE", warning: { startsWith: "Shortage risk:" } }, select: { id: true } }));
  return !!(await tx.simulationRun.findFirst({ where: { id, organizationId, snapshots: { some: { type: "FINANCIAL" } } }, select: { id: true } }));
}

export async function executeApprovedDecision(decisionId: string, expectedVersion: number) {
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const decision = await lockDecision(tx, actor.organizationId, decisionId);
    if (!decision) throw new Error("Decision is unavailable in this organization.");
    const approval = await tx.decisionApproval.findFirst({ where: { organizationId: actor.organizationId, decisionId, status: "APPROVED" }, orderBy: { createdAt: "desc" } });
    if (approval) {
      const key = `${decisionId}:approval:${approval.id}`;
      const previous = await tx.execution.findFirst({ where: { organizationId: actor.organizationId, idempotencyKey: key }, include: { task: { select: { id: true, title: true, status: true } } } });
      const replay = classifyExecutionReplay(previous?.status ?? null);
      if (replay === "RETURN_COMPLETED_RESULT") return { executionId: previous!.id, task: previous!.task, duplicate: true };
      if (replay === "BLOCK_INCOMPLETE_REPLAY") throw new Error("A prior execution is incomplete and is not marked safe to retry.");
    }
    if (decision.version !== expectedVersion || decision.status !== "APPROVED") throw new Error("Decision is not approved at the current version. Refresh before execution.");
    if (!approval || approval.decisionVersion !== decision.version) throw new Error("A current approval is required before execution.");
    const now = new Date();
    if ((decision.expiresAt && decision.expiresAt <= now) || !approval.expiresAt || approval.expiresAt <= now) {
      await recordTransition(tx, actor, decision, "EXPIRED", "Decision or approval expired before execution.");
      return { executionId: "", task: null, duplicate: false, error: "Approval expired; no task was executed." };
    }
    const approverMembership = await tx.membership.findUnique({ where: { organizationId_userId: { organizationId: actor.organizationId, userId: approval.approverUserId } }, select: { role: true } });
    if (!approverMembership || !isAuthorizedDecisionApprover(approverMembership.role)) throw new Error("The approving member is no longer authorized to approve decisions in this organization.");
    const parameters = decisionActionParametersSchema.parse(decision.actionParameters);
    validateRegisteredAction(decision.actionType, parameters);
    const digest = decisionActionFingerprint(decision.actionType, parameters);
    if (digest !== decision.parametersHash || digest !== approval.parametersHash) throw new Error("Approved action parameters no longer match. Execution is blocked.");
    const key = `${decisionId}:approval:${approval.id}`;
    const execution = await tx.execution.create({ data: {
      organizationId: actor.organizationId, decisionId, approvalId: approval.id, status: "EXECUTING",
      idempotencyKey: key, actionType: decision.actionType, parametersHash: digest, requestedByUserId: actor.userId, startedAt: new Date(),
    } });
    await tx.executionActivity.create({ data: { organizationId: actor.organizationId, executionId: execution.id, activity: "QUEUED", idempotencyKey: `${key}:queued`, actorUserId: actor.userId } });
    await tx.executionActivity.create({ data: { organizationId: actor.organizationId, executionId: execution.id, activity: "STARTED", idempotencyKey: `${key}:started`, actorUserId: actor.userId } });
    const version = await recordTransition(tx, actor, decision, "EXECUTING", "An authorized Owner/Admin explicitly requested execution of the current approved action.", { executionId: execution.id });
    if (!(await sourceStillValid(tx, actor.organizationId, parameters.sourceType, parameters.sourceId))) {
      const error = "The source evidence is no longer current or available; no task was created.";
      await tx.execution.update({ where: { id_organizationId: { id: execution.id, organizationId: actor.organizationId } }, data: { status: "FAILED", error, retryable: false, completedAt: new Date() } });
      await tx.executionActivity.create({ data: { organizationId: actor.organizationId, executionId: execution.id, activity: "FAILED", idempotencyKey: `${key}:failed`, actorUserId: actor.userId, detail: json({ error, retryable: false }) } });
      const failedDecision = { ...decision, status: "EXECUTING" as const, version };
      await recordTransition(tx, actor, failedDecision, "FAILED", error, { executionId: execution.id });
      return { executionId: execution.id, task: null, duplicate: false, error };
    }
    const task = await tx.operationalTask.create({ data: {
      organizationId: actor.organizationId, decisionId, executionId: execution.id, type: decision.actionType,
      idempotencyKey: key, title: parameters.taskTitle, description: parameters.taskDescription,
      parameters: json({ sourceType: parameters.sourceType, sourceId: parameters.sourceId, actionParametersHash: digest }),
    }, select: { id: true, title: true, status: true } });
    const result = { taskId: task.id, title: task.title, taskStatus: task.status, sideEffects: "Internal task only; no stock, purchase, payment, or external communication occurred." };
    await tx.execution.update({ where: { id_organizationId: { id: execution.id, organizationId: actor.organizationId } }, data: { status: "COMPLETED", result: json(result), completedAt: new Date() } });
    await tx.executionActivity.create({ data: { organizationId: actor.organizationId, executionId: execution.id, activity: "COMPLETED", idempotencyKey: `${key}:completed`, actorUserId: actor.userId, detail: json(result) } });
    await tx.executionEvidence.createMany({ data: await tx.decisionEvidence.findMany({ where: { organizationId: actor.organizationId, decisionId }, select: { id: true } }).then((rows) => rows.map((row) => ({ organizationId: actor.organizationId, executionId: execution.id, decisionId, decisionEvidenceId: row.id }))), skipDuplicates: true });
    await recordTransition(tx, actor, { ...decision, status: "EXECUTING" as const, version }, "COMPLETED", "The approved internal task and execution result committed atomically; no external or financial operation occurred.", { executionId: execution.id, taskId: task.id });
    return { executionId: execution.id, task, duplicate: false };
  });
}

export async function cancelDecision(decisionId: string, expectedVersion: number, reason?: string) {
  return withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    const decision = await lockDecision(tx, actor.organizationId, decisionId);
    if (!decision || decision.version !== expectedVersion) throw new Error("Decision changed or is unavailable. Refresh the page.");
    await recordTransition(tx, actor, decision, "CANCELLED", reason ?? "Cancelled by an authorized organization administrator.");
  });
}
