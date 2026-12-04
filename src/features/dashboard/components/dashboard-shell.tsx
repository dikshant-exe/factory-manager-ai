"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { logoutAction } from "@/features/auth/actions";
import { directory, transactions } from "@/features/dashboard/data/demo-data";
import { Icon, type IconName } from "@/features/dashboard/components/icon";

const navigation: { label: string; id: string; icon: IconName; group: "Workspace" | "Manage" | "Insights" }[] = [
  { label: "Overview", id: "overview", icon: "overview", group: "Workspace" },
  { label: "Factory Pulse", id: "factory-pulse", icon: "pulse", group: "Workspace" },
  { label: "AI Command Center", id: "ai-command-center", icon: "ai", group: "Workspace" },
  { label: "Sales", id: "sales", icon: "sales", group: "Manage" },
  { label: "Expenses", id: "expenses", icon: "expenses", group: "Manage" },
  { label: "Inventory", id: "inventory", icon: "inventory", group: "Manage" },
  { label: "Products", id: "products", icon: "products", group: "Manage" },
  { label: "Suppliers", id: "suppliers", icon: "suppliers", group: "Manage" },
  { label: "Customers", id: "customers", icon: "customers", group: "Manage" },
  { label: "Analytics", id: "analytics", icon: "analytics", group: "Insights" },
  { label: "Reports", id: "reports", icon: "reports", group: "Insights" },
  { label: "Settings", id: "settings", icon: "settings", group: "Insights" },
];

type Props = {
  children: React.ReactNode;
  actor: { name: string; email: string; role: string; organizationName: string };
};

