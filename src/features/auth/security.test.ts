import assert from "node:assert/strict";
import test from "node:test";
import { loginSchema, registrationSchema } from "@/features/auth/schemas";

test("login normalizes email and strips browser-supplied identity fields", () => {
  const result = loginSchema.parse({
    email: "  USER@Example.com ",
    password: "not-trimmed ",
    userId: "attacker-user-id",
    organizationId: "attacker-organization-id",
    role: "OWNER",
  });

  assert.deepEqual(result, {
    email: "user@example.com",
    password: "not-trimmed ",
  });
});

test("registration strips browser-supplied IDs and role", () => {
  const result = registrationSchema.parse({
    name: "Factory Owner",
    email: " OWNER@EXAMPLE.COM ",
    password: "a-long-secure-password",
    organizationName: "North Works",
    userId: "attacker-user-id",
    organizationId: "attacker-organization-id",
    role: "ADMIN",
  });

  assert.deepEqual(result, {
    name: "Factory Owner",
    email: "owner@example.com",
    password: "a-long-secure-password",
    organizationName: "North Works",
  });
});

test("registration rejects passwords below the minimum length", () => {
  const result = registrationSchema.safeParse({
    name: "Factory Owner",
    email: "owner@example.com",
    password: "short",
    organizationName: "North Works",
  });

  assert.equal(result.success, false);
});
