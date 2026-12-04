import assert from "node:assert/strict";
import test from "node:test";
import { clearRateLimit, consumeRateLimit } from "@/lib/auth/rate-limit-core";

test("rate limit allows the configured attempts then blocks until expiry", () => {
  const key = `login-test-${crypto.randomUUID()}`;

  assert.equal(consumeRateLimit(key, 2, 1_000, 10_000).allowed, true);
  assert.equal(consumeRateLimit(key, 2, 1_000, 10_001).allowed, true);
  const blocked = consumeRateLimit(key, 2, 1_000, 10_002);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterMs, 998);
  assert.equal(consumeRateLimit(key, 2, 1_000, 11_000).allowed, true);

  clearRateLimit(key);
});

test("rate-limit buckets are isolated by key and can be cleared after login", () => {
  const firstKey = `email-test-${crypto.randomUUID()}`;
  const secondKey = `${firstKey}-other`;

  consumeRateLimit(firstKey, 1, 5_000, 20_000);
  assert.equal(consumeRateLimit(firstKey, 1, 5_000, 20_001).allowed, false);
  assert.equal(consumeRateLimit(secondKey, 1, 5_000, 20_001).allowed, true);

  clearRateLimit(firstKey);
  assert.equal(consumeRateLimit(firstKey, 1, 5_000, 20_002).allowed, true);
  clearRateLimit(secondKey);
  clearRateLimit(firstKey);
});
