import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import {
  createOwnerInTransaction,
  findPasswordCredentialInTransaction,
  findPrimaryOrganizationInTransaction,
} from "@/lib/db/auth-queries";

function mockTransaction() {
  const calls: Array<{ operation: string; args?: unknown; sql?: string; values?: unknown[] }> = [];
  const transaction = {
    async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
      calls.push({ operation: "query", sql: strings.join("?"), values });
      return [];
    },
    user: {
      async findUnique(args: unknown) {
        calls.push({ operation: "user.findUnique", args });
        return { id: "user-id", email: "owner@example.com", name: "Owner", passwordHash: "hash" };
      },
      async create(args: unknown) {
        calls.push({ operation: "user.create", args });
        return { id: "user-id", email: "owner@example.com", name: "Owner" };
      },
    },
    organization: {
      async create(args: unknown) {
        calls.push({ operation: "organization.create", args });
        return { id: "organization-id", name: "North Works" };
      },
    },
    membership: {
      async findFirst(args: unknown) {
        calls.push({ operation: "membership.findFirst", args });
        return { organizationId: "organization-id" };
      },
      async create(args: unknown) {
        calls.push({ operation: "membership.create", args });
        return { id: "membership-id" };
      },
    },
  };

  return { transaction: transaction as unknown as Prisma.TransactionClient, calls };
}

test("credential lookup scopes RLS to one bound email and selects only required fields", async () => {
  const { transaction, calls } = mockTransaction();
  const email = "owner@example.com";

  await findPasswordCredentialInTransaction(transaction, email);

  assert.equal(calls[0]?.operation, "query");
  assert.match(calls[0]?.sql ?? "", /set_config\('app\.authentication_email', \?, true\)/);
  assert.deepEqual(calls[0]?.values, [email]);
  assert.deepEqual(calls[1], {
    operation: "user.findUnique",
    args: {
      where: { email },
      select: { id: true, email: true, name: true, passwordHash: true },
    },
  });
});

test("owner bootstrap sets transaction-local server scopes before creating owner records", async () => {
  const { transaction, calls } = mockTransaction();
  const ids = { userId: "server-user-id", organizationId: "server-org-id" };

  const result = await createOwnerInTransaction(transaction, ids, {
    email: "owner@example.com",
    name: "Owner",
    passwordHash: "argon2-hash",
    organizationName: "North Works",
    organizationSlug: "north-works-random",
  });

  assert.deepEqual(calls[0]?.values, [ids.organizationId, ids.userId]);
  assert.deepEqual(calls.map(({ operation }) => operation), [
    "query",
    "user.create",
    "organization.create",
    "membership.create",
  ]);
  assert.deepEqual(calls[1]?.args, {
    data: {
      id: ids.userId,
      email: "owner@example.com",
      name: "Owner",
      passwordHash: "argon2-hash",
    },
    select: { id: true, email: true, name: true },
  });
  assert.deepEqual(calls[3]?.args, {
    data: { userId: ids.userId, organizationId: ids.organizationId, role: "OWNER" },
    select: { id: true },
  });
  assert.deepEqual(result, {
    user: { id: "user-id", email: "owner@example.com", name: "Owner" },
    organization: { id: "organization-id", name: "North Works" },
  });
  assert.equal(JSON.stringify(result).includes("argon2-hash"), false);
});

test("primary organization lookup sets the authenticated user scope before membership read", async () => {
  const { transaction, calls } = mockTransaction();

  const organizationId = await findPrimaryOrganizationInTransaction(transaction, "user-id");

  assert.equal(organizationId, "organization-id");
  assert.deepEqual(calls[0]?.values, ["user-id"]);
  assert.deepEqual(calls[1]?.args, {
    where: { userId: "user-id" },
    orderBy: { createdAt: "asc" },
    select: { organizationId: true },
  });
});
