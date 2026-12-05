"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { logoutAction } from "@/features/auth/actions";
import { Icon, type IconName } from "@/features/dashboard/components/icon";

const navigation: { label: string; href: string; icon: IconName; group: string }[] = [
  { label: "Overview", href: "/dashboard", icon: "overview", group: "Workspace" },
  { label: "Factory Pulse", href: "/dashboard#factory-pulse", icon: "pulse", group: "Workspace" },
  { label: "AI Command Center", href: "/dashboard#ai-command-center", icon: "ai", group: "Workspace" },
  { label: "Perception Engine", href: "/perception", icon: "pulse", group: "Workspace" },
  { label: "Intelligence Centre", href: "/intelligence", icon: "analytics", group: "Workspace" },
  { label: "Forecasting Centre", href: "/forecasting", icon: "analytics", group: "Workspace" },
  { label: "Simulation Centre", href: "/simulations", icon: "analytics", group: "Workspace" },
  { label: "Decision Centre", href: "/decisions", icon: "ai", group: "Workspace" },
  { label: "Sales", href: "/sales", icon: "sales", group: "Manage" },
  { label: "Purchases", href: "/purchases", icon: "suppliers", group: "Manage" },
  { label: "Expenses", href: "/expenses", icon: "expenses", group: "Manage" },
  { label: "Inventory", href: "/inventory", icon: "inventory", group: "Manage" },
  { label: "Products", href: "/products", icon: "products", group: "Manage" },
  { label: "Suppliers", href: "/suppliers", icon: "suppliers", group: "Manage" },
  { label: "Customers", href: "/customers", icon: "customers", group: "Manage" },
  { label: "Analytics", href: "/dashboard#factory-pulse", icon: "analytics", group: "Insights" },
  { label: "Reports", href: "/dashboard#reports", icon: "reports", group: "Insights" },
  { label: "Settings", href: "/dashboard#settings", icon: "settings", group: "Insights" },
];
type Props = { children: React.ReactNode; actor: { name: string; email: string; role: string; organizationName: string } };

