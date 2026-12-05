export const MAX_PROCESSING_ATTEMPTS = 8;

export function retryDelayMs(attempt: number) {
  const safeAttempt = Math.max(1, Math.min(attempt, MAX_PROCESSING_ATTEMPTS));
  return Math.min(30_000 * 2 ** (safeAttempt - 1), 6 * 60 * 60 * 1000);
}

export function failureStatus(attempt: number): "PENDING" | "FAILED" {
  return attempt >= MAX_PROCESSING_ATTEMPTS ? "FAILED" : "PENDING";
}

/** Testable orchestration: only claimed rows are handled and each failure is isolated. */
export async function processClaimedBatch<T>(
  claimed: readonly T[],
  processOne: (event: T) => Promise<void | boolean>,
  recordFailure: (event: T) => Promise<void>,
) {
  let processed = 0;
  let failed = 0;
  let skipped = 0;
  const seen = new Set<string>();
  for (const event of claimed) {
    const id = (event as { id?: unknown }).id;
    if (typeof id === "string") {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    try {
      if (await processOne(event) === false) skipped += 1;
      else processed += 1;
    } catch {
      failed += 1;
      try { await recordFailure(event); } catch { /* Expired processing leases are recovered by the next claim. */ }
    }
  }
  return { processed, failed, skipped };
}
