export type ExecutionReplayDecision = "NEW" | "RETURN_COMPLETED_RESULT" | "BLOCK_INCOMPLETE_REPLAY";

export function classifyExecutionReplay(status: string | null) : ExecutionReplayDecision {
  if (status === null) return "NEW";
  return status === "COMPLETED" ? "RETURN_COMPLETED_RESULT" : "BLOCK_INCOMPLETE_REPLAY";
}