export function DashboardShell({ children, actor }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const results = useMemo(() => navigation.filter((item) => item.label.toLowerCase().includes(query.toLowerCase())).slice(0, 6), [query]);
  return <div className="min-h-screen bg-[#070f1b] text-slate-100">
    {mobileOpen && <button aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/[.065] bg-[#091321] transition-transform lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="flex h-[74px] items-center gap-3 border-b border-white/[.06] px-5"><span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-300/25 bg-blue-300/[.1] font-bold text-blue-200">F</span><span className="text-[13px] font-semibold text-white">Factory Manager <span className="text-blue-300">AI</span></span></div>
      <div className="mx-4 mt-5 rounded-xl border border-blue-300/[.12] bg-blue-300/[.05] px-3.5 py-3"><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-blue-200">Organization</p><p className="mt-1.5 truncate text-xs text-slate-200">{actor.organizationName}</p><p className="mt-1 text-[10px] text-slate-500">Live organization records</p></div>
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-5">{["Workspace", "Manage", "Insights"].map((group) => <div key={group} className="mb-5"><p className="mb-2 px-3 text-[9px] font-semibold uppercase tracking-[.18em] text-slate-600">{group}</p>{navigation.filter((item) => item.group === group).map((item) => <Link key={item.label} href={item.href} onClick={() => setMobileOpen(false)} className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] text-slate-400 transition hover:bg-white/[.045] hover:text-white"><Icon name={item.icon} className="h-4 w-4 text-slate-500 group-hover:text-blue-300" />{item.label}</Link>)}</div>)}</nav>
      <div className="border-t border-white/[.06] p-3"><div className="flex items-center gap-3 rounded-xl px-2 py-2"><span className="grid h-9 w-9 place-items-center rounded-full bg-slate-800 text-[11px] text-blue-100">{actor.name.slice(0, 2).toUpperCase()}</span><div className="min-w-0"><p className="truncate text-[11px] text-slate-200">{actor.name}</p><p className="text-[10px] text-slate-500">{actor.role.toLowerCase()}</p></div></div></div>
    </aside>
    <div className="min-h-screen lg:pl-64"><header className="sticky top-0 z-30 flex h-[74px] items-center gap-3 border-b border-white/[.065] bg-[#080f1b]/90 px-3 backdrop-blur-xl sm:px-6 lg:px-9">
      <button aria-label="Open navigation" onClick={() => setMobileOpen(true)} className="rounded-lg border border-white/[.08] p-2 text-slate-300 lg:hidden"><span className="block h-px w-4 bg-current" /><span className="mt-1 block h-px w-4 bg-current" /><span className="mt-1 block h-px w-4 bg-current" /></button>
      <div className="relative hidden max-w-[390px] flex-1 sm:block"><Icon name="search" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Escape" && setQuery("")} placeholder="Search modules…" aria-label="Search modules" className="h-10 w-full rounded-lg border border-white/[.075] bg-white/[.025] pl-9 pr-3 text-xs outline-none placeholder:text-slate-600 focus:border-blue-300/30" />{query && <div className="absolute left-0 right-0 top-12 z-50 rounded-xl border border-white/10 bg-[#101b2b] p-1.5 shadow-2xl">{results.length ? results.map((item) => <Link key={item.label} href={item.href} onClick={() => setQuery("")} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-slate-300 hover:bg-blue-300/[.08]"><Icon name={item.icon} className="h-4 w-4 text-blue-300" />{item.label}</Link>) : <p className="p-3 text-xs text-slate-500">No modules match “{query}”.</p>}</div>}</div>
      <button aria-label="Open search" onClick={() => setSearchOpen((open) => !open)} className="rounded-lg border border-white/[.08] p-2 text-slate-300 sm:hidden"><Icon name="search" className="h-4 w-4" /></button>
      <div className="ml-auto flex items-center gap-2 sm:gap-3"><div className="hidden items-center gap-2 rounded-lg border border-emerald-300/[.12] bg-emerald-300/[.035] px-2.5 py-2 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /><span className="text-[10px] text-emerald-100/80">Database active</span></div>
        <div className="relative"><button aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen((open) => !open); setProfileOpen(false); }} className="rounded-lg border border-white/[.075] p-2.5 text-slate-400 hover:bg-white/[.04]"><Icon name="bell" className="h-4 w-4" /></button>{notificationsOpen && <div className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-white/10 bg-[#101b2b] p-4 shadow-2xl"><p className="text-xs font-semibold text-white">Factory notifications</p><p className="mt-3 text-[11px] leading-5 text-slate-400">Low-stock items appear in Factory Pulse when a reorder threshold is set.</p><Link href="/inventory" onClick={() => setNotificationsOpen(false)} className="mt-3 inline-block text-[10px] text-blue-200">Open inventory →</Link></div>}</div>
        <button onClick={() => { setProfileOpen((open) => !open); setNotificationsOpen(false); }} className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-white/[.04]" aria-label="Open user profile"><span className="grid h-8 w-8 place-items-center rounded-full border border-blue-300/20 bg-blue-300/[.09] text-[10px] text-blue-100">{actor.name.slice(0, 2).toUpperCase()}</span><span className="hidden max-w-24 truncate text-[10px] text-slate-300 md:block">{actor.name}</span></button>
      </div>{profileOpen && <div className="absolute right-4 top-[62px] z-50 w-56 rounded-xl border border-white/10 bg-[#101b2b] p-3 shadow-2xl"><p className="truncate text-[11px] text-slate-300">{actor.email}</p><p className="mt-1 text-[10px] text-slate-500">{actor.role.toLowerCase()}</p><form action={logoutAction} className="mt-3"><button className="w-full rounded-md border border-white/10 px-3 py-2 text-left text-[11px] text-slate-300 hover:bg-white/5">Sign out</button></form></div>}
    </header>{searchOpen && <div className="fixed inset-x-3 top-16 z-50 rounded-xl border border-white/10 bg-[#101b2b] p-2 shadow-xl sm:hidden"><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search modules" aria-label="Search modules" className="h-10 w-full rounded-lg border border-white/[.07] bg-white/[.025] px-3 text-xs outline-none" />{query && results.map((item) => <Link key={item.label} href={item.href} onClick={() => { setQuery(""); setSearchOpen(false); }} className="block px-3 py-2 text-xs text-slate-200">{item.label}</Link>)}</div>}<main>{children}</main></div>
  </div>;
}
