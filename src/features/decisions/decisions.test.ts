import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { recommendationFromFinding, recommendationFromShortage, recommendationFromSimulation, selectUniqueRecommendations } from "@/features/decisions/generation";
import { requireDecisionTransition, canTransitionDecision } from "@/features/decisions/lifecycle";
import { decisionActionFingerprint } from "@/features/decisions/fingerprint";
import { classifyExecutionReplay } from "@/features/decisions/execution-replay";
import { decisionActionParametersSchema, rejectDecisionSchema } from "@/features/decisions/schemas";
import { isAuthorizedDecisionApprover } from "@/features/decisions/approval-authority";

const id = "00000000-0000-4000-8000-000000000001";

test("finding recommendations preserve evidence and never upgrade quantified impact to confirmed savings", () => {
  const result = recommendationFromFinding({ id, title: "Repeated stock reductions", explanation: "Several manual reductions were observed.", severity: "HIGH", method: "inventory.manual_reduction", financialImpact: "12.3400", impactCurrency: "USD", impactKind: "CONFIRMED", confidence: "0.7500", evidence: [{ eventId: id }] });
  assert.ok(result);
  assert.equal(result.category, "INVENTORY");
  assert.equal(result.actionType, "INVENTORY_INVESTIGATION");
  assert.equal(result.impactKind, "ESTIMATED");
  assert.equal(result.estimatedImpact, "12.3400");
  assert.deepEqual(result.evidence.map((item) => item.type), ["FINDING", "BUSINESS_EVENT"]);
  assert.match(result.explanation, /does not establish cause or guarantee an outcome/);
});

test("generic operational findings do not become misleading inventory investigation tasks", () => {
  const result = recommendationFromFinding({ id, title: "Unclassified activity", explanation: "A general anomaly was observed.", severity: "MEDIUM", method: "operations.unclassified", financialImpact: null, impactCurrency: null, impactKind: "UNQUANTIFIED", confidence: null, evidence: [] });
  assert.equal(result, null);
});

test("forecast recommendations require an explicit shortage warning and keep impact unquantified", () => {
  const source = { id, label: "Gear · G-1", confidence: "0.6800", sampleSize: 18, method: "OLS_WEEKLY_TREND_V1", evidence: [{ eventId: id }] };
  assert.equal(recommendationFromShortage({ ...source, warning: null }), null);
  const recommendation = recommendationFromShortage({ ...source, warning: "Shortage risk: upper demand exceeds stock." });
  assert.ok(recommendation);
  assert.equal(recommendation.impactKind, "UNQUANTIFIED");
  assert.equal(recommendation.actionType, "INVENTORY_REORDER_REVIEW");
  assert.equal(recommendation.evidence[0]?.type, "FORECAST");
});

test("simulation recommendation describes only hypothetical context and uses a scenario review task", () => {
  const simulation = { id, scenarioName: "Higher steel prices", createdAt: new Date("2026-01-01T00:00:00Z"), snapshots: [{ type: "FINANCIAL", result: { available: true, differences: { recordedBalanceBeforeOtherCosts: { amount: "-250.0000" } } } }] };
  const recommendation = recommendationFromSimulation(simulation);
  assert.ok(recommendation);
  assert.equal(recommendation.actionType, "SCENARIO_REVIEW");
  assert.equal(recommendation.estimatedImpact, null);
  assert.equal(recommendation.impactKind, "UNQUANTIFIED");
  assert.match(recommendation.explanation, /hypothetical/);
  assert.match(recommendation.explanation, /not a verified saving/);
  assert.equal(recommendationFromSimulation({ ...simulation, snapshots: [{ type: "FINANCIAL", result: { available: false } }] }), null);
});

test("recommendations deduplicate stable identities", () => {
  const candidate = recommendationFromFinding({ id, title: "x", explanation: "y", severity: "LOW", method: "expense.category_increase", financialImpact: null, impactCurrency: null, impactKind: "UNQUANTIFIED", confidence: null, evidence: [{ eventId: id }] });
  assert.ok(candidate);
  assert.equal(selectUniqueRecommendations([candidate, candidate]).length, 1);
});

