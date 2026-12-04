import { withOrganizationAuthorization } from "@/lib/auth/access";
import { DashboardShell } from "@/features/dashboard/components/dashboard-shell";

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const actor = await withOrganizationAuthorization(
    ["OWNER", "ADMIN", "MEMBER"],
    async (transaction, currentActor) => {
      const organization = await transaction.organization.findUnique({
        where: { id: currentActor.organizationId },
        select: { name: true },
      });

      return { ...currentActor, organizationName: organization?.name ?? "Factory workspace" };
    },
  );

  return (
    <DashboardShell actor={actor}>{children}</DashboardShell>
  );
}
