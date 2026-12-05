export type BatchReplayState = "NEW" | "DUPLICATE" | "CONFLICT";

/** Same request token can replay a complete batch, but cannot be reused for another selection. */
export function classifyBatchReplay(existingScenarioIds: readonly string[], requestedScenarioIds: readonly string[]): BatchReplayState {
  if (existingScenarioIds.length === 0) return "NEW";
  const existing = new Set(existingScenarioIds);
  return existing.size === requestedScenarioIds.length && requestedScenarioIds.every((id) => existing.has(id)) ? "DUPLICATE" : "CONFLICT";
}
