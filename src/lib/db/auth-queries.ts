import type { Prisma } from "@/generated/prisma/client";

export async function findPasswordCredentialInTransaction(
  transaction: Prisma.TransactionClient,
  email: string,
) {
  await transaction.$queryRaw<Array<{ authentication_email: string }>>`
    SELECT set_config('app.authentication_email', ${email}, true) AS authentication_email
  `;

  return transaction.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true, passwordHash: true },
  });
}

export async function findPrimaryOrganizationInTransaction(
  transaction: Prisma.TransactionClient,
  userId: string,
) {
  await transaction.$queryRaw<Array<{ user_id: string }>>`
    SELECT set_config('app.current_user_id', ${userId}, true) AS user_id
  `;

  const membership = await transaction.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { organizationId: true },
  });

  return membership?.organizationId ?? null;
}

export async function createOwnerInTransaction(
  transaction: Prisma.TransactionClient,
  ids: { userId: string; organizationId: string },
  input: {
    email: string;
    name: string;
    passwordHash: string;
    organizationName: string;
    organizationSlug: string;
  },
) {
  const { userId, organizationId } = ids;

  await transaction.$queryRaw<Array<{ organization_id: string; user_id: string }>>`
    SELECT set_config('app.current_organization_id', ${organizationId}, true) AS organization_id,
           set_config('app.current_user_id', ${userId}, true) AS user_id
  `;

  const user = await transaction.user.create({
    data: {
      id: userId,
      email: input.email,
      name: input.name,
      passwordHash: input.passwordHash,
    },
    select: { id: true, email: true, name: true },
  });

  const organization = await transaction.organization.create({
    data: {
      id: organizationId,
      name: input.organizationName,
      slug: input.organizationSlug,
    },
    select: { id: true, name: true },
  });

  await transaction.membership.create({
    data: {
      userId,
      organizationId,
      role: "OWNER",
    },
    select: { id: true },
  });

  return { user, organization };
}
