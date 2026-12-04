import assert from "node:assert/strict";
import test from "node:test";
import { isOrganizationRoleAllowed } from "@/lib/auth/authorization-policy";

test("authorization accepts only persisted roles explicitly allowed", () => {
  assert.equal(isOrganizationRoleAllowed("OWNER", ["OWNER"]), true);
  assert.equal(isOrganizationRoleAllowed("ADMIN", ["OWNER"]), false);
  assert.equal(isOrganizationRoleAllowed("MEMBER", ["MEMBER"]), true);
  assert.equal(isOrganizationRoleAllowed("SUPERUSER", ["OWNER", "ADMIN", "MEMBER"]), false);
});
