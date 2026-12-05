import { createHash } from "node:crypto";
import type { DecisionActionType } from "@/features/decisions/schemas";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, canonical(item)]));
  return value;
}

export function decisionActionFingerprint(actionType: DecisionActionType, parameters: unknown) {
  return createHash("sha256").update(JSON.stringify(canonical({ actionType, parameters }))).digest("hex");
}