export function DashboardShell({ children, actor }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [query, setQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [facility, setFacility] = useState("North Works");
  const searchResults = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return [];
    const searchable = [
      ...navigation.map((item) => ({ label: item.label, id: item.id, icon: item.icon, detail: "Dashboard section" })),
      ...Object.entries(directory).flatMap(([group, records]) => records.map((label) => ({
        label,
        id: group.toLowerCase(),
        icon: group === "Products" ? "products" as const : group === "Suppliers" ? "suppliers" as const : "customers" as const,
        detail: `Sample ${group.toLowerCase()} record`,
      }))),
      ...transactions.map((item) => ({
        label: `${item.id} · ${item.name}`,
        id: "recent-transactions",
        icon: item.type === "Sale" ? "sales" as const : "expenses" as const,
        detail: "Sample transaction",
      })),
    ];
    return searchable.filter((item) => `${item.label} ${item.detail}`.toLowerCase().includes(value)).slice(0, 7);
  }, [query]);

  const closePopovers = () => {
    setNotificationsOpen(false);
    setProfileOpen(false);
  };

  useEffect(() => {
    const targets = navigation
      .map((item) => document.getElementById(item.id))
      .filter((element): element is HTMLElement => element !== null);
    if (!targets.length) return;

    const observer = new IntersectionObserver((entries) => {
      const current = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (current?.target instanceof HTMLElement) setActiveSection(current.target.id);
    }, { rootMargin: "-105px 0px -72% 0px", threshold: 0 });

    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-[#070f1b] text-slate-100">
      {mobileOpen && <button aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[256px] flex-col border-r border-white/[0.065] bg-[#091321] transition-transform duration-300 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-[74px] items-center justify-between border-b border-white/[0.06] px-5">
          <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-300/25 bg-gradient-to-br from-blue-300/15 to-cyan-300/[0.04] text-sm font-bold text-blue-200 shadow-[0_0_24px_rgba(74,163,255,.12)]">F</span>
            <span className="text-[13px] font-semibold tracking-tight text-white">Factory Manager <span className="text-blue-300">AI</span></span>
          </Link>
          <button aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 lg:hidden"><Icon name="close" className="h-4 w-4" /></button>
        </div>
          <div className="mx-4 mt-5 rounded-xl border border-blue-300/[0.12] bg-gradient-to-r from-blue-300/[0.08] to-cyan-300/[0.035] px-3.5 py-3">
          <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.16em] text-blue-200"><span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_9px_#55d8e8]" />Organization</div>
          <p className="mt-1.5 truncate text-xs font-medium text-slate-200">{actor.organizationName}</p>
          <p className="mt-1 text-[10px] text-slate-500">Business metrics use sample data</p>
        </div>
        <nav aria-label="Main navigation" className="scrollbar-hide mt-5 flex-1 overflow-y-auto px-3 pb-5">
          {(["Workspace", "Manage", "Insights"] as const).map((group) => (
            <div key={group} className="mb-5">
              <p className="mb-2 px-3 text-[9px] font-semibold uppercase tracking-[.18em] text-slate-600">{group}</p>
              <div className="space-y-0.5">
                {navigation.filter((item) => item.group === group).map((item) => (
                  <a key={item.id} href={`#${item.id}`} onClick={() => { setMobileOpen(false); setActiveSection(item.id); }} className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] transition-colors ${activeSection === item.id ? "bg-blue-400/[0.11] text-blue-100 shadow-[inset_2px_0_0_#63b3ff]" : "text-slate-400 hover:bg-white/[0.045] hover:text-slate-100"}`}>
                    <Icon name={item.icon} className={`h-[16px] w-[16px] shrink-0 ${activeSection === item.id ? "text-blue-300" : "text-slate-500 group-hover:text-slate-300"}`} />
                    <span>{item.label}</span>
                    {item.id === "factory-pulse" && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-cyan-300" />}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-white/[0.06] p-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-gradient-to-br from-slate-700 to-slate-900 text-[11px] font-semibold text-blue-100">{actor.name.slice(0, 2).toUpperCase()}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-medium text-slate-200">{actor.name}</p><p className="truncate text-[10px] text-slate-500">{actor.role.toLowerCase()}</p></div>
          </div>
        </div>
      </aside>

      <div className="min-h-screen lg:pl-[256px]">
        <header className="sticky top-0 z-30 flex h-[74px] items-center gap-2 border-b border-white/[0.065] bg-[#080f1b]/90 px-3 backdrop-blur-xl sm:gap-3 sm:px-6 lg:px-9">
          <button aria-label="Open navigation" onClick={() => setMobileOpen(true)} className="rounded-lg border border-white/[0.08] p-2 text-slate-300 hover:bg-white/5 lg:hidden"><span className="block h-[1px] w-4 bg-current" /><span className="mt-1 block h-[1px] w-4 bg-current" /><span className="mt-1 block h-[1px] w-4 bg-current" /></button>
          <button aria-label="Search workspace" aria-expanded={mobileSearchOpen} onClick={() => setMobileSearchOpen((open) => !open)} className="rounded-lg border border-white/[0.08] p-2 text-slate-300 hover:bg-white/5 sm:hidden"><Icon name="search" className="h-4 w-4" /></button>
          <div className="relative hidden max-w-[390px] flex-1 sm:block">
            <Icon name="search" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }} placeholder="Search workspace, records…" aria-label="Search workspace and sample records" className="h-10 w-full rounded-lg border border-white/[0.075] bg-white/[0.025] pl-9 pr-14 text-xs text-slate-100 outline-none placeholder:text-slate-600 transition focus:border-blue-300/30 focus:bg-white/[0.04]" />
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-white/[0.08] px-1.5 py-0.5 text-[9px] text-slate-600">ESC</kbd>
            {query && <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-xl border border-white/10 bg-[#101b2b] p-1.5 shadow-2xl">
              {searchResults.length ? searchResults.map((result, index) => <a key={`${result.id}-${result.label}-${index}`} href={`#${result.id}`} onClick={() => { setQuery(""); setActiveSection(result.id); }} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-slate-300 hover:bg-blue-300/[0.08] hover:text-white"><Icon name={result.icon} className="h-4 w-4 text-blue-300" /><span className="min-w-0 flex-1 truncate">{result.label}<span className="mt-0.5 block text-[9px] text-slate-600">{result.detail}</span></span><Icon name="arrow" className="ml-auto h-3.5 w-3.5 text-slate-600" /></a>) : <p className="px-3 py-3 text-xs text-slate-500">No workspace results match “{query}”.</p>}
            </div>}
          </div>
          {mobileSearchOpen && <div className="absolute left-3 right-3 top-[62px] z-50 rounded-xl border border-white/10 bg-[#101b2b] p-2 shadow-2xl sm:hidden"><div className="relative"><Icon name="search" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search workspace or sample records" aria-label="Search workspace and sample records" className="h-10 w-full rounded-lg border border-white/[0.07] bg-white/[0.025] pl-9 pr-3 text-xs text-white outline-none placeholder:text-slate-600" /></div>{query && <div className="mt-1 max-h-64 overflow-y-auto">{searchResults.length ? searchResults.map((result, index) => <a key={`${result.id}-${result.label}-${index}`} href={`#${result.id}`} onClick={() => { setQuery(""); setMobileSearchOpen(false); setActiveSection(result.id); }} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs text-slate-300 hover:bg-blue-300/[0.08]"><Icon name={result.icon} className="h-4 w-4 text-blue-300" /><span className="min-w-0 flex-1 truncate">{result.label}<span className="mt-0.5 block text-[9px] text-slate-600">{result.detail}</span></span></a>) : <p className="px-3 py-3 text-xs text-slate-500">No sample results found.</p>}</div>}</div>}
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-2 rounded-lg border border-emerald-300/[0.12] bg-emerald-300/[0.035] px-2.5 py-2 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(52,211,153,.45)]" /><span className="text-[10px] text-emerald-100/80">PostgreSQL connected</span></div>
            <label className="sr-only" htmlFor="factory-select">Factory selector</label>
            <select id="factory-select" value={facility} onChange={(event) => setFacility(event.target.value)} title="Preview facility selector; does not filter sample metrics" className="w-[96px] cursor-pointer rounded-lg border border-white/[0.075] bg-[#0b1523] px-1.5 py-2.5 text-[9px] text-slate-300 outline-none hover:border-white/15 focus:border-blue-300/30 sm:w-auto sm:max-w-[185px] sm:px-3 sm:text-[11px]">
              <option>North Works</option><option>East Assembly</option>
            </select>
            <div className="relative">
              <button aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen((open) => !open); setProfileOpen(false); }} className="relative rounded-lg border border-white/[0.075] p-2 text-slate-400 transition hover:border-white/15 hover:bg-white/[0.04] hover:text-slate-100 sm:p-2.5"><Icon name="bell" className="h-4 w-4" /><span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-cyan-300 ring-2 ring-[#080f1b] sm:right-2 sm:top-2" /></button>
              {notificationsOpen && <div className="absolute right-0 top-12 z-50 w-[285px] rounded-xl border border-white/10 bg-[#101b2b] p-4 shadow-2xl"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-white">Business alerts</p><span className="rounded-full bg-amber-300/10 px-2 py-1 text-[9px] text-amber-200">2 sample</span></div><p className="mt-3 border-t border-white/[0.07] pt-3 text-[11px] leading-5 text-slate-300">Steel sheet stock is below its reorder point.</p><p className="mt-2 text-[11px] leading-5 text-slate-400">Sales are trending above the prior period.</p><p className="mt-3 text-[9px] text-slate-600">Illustrative demo alerts · not live notifications</p></div>}
            </div>
            <div className="hidden h-7 w-px bg-white/[0.08] md:block" />
            <button onClick={() => { setProfileOpen((open) => !open); setNotificationsOpen(false); }} className="flex items-center gap-1.5 rounded-lg px-1 py-1 transition hover:bg-white/[0.04] md:gap-2.5 md:px-1.5" aria-label="Open user profile"><span className="grid h-7 w-7 place-items-center rounded-full border border-blue-300/20 bg-blue-300/[0.09] text-[9px] font-semibold text-blue-100 sm:h-8 sm:w-8 sm:text-[10px]">{actor.name.slice(0, 2).toUpperCase()}</span><span className="hidden max-w-[95px] truncate text-[10px] text-slate-300 md:block">{actor.name}</span><Icon name="chevron" className="hidden h-3.5 w-3.5 text-slate-500 md:block" /></button>
          </div>
          {profileOpen && <div className="absolute right-4 top-[62px] z-50 w-56 rounded-xl border border-white/10 bg-[#101b2b] p-3 shadow-2xl"><p className="truncate text-[11px] text-slate-300">{actor.email}</p><p className="mt-1 text-[10px] text-slate-500">{actor.role.toLowerCase()}</p><form action={logoutAction} className="mt-3"><button className="w-full rounded-md border border-white/10 px-3 py-2 text-left text-[11px] text-slate-300 hover:bg-white/5">Sign out</button></form></div>}
        </header>
        <div className="border-b border-blue-300/[0.09] bg-blue-300/[0.035] px-4 py-2.5 text-center text-[10px] leading-4 text-blue-100/75 sm:text-left sm:px-6 lg:px-9"><span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-cyan-300 align-middle" />PostgreSQL is connected for the protected workspace. Business figures remain illustrative sample data; {facility} is display-only and does not filter metrics.</div>
        <main onClick={closePopovers}>{children}</main>
      </div>
    </div>
  );
}
