export function isAuthorizedDecisionApprover(role: string | null | undefined): boolean {
  return role === "OWNER" || role === "ADMIN";
}
