import type { DecisionStatus } from "@/features/decisions/schemas";

const transitions: Record<DecisionStatus, readonly DecisionStatus[]> = {
  DETECTED: ["PROPOSED", "CANCELLED", "EXPIRED"],
  PROPOSED: ["UNDER_REVIEW", "CANCELLED", "EXPIRED"],
  UNDER_REVIEW: ["APPROVED", "REJECTED", "CANCELLED", "EXPIRED"],
  APPROVED: ["EXECUTING", "CANCELLED", "EXPIRED"],
  REJECTED: [],
  EXECUTING: ["COMPLETED", "FAILED", "CANCELLED"],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
  EXPIRED: [],
};

export function canTransitionDecision(from: DecisionStatus, to: DecisionStatus) {
  return transitions[from].includes(to);
}

export function requireDecisionTransition(from: DecisionStatus, to: DecisionStatus) {
  if (!canTransitionDecision(from, to)) throw new Error(`Decision cannot transition from ${from} to ${to}.`);
}
