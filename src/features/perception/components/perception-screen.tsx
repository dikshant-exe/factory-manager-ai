import Link from "next/link";
import type { getPerceptionOverview } from "@/features/perception/server/queries";
import { processEventsAction, replayFailedEventAction } from "@/features/perception/actions";

type Overview = Awaited<ReturnType<typeof getPerceptionOverview>>;
const categories = ["ALL", "PRODUCT", "INVENTORY", "SALES", "PURCHASING", "FINANCE", "RELATIONSHIPS"] as const;
const pretty = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
const counts = (overview: Overview, status: string) => overview.queueCounts.find((row) => row.processingStatus === status)?._count._all ?? 0;

function sourceHref(type: string, id: string) {
  const detailRoute: Record<string, string> = { Product: "products", Sale: "sales", Customer: "customers", Supplier: "suppliers" };
  const listRoute: Record<string, string> = { Purchase: "purchases", Expense: "expenses", Warehouse: "inventory", InventoryMovement: "inventory" };
  if (detailRoute[type]) return "/" + detailRoute[type] + "/" + id;
  if (listRoute[type]) return "/" + listRoute[type];
  return "/perception";
}

export function PerceptionScreen({ overview, category }: { overview: Overview; category: (typeof categories)[number] }) {
  return <div className="mx-auto max-w-[1500px] space-y-6 px-4 pb-12 pt-7 sm:px-6 lg:px-9 lg:pt-9">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-[10px] font-medium text-slate-500">Workspace / Intelligence</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Perception Engine<span className="text-blue-300">.</span></h1><p className="mt-2 max-w-2xl text-xs leading-5 text-slate-400">A verified, organization-scoped timeline of factory activity. Tracking begins with this milestone; no earlier history is inferred.</p></div>
      {(overview.role === "OWNER" || overview.role === "ADMIN") && <form action={processEventsAction}><button className="rounded-lg border border-blue-300/20 bg-blue-300/[.08] px-4 py-2.5 text-xs font-medium text-blue-100 transition hover:bg-blue-300/[.14]">Process ready events</button></form>}
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{ name: "Pending", count: counts(overview, "PENDING"), tone: "text-amber-200" }, { name: "Processing", count: counts(overview, "PROCESSING"), tone: "text-blue-200" }, { name: "Processed", count: counts(overview, "PROCESSED"), tone: "text-emerald-200" }, { name: "Needs retry", count: counts(overview, "FAILED"), tone: "text-rose-200" }].map((item) => <div key={item.name} className="rounded-xl border border-white/[.07] bg-[#0e1927] px-4 py-3"><p className="text-[10px] text-slate-500">{item.name}</p><p className={`mt-1 text-xl font-semibold ${item.tone}`}>{item.count}</p></div>)}
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,.8fr)]">
      <section className="overflow-hidden rounded-2xl border border-white/[.075] bg-gradient-to-br from-[#101c2c] to-[#0b1522]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.06] px-4 py-4 sm:px-5"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-blue-200">Event stream</p><h2 className="mt-1 text-sm font-semibold text-white">Recent factory events</h2></div><span className="text-[10px] text-slate-500">Latest 100</span></div>
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/[.05] px-4 py-3 sm:px-5">{categories.map((item) => <Link key={item} href={item === "ALL" ? "/perception" : `/perception?category=${item}`} aria-current={item === category ? "page" : undefined} className={`shrink-0 rounded-md px-2.5 py-1.5 text-[9px] transition ${item === category ? "bg-blue-300/[.12] text-blue-100" : "text-slate-500 hover:bg-white/[.04] hover:text-slate-300"}`}>{pretty(item)}</Link>)}</div>
        {overview.events.length ? <div className="divide-y divide-white/[.045]">{overview.events.map((event) => {
          const payload = event.payload as Record<string, unknown>;
          const caption = typeof payload.name === "string" ? payload.name : typeof payload.productName === "string" ? payload.productName : typeof payload.saleNumber === "string" ? payload.saleNumber : typeof payload.purchaseNumber === "string" ? payload.purchaseNumber : typeof payload.category === "string" ? pretty(payload.category) : "Verified source record";
          const statusTone = event.processingStatus === "PROCESSED" ? "text-emerald-200" : event.processingStatus === "FAILED" ? "text-rose-200" : event.processingStatus === "PROCESSING" ? "text-blue-200" : "text-amber-200";
          return <article key={event.id} className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"><div className="flex min-w-0 gap-3"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,.45)]" /><div className="min-w-0"><p className="text-[11px] font-medium text-slate-100">{pretty(event.eventType)} <span className="font-normal text-slate-500">· {caption}</span></p><p className="mt-1 text-[9px] text-slate-500">{pretty(event.category)} · {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(event.createdAt)}{event.processingAttempts > 0 ? ` · ${event.processingAttempts} attempt${event.processingAttempts === 1 ? "" : "s"}` : ""}</p>{event.lastError && <p className="mt-1 text-[9px] text-rose-300">{event.lastError}</p>}</div></div><div className="flex shrink-0 items-center gap-3 pl-5 sm:pl-0"><span className={`text-[9px] ${statusTone}`}>{pretty(event.processingStatus)}</span><Link href={`/perception/events/${event.id}`} className="text-[9px] text-blue-200 hover:text-blue-100">Evidence ↗</Link>{event.processingStatus === "FAILED" && (overview.role === "OWNER" || overview.role === "ADMIN") && <form action={replayFailedEventAction}><input type="hidden" name="id" value={event.id} /><button className="text-[9px] text-slate-400 hover:text-white">Retry</button></form>}</div></article>;
        })}</div> : <div className="px-6 py-14 text-center"><p className="text-sm font-medium text-slate-200">No business events recorded yet</p><p className="mx-auto mt-2 max-w-md text-xs leading-5 text-slate-500">New product, inventory, sales, purchasing, expense and relationship activity will appear here as it happens. Earlier records are not backfilled.</p></div>}
      </section>

      <div className="space-y-5">
        <section className="rounded-2xl border border-white/[.075] bg-gradient-to-br from-[#101c2c] to-[#0b1522]">
          <div className="border-b border-white/[.06] px-4 py-4 sm:px-5"><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-cyan-200">Persistent memory</p><h2 className="mt-1 text-sm font-semibold text-white">Observations</h2><p className="mt-1 text-[10px] text-slate-500">Deterministic signals with links to the event evidence.</p></div>
          {overview.observations.length ? <div className="divide-y divide-white/[.045]">{overview.observations.map((item) => <article key={item.id} className="px-4 py-3.5 sm:px-5"><div className="flex items-center justify-between gap-2"><span className="rounded-full border border-amber-200/15 bg-amber-200/[.05] px-2 py-1 text-[8px] text-amber-100">{pretty(item.importance)}</span><time className="text-[9px] text-slate-600">{new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(item.observedAt)}</time></div><h3 className="mt-2 text-xs font-medium text-slate-100">{item.title}</h3><p className="mt-1 text-[10px] leading-5 text-slate-400">{item.detail}</p><div className="mt-2 flex flex-wrap gap-2">{item.evidence.map((evidence) => <Link key={evidence.id} href={`/perception/events/${evidence.event.id}`} className="text-[9px] text-blue-200">Source: {pretty(evidence.event.eventType)} · {evidence.event.sourceEntityType} ↗</Link>)}</div></article>)}</div> : <p className="px-5 py-9 text-center text-[11px] text-slate-500">No observations have been derived from verified events.</p>}
        </section>
        <section className="rounded-2xl border border-white/[.075] bg-[#0d1725] p-4 sm:p-5"><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-violet-200">Findings</p><h2 className="mt-1 text-sm font-semibold text-white">Evidence-backed analysis</h2><p className="mt-2 text-[10px] leading-5 text-slate-500">Deterministic analysis findings are maintained in the Intelligence Centre with source events and calculation records.</p><Link href="/intelligence" className="mt-2 inline-block text-[9px] text-blue-200">Open Intelligence Centre ↗</Link>{overview.findings.length > 0 && <div className="mt-3 space-y-3">{overview.findings.map((item) => <div key={item.id}><p className="text-xs text-slate-200">{item.title}</p><p className="mt-1 text-[10px] text-slate-500">{item.explanation}</p>{item.evidence.map((evidence) => <Link key={evidence.id} href={`/perception/events/${evidence.event.id}`} className="mt-1 inline-block text-[9px] text-blue-200">Evidence: {pretty(evidence.event.eventType)} ↗</Link>)}</div>)}</div>}</section>
      </div>
    </div>
    <p className="text-[9px] leading-5 text-slate-600">Source events are append-only in application workflows. Processing metadata is maintained separately on each event; failures retry with bounded backoff. Monetary values remain sourced from verified operational records.</p>
  </div>;
}

export function sourceRecordHref(type: string, id: string) { return sourceHref(type, id); }
