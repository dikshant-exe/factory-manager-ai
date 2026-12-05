import "server-only";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { withOrganizationScope } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  isOrganizationRoleAllowed,
  type OrganizationRole,
} from "@/lib/auth/authorization-policy";

export async function requireAuthenticatedSession() {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.activeOrganizationId;

  if (!userId || !organizationId) redirect("/login");

  return {
    userId,
    organizationId,
    email: session.user.email ?? "",
    name: session.user.name ?? "Factory team",
  };
}

/** All organization-owned reads and writes belong inside this scoped callback. */
export async function withOrganizationAuthorization<T>(
  allowedRoles: readonly OrganizationRole[],
  work: (
    transaction: Prisma.TransactionClient,
    actor: Awaited<ReturnType<typeof requireAuthenticatedSession>> & {
      role: OrganizationRole;
    },
  ) => Promise<T>,
  isolationLevel?: Prisma.TransactionIsolationLevel,
): Promise<T> {
  const actor = await requireAuthenticatedSession();

  return withOrganizationScope(actor.organizationId, actor.userId, async (transaction) => {
    const membership = await transaction.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: actor.organizationId,
          userId: actor.userId,
        },
      },
      select: { role: true },
    });

    if (!membership || !isOrganizationRoleAllowed(membership.role, allowedRoles)) {
      throw new Error("You do not have permission to access this organization.");
    }

    return work(transaction, { ...actor, role: membership.role });
  }, isolationLevel);
}