test("decision lifecycle permits only enumerated transitions and terminal states stay closed", () => {
  assert.equal(canTransitionDecision("PROPOSED", "UNDER_REVIEW"), true);
  assert.equal(canTransitionDecision("UNDER_REVIEW", "APPROVED"), true);
  assert.equal(canTransitionDecision("APPROVED", "EXECUTING"), true);
  assert.equal(canTransitionDecision("APPROVED", "COMPLETED"), false);
  assert.equal(canTransitionDecision("REJECTED", "APPROVED"), false);
  assert.equal(canTransitionDecision("EXPIRED", "UNDER_REVIEW"), false);
  assert.throws(() => requireDecisionTransition("COMPLETED", "EXECUTING"), /cannot transition/);
});

test("approval authority is rechecked against the approver's current organization role", () => {
  assert.equal(isAuthorizedDecisionApprover("OWNER"), true);
  assert.equal(isAuthorizedDecisionApprover("ADMIN"), true);
  assert.equal(isAuthorizedDecisionApprover("MEMBER"), false);
  assert.equal(isAuthorizedDecisionApprover(null), false);
});

test("action fingerprints bind action type and canonicalize JSON object key ordering", () => {
  const parameters = { taskTitle: "Review", taskDescription: "Check", sourceType: "FINDING", sourceId: id };
  const reordered = { sourceId: id, sourceType: "FINDING", taskDescription: "Check", taskTitle: "Review" };
  const digest = decisionActionFingerprint("INVENTORY_INVESTIGATION", parameters);
  assert.equal(digest, decisionActionFingerprint("INVENTORY_INVESTIGATION", reordered));
  assert.notEqual(digest, decisionActionFingerprint("SUPPLIER_REVIEW", parameters));
  assert.notEqual(digest, decisionActionFingerprint("INVENTORY_INVESTIGATION", { ...parameters, taskTitle: "Tampered" }));
});

test("execution replay returns completed work and blocks incomplete replays", () => {
  assert.equal(classifyExecutionReplay(null), "NEW");
  assert.equal(classifyExecutionReplay("COMPLETED"), "RETURN_COMPLETED_RESULT");
  for (const status of ["QUEUED", "EXECUTING", "FAILED", "CANCELLED"]) assert.equal(classifyExecutionReplay(status), "BLOCK_INCOMPLETE_REPLAY");
});

test("rejection reason and execution parameters are validated", () => {
  assert.equal(rejectDecisionSchema.safeParse({ decisionId: id, version: 1, reason: "no" }).success, false);
  assert.equal(rejectDecisionSchema.safeParse({ decisionId: id, version: 1, reason: "Not enough current evidence" }).success, true);
  assert.equal(decisionActionParametersSchema.safeParse({ taskTitle: "Review", taskDescription: "Check", sourceType: "SIMULATION", sourceId: id, organizationId: id }).success, true);
  const parsed = decisionActionParametersSchema.parse({ taskTitle: "Review", taskDescription: "Check", sourceType: "SIMULATION", sourceId: id, organizationId: id });
  assert.equal("organizationId" in parsed, false);
});

test("decision migration forces tenant RLS, binds approval/task/evidence to the same decision, and preserves activity history", () => {
  const migration = readFileSync("prisma/migrations/20261207100000_decision_execution_engine/migration.sql", "utf8");
  assert.match(migration, /ALTER TABLE "Decision" FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /FOREACH t IN ARRAY ARRAY\['DecisionEvidence','DecisionActivity','DecisionApproval','Execution','ExecutionActivity','ExecutionEvidence','OperationalTask'\]/);
  assert.match(migration, /FOREIGN KEY \("approvalId","decisionId","organizationId"\) REFERENCES "DecisionApproval"\("id","decisionId","organizationId"\)/);
  assert.match(migration, /OperationalTask_executionId_organizationId_fkey.*Execution"\("id","decisionId","organizationId"\)/);
  assert.match(migration, /ExecutionEvidence_decisionEvidenceId_decisionId_organizationId_fkey/);
  assert.match(migration, /DecisionActivity_immutable/);
  assert.match(migration, /DecisionApproval_immutable/);
  assert.match(migration, /protect_execution_identity/);
});
