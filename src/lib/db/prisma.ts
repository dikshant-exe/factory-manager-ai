import "server-only";

import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import {
  createOwnerInTransaction,
  findPasswordCredentialInTransaction,
  findPrimaryOrganizationInTransaction,
} from "@/lib/db/auth-queries";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

function getPrismaClient(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL must be configured before accessing the database.");
  }

  const adapter = new PrismaPg({ connectionString });
  const client = new PrismaClient({ adapter });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = client;
  }

  return client;
}

export async function findPasswordCredentialByEmail(email: string) {
  return getPrismaClient().$transaction((transaction) =>
    findPasswordCredentialInTransaction(transaction, email),
  );
}

export async function findPrimaryOrganizationId(userId: string) {
  return getPrismaClient().$transaction((transaction) =>
    findPrimaryOrganizationInTransaction(transaction, userId),
  );
}

/**
 * First-workspace bootstrap: creates the account, organization, and owner
 * membership atomically under the same transaction-local RLS settings.
 */
export async function createOwnerAccount(input: {
  email: string;
  name: string;
  passwordHash: string;
  organizationName: string;
  organizationSlug: string;
}) {
  const userId = randomUUID();
  const organizationId = randomUUID();

  return getPrismaClient().$transaction((transaction) =>
    createOwnerInTransaction(transaction, { userId, organizationId }, input),
  );
}

/**
 * Run tenant data access only after confirming the signed-in user belongs to
 * the requested organization. PostgreSQL RLS uses the transaction-local scope
 * to reject queries that omit or mismatch organization ownership.
 */
export async function withOrganizationScope<T>(
  organizationId: string,
  userId: string,
  work: (transaction: Prisma.TransactionClient) => Promise<T>,
  isolationLevel?: Prisma.TransactionIsolationLevel,
): Promise<T> {
  return getPrismaClient().$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ organization_scope: string; user_scope: string }>>`
      SELECT set_config('app.current_organization_id', ${organizationId}, true) AS organization_scope,
             set_config('app.current_user_id', ${userId}, true) AS user_scope
    `;

    const membership = await transaction.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { id: true },
    });

    if (!membership) {
      throw new Error("Organization access denied.");
    }

    return work(transaction);
  }, isolationLevel ? { isolationLevel } : undefined);
}
