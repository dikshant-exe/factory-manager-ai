export type OrganizationRole = "OWNER" | "ADMIN" | "MEMBER";

export function isOrganizationRoleAllowed(
  role: string,
  allowedRoles: readonly OrganizationRole[],
): role is OrganizationRole {
  return (
    (role === "OWNER" || role === "ADMIN" || role === "MEMBER") &&
    allowedRoles.includes(role)
  );
}
