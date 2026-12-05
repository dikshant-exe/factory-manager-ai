import type { DecisionActionParameters, DecisionActionType } from "@/features/decisions/schemas";

export type DecisionEvidenceRef = { type: "FINDING" | "FORECAST" | "SIMULATION" | "BUSINESS_EVENT"; sourceId: string; note?: string };
export type DecisionRecommendation = {
  identityKey: string;
  category: "INVENTORY" | "SUPPLIER" | "EXPENSE" | "SALES" | "OPERATIONS" | "SCENARIO_REVIEW";
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  priority: number;
  title: string;
  explanation: string;
  benefits: string[];
  risks: string[];
  action: string;
  actionType: DecisionActionType;
  parameters: DecisionActionParameters;
  estimatedImpact: string | null;
  impactCurrency: string | null;
  impactKind: "ESTIMATED" | "UNQUANTIFIED";
  confidence: string | null;
  dataQuality: Record<string, string | number | boolean | null>;
  evidence: DecisionEvidenceRef[];
};

const priority: Record<DecisionRecommendation["severity"], number> = { CRITICAL: 100, HIGH: 80, MEDIUM: 55, LOW: 30 };

export function recommendationFromFinding(finding: {
  id: string; title: string; explanation: string; severity: DecisionRecommendation["severity"];
  method: string; financialImpact: string | null; impactCurrency: string | null; impactKind: string; confidence: string | null;
  evidence: { eventId: string }[];
}): DecisionRecommendation | null {
  const method = finding.method.toLowerCase();
  const category: DecisionRecommendation["category"] = method.includes("inventory") ? "INVENTORY" : method.includes("purchase") || method.includes("supplier") ? "SUPPLIER" : method.includes("expense") ? "EXPENSE" : method.includes("sales") ? "SALES" : "OPERATIONS";
  // There is no registered generic operations action. Keep unsupported findings
  // in the Intelligence Engine rather than mislabeling them as inventory work.
  if (category === "OPERATIONS") return null;
  const actionType: DecisionActionType = category === "INVENTORY" ? (method.includes("shortage") || method.includes("reorder") ? "INVENTORY_REORDER_REVIEW" : "INVENTORY_INVESTIGATION") : category === "SUPPLIER" ? "SUPPLIER_REVIEW" : category === "EXPENSE" ? "EXPENSE_REVIEW" : category === "SALES" ? "SALES_REVIEW" : "INVENTORY_INVESTIGATION";
  const taskTitle = `Review: ${finding.title}`.slice(0, 180);
  return {
    identityKey: `finding:${finding.id}`,
    category,
    severity: finding.severity,
    priority: priority[finding.severity],
    title: finding.title,
    explanation: `${finding.explanation}\n\nThis recommendation reflects an existing intelligence finding. It is a review prompt; it does not establish cause or guarantee an outcome.`,
    benefits: ["Give an authorized reviewer a focused, evidence-linked follow-up."],
    risks: ["The underlying pattern may have changed since the finding was detected."],
    action: `Create an internal ${category.toLowerCase()} review task for an authorized team member.`,
    actionType,
    parameters: { taskTitle, taskDescription: finding.explanation.slice(0, 2000), sourceType: "FINDING", sourceId: finding.id },
    estimatedImpact: finding.financialImpact,
    impactCurrency: finding.impactCurrency?.trim() ?? null,
    impactKind: finding.financialImpact ? "ESTIMATED" : "UNQUANTIFIED",
    confidence: finding.confidence,
    dataQuality: { source: "Intelligence finding", confidenceMeaning: "Rule-based data quality score; not a calibrated probability.", method: finding.method },
    evidence: [{ type: "FINDING", sourceId: finding.id }, ...finding.evidence.map((item) => ({ type: "BUSINESS_EVENT" as const, sourceId: item.eventId }))],
  };
}

export function recommendationFromShortage(snapshot: {
  id: string; label: string; warning: string | null; confidence: string; sampleSize: number; method: string;
  evidence: { eventId: string }[];
}): DecisionRecommendation | null {
  if (!snapshot.warning?.startsWith("Shortage risk:")) return null;
  const title = `Review predicted inventory shortage: ${snapshot.label}`.slice(0, 180);
  return {
    identityKey: `forecast:${snapshot.id}`,
    category: "INVENTORY",
    severity: "HIGH",
    priority: 80,
    title,
    explanation: `${snapshot.warning} This is a deterministic forecast signal, not a confirmed shortage or automatic reorder instruction. Verify current stock and demand before acting.`,
    benefits: ["Review replenishment options before the forecast horizon."],
    risks: ["Demand estimates are uncertain and source history may be incomplete."],
    action: "Create an internal inventory investigation task; no stock or purchase records are changed.",
    actionType: "INVENTORY_REORDER_REVIEW",
    parameters: { taskTitle: title, taskDescription: snapshot.warning, sourceType: "FORECAST", sourceId: snapshot.id },
    estimatedImpact: null,
    impactCurrency: null,
    impactKind: "UNQUANTIFIED",
    confidence: snapshot.confidence,
    dataQuality: { source: "Forecast snapshot", method: snapshot.method, sampleSize: snapshot.sampleSize, confidenceMeaning: "Forecast quality score; not a calibrated probability." },
    evidence: [{ type: "FORECAST", sourceId: snapshot.id }, ...snapshot.evidence.map((item) => ({ type: "BUSINESS_EVENT" as const, sourceId: item.eventId }))],
  };
}

export function recommendationFromSimulation(run: {
  id: string; scenarioName: string; createdAt: Date; snapshots: { type: string; result: unknown }[];
}): DecisionRecommendation | null {
  const financial = run.snapshots.filter((snapshot) => snapshot.type === "FINANCIAL").map((snapshot) => snapshot.result as { available?: boolean; currency?: string; differences?: { recordedBalanceBeforeOtherCosts?: { amount?: string } } });
  if (!financial.some((item) => item.available && item.differences?.recordedBalanceBeforeOtherCosts?.amount && item.differences.recordedBalanceBeforeOtherCosts.amount !== "0.0000")) return null;
  const title = `Review modeled trade-offs: ${run.scenarioName}`.slice(0, 180);
  return {
    identityKey: `simulation:${run.id}`,
    category: "SCENARIO_REVIEW",
    severity: "LOW",
    priority: 25,
    title,
    explanation: `Saved simulation “${run.scenarioName}” models a change to recorded balance. The result is hypothetical, excludes some costs, and is not a verified saving, profit estimate, or prediction. Review assumptions and source coverage before using it in a decision.`,
    benefits: ["Make the saved scenario assumptions and modeled trade-offs available for human review."],
    risks: ["Simulation results depend on user-entered assumptions and incomplete recorded costs."],
    action: "Create an internal scenario review task. No financial or operational record is changed.",
    actionType: "SCENARIO_REVIEW",
    parameters: { taskTitle: title, taskDescription: "Review the saved what-if assumptions and their limitations before making an operational decision.", sourceType: "SIMULATION", sourceId: run.id },
    estimatedImpact: null,
    impactCurrency: null,
    impactKind: "UNQUANTIFIED",
    confidence: null,
    dataQuality: { source: "Saved hypothetical simulation", asOf: run.createdAt.toISOString(), confidenceMeaning: "Not scored; scenario assumptions are not probabilities." },
    evidence: [{ type: "SIMULATION", sourceId: run.id, note: "Hypothetical context only; not actual business outcome." }],
  };
}

export function selectUniqueRecommendations(recommendations: readonly DecisionRecommendation[]) {
  return [...new Map(recommendations.map((item) => [item.identityKey, item])).values()];
}
