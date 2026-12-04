import "server-only";

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { clearRateLimit, consumeRateLimit } from "@/lib/auth/rate-limit-core";

type AuthFlow = "login" | "registration";

const emailPolicies: Record<AuthFlow, { maximum: number; windowMs: number }> = {
  login: { maximum: 20, windowMs: 15 * 60 * 1000 },
  registration: { maximum: 3, windowMs: 60 * 60 * 1000 },
};

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function emailKey(flow: AuthFlow, email: string) {
  return `auth:${flow}:email:${digest(email.trim().toLowerCase())}`;
}

export function consumeAuthAttempt(
  flow: AuthFlow,
  email: string,
  requestHeaders?: Headers,
) {
  const emailPolicy = emailPolicies[flow];
  const emailDecision = consumeRateLimit(
    emailKey(flow, email),
    emailPolicy.maximum,
    emailPolicy.windowMs,
  );
  if (!emailDecision.allowed) return emailDecision;

  const ipHeader = process.env.AUTH_CLIENT_IP_HEADER?.trim().toLowerCase();
  const clientIp = ipHeader ? requestHeaders?.get(ipHeader)?.trim() : undefined;
  if (clientIp && isIP(clientIp)) {
    const ipPolicy = flow === "login"
      ? { maximum: 60, windowMs: 15 * 60 * 1000 }
      : { maximum: 5, windowMs: 60 * 60 * 1000 };
    return consumeRateLimit(
      `auth:${flow}:ip:${digest(clientIp)}`,
      ipPolicy.maximum,
      ipPolicy.windowMs,
    );
  }

  return emailDecision;
}

export function clearLoginAttempts(email: string) {
  clearRateLimit(emailKey("login", email));
}
