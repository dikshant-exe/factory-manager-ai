import Link from "next/link";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { logoutAction } from "@/features/auth/actions";

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const actor = await withOrganizationAuthorization(
    ["OWNER", "ADMIN", "MEMBER"],
    async (_transaction, currentActor) => currentActor,
  );

  return (
    <div className="min-h-screen bg-[#08111e]">
      <header className="border-b border-white/[0.07] bg-[#0b1523]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-10">
          <Link href="/dashboard" className="flex items-center gap-3 text-sm font-semibold text-white">
            <span className="grid h-9 w-9 place-items-center rounded-lg border border-blue-300/25 bg-blue-300/[0.08] text-blue-200" aria-hidden="true">F</span>
            Factory Manager <span className="-ml-2 text-blue-300">AI</span>
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden text-xs text-slate-400 sm:block">{actor.name}</span>
            <form action={logoutAction}>
              <button type="submit" className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-blue-300/30 hover:text-white">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
