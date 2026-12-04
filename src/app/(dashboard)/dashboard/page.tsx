import { withOrganizationAuthorization } from "@/lib/auth/access";

export default async function DashboardPage() {
  const workspace = await withOrganizationAuthorization(
    ["OWNER", "ADMIN", "MEMBER"],
    async (transaction, actor) => {
      const organization = await transaction.organization.findUnique({
        where: { id: actor.organizationId },
        select: { name: true },
      });

      return { organization, role: actor.role };
    },
  );

  return (
    <main className="mx-auto max-w-7xl px-6 py-12 lg:px-10">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-300">Workspace</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">{workspace.organization?.name ?? "Your factory"}</h1>
      <p className="mt-3 text-sm text-slate-400">Signed in as a {workspace.role.toLowerCase()}. Your workspace is ready for the next step.</p>
      <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#0d1929] p-6">
        <p className="text-sm font-medium text-slate-200">Your data remains organization-scoped.</p>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">Database operations are authorized on the server and run inside the PostgreSQL row-level security scope for this workspace.</p>
      </div>
    </main>
  );
}
