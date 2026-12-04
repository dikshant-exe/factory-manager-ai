type RateBucket = { count: number; resetAt: number };

const MAX_TRACKED_KEYS = 5_000;
let operations = 0;
const buckets = new Map<string, RateBucket>();

export type RateLimitDecision = {
  allowed: boolean;
  retryAfterMs: number;
};

export function consumeRateLimit(
  key: string,
  maximum: number,
  windowMs: number,
  now = Date.now(),
): RateLimitDecision {
  operations += 1;

  if (operations % 128 === 0) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }

  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (!bucket && buckets.size >= MAX_TRACKED_KEYS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) buckets.delete(oldestKey);
    }
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }

  if (bucket.count >= maximum) {
    return { allowed: false, retryAfterMs: Math.max(0, bucket.resetAt - now) };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterMs: Math.max(0, bucket.resetAt - now) };
}

export function clearRateLimit(key: string) {
  buckets.delete(key);
}
