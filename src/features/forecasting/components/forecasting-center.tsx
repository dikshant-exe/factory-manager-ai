import Link from "next/link";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { getForecastingCenter } from "@/features/forecasting/server/queries";
import { forecastPointSchema } from "@/features/forecasting/schemas";
import { generateForecastAction } from "@/features/forecasting/actions";

type Center = Awaited<ReturnType<typeof getForecastingCenter>>;
type Snapshot = NonNullable<Center["selected"]>["snapshots"][number];
const horizons = [7, 30, 90] as const;
const label = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const qualitySchema = z.array(z.object({ source: z.string(), loaded: z.number(), evidenceLinked: z.number(), truncated: z.boolean() }));

function money(value: string, currency?: string | null) {
  const [whole, fraction] = new Prisma.Decimal(value).toFixed(2).split(".");
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${currency ?? ""} ${grouped}.${fraction}`.trim();
}

function quantity(value: string, unit: string) {
  const formatted = new Prisma.Decimal(value).toFixed(4).replace(/\.?0+$/, "");
  return `${formatted} ${unit}`;
}

function parsePoints(snapshot: Snapshot) {
  const parsed = z.object({ points: z.array(forecastPointSchema), activeWeeks: z.number().optional(), stockOnHand: z.string().optional(), totalUncertainty: z.object({ lower: z.string(), upper: z.string() }).optional() }).safeParse(snapshot.forecast);
  return parsed.success ? parsed.data : { points: [], activeWeeks: 0 };
}

function ForecastChart({ snapshot }: { snapshot: Snapshot }) {
  const forecast = parsePoints(snapshot);
  if (!forecast.points.length) return <div className="flex min-h-48 items-center justify-center rounded-xl border border-dashed border-white/[.08] bg-[#0a1420] px-6 text-center"><div><p className="text-xs font-medium text-amber-100">Forecast unavailable</p><p className="mt-2 max-w-sm text-[10px] leading-5 text-slate-500">{snapshot.warning ?? "There is not enough verified historical activity to produce a projection."}</p></div></div>;

  const allValues = forecast.points.flatMap((point) => [Number(point.weeklyLower ?? point.lower), Number(point.weeklyUpper ?? point.upper)]);
  const min = Math.min(...allValues, 0); const max = Math.max(...allValues, 1); const spread = max - min || 1;
  const x = (index: number) => 44 + (index / Math.max(forecast.points.length - 1, 1)) * 638;
  const y = (value: string) => 170 - ((Number(value) - min) / spread) * 136;
  const line = forecast.points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(point.weeklyRate ?? point.value)}`).join(" ");
  const band = [...forecast.points.map((point, index) => `${x(index)},${y(point.weeklyUpper ?? point.upper)}`), ...forecast.points.map((point, index) => `${x(forecast.points.length - 1 - index)},${y(forecast.points[forecast.points.length - 1 - index]!.weeklyLower ?? forecast.points[forecast.points.length - 1 - index]!.lower)}`)].join(" ");
  return <div className="rounded-xl border border-white/[.05] bg-[#0a1420] px-2 pb-2 pt-3 sm:px-4">
    <svg role="img" aria-label={`${snapshot.label} forecast chart`} viewBox="0 0 720 210" className="h-48 w-full overflow-visible">
      <title>{snapshot.label} weekly-equivalent forecast rate and uncertainty range</title>
      {[0, 1, 2, 3].map((lineIndex) => { const yy = 24 + lineIndex * 45; return <g key={lineIndex}><line x1="42" x2="692" y1={yy} y2={yy} stroke="rgba(148,163,184,.1)" strokeDasharray="3 5" /><text x="2" y={yy + 3} fill="#64748b" fontSize="9">{((max - (spread * lineIndex) / 3)).toLocaleString("en", { maximumFractionDigits: 0 })}</text></g>; })}
      <polygon points={band} fill="rgba(34,211,238,.12)" />
      <path d={line} fill="none" stroke="#42c8f5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {forecast.points.map((point, index) => <g key={point.periodStart}><circle cx={x(index)} cy={y(point.weeklyRate ?? point.value)} r="3.5" fill="#8be5ff" stroke="#0a1420" strokeWidth="2" /><text x={x(index)} y="195" textAnchor="middle" fill="#7f91a8" fontSize="9">{new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(point.periodStart))}</text></g>)}
    </svg>
    <div className="flex items-center justify-center gap-4 text-[9px] text-slate-500"><span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-cyan-300" />Weekly-equivalent rate</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-4 rounded-sm bg-cyan-300/15" />Uncertainty range</span></div>
  </div>;
}

function ForecastCard({ snapshot }: { snapshot: Snapshot }) {
  const forecast = parsePoints(snapshot);
  const monetary = !!snapshot.currency;
  const format = (amount: string) => monetary ? money(amount, snapshot.currency) : quantity(amount, snapshot.unit);
  const confidence = Number(snapshot.confidence) * 100;
  const low = snapshot.lowerBound?.toString(); const high = snapshot.upperBound?.toString();
  return <article className="space-y-3 rounded-2xl border border-white/[.07] bg-gradient-to-br from-[#101c2c] to-[#0b1522] p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-cyan-200">{label(snapshot.kind)}</p><h3 className="mt-1 text-sm font-semibold text-white">{snapshot.label}</h3></div><span className={`rounded-full border px-2 py-1 text-[9px] ${confidence >= 65 ? "border-emerald-300/20 text-emerald-100" : confidence >= 35 ? "border-amber-300/20 text-amber-100" : "border-slate-300/15 text-slate-300"}`}>{confidence.toFixed(0)}% confidence</span></div>
    {snapshot.predictedTotal ? <div className="grid gap-3 sm:grid-cols-3"><div><p className="text-[9px] text-slate-500">Projected total</p><p className="mt-1 text-lg font-semibold text-white">{format(snapshot.predictedTotal.toString())}</p></div><div><p className="text-[9px] text-slate-500">Estimated range</p><p className="mt-1 text-xs text-slate-200">{low ? format(low) : "—"} – {high ? format(high) : "—"}</p></div><div><p className="text-[9px] text-slate-500">History</p><p className="mt-1 text-xs text-slate-200">{snapshot.sampleSize} weekly periods · {forecast.activeWeeks ?? 0} active</p></div></div> : <div className="rounded-lg border border-amber-200/10 bg-amber-200/[.035] px-3 py-2 text-[10px] leading-5 text-amber-50/80">{snapshot.warning}</div>}
    {snapshot.predictedTotal && <ForecastChart snapshot={snapshot} />}
    {snapshot.warning && snapshot.predictedTotal && <p className="rounded-lg border border-amber-200/10 bg-amber-200/[.035] px-3 py-2 text-[10px] leading-5 text-amber-50/80">{snapshot.warning}</p>}
    <p className="text-[9px] leading-4 text-slate-600">Method: {label(snapshot.method)} · Evidence: {snapshot.evidence.length} linked source events</p>
    {snapshot.evidence.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1">{snapshot.evidence.slice(0, 4).map((item) => <Link key={item.id} href={`/perception/events/${item.event.id}`} className="text-[9px] text-blue-200 hover:text-blue-100">{label(item.event.eventType)} · {new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(item.event.createdAt)} ↗</Link>)}</div>}
  </article>;
}

export function ForecastingCenter({ center, horizonDays }: { center: Center; horizonDays: (typeof horizons)[number] }) {
  const run = center.selected;
  const dataQuality = run ? qualitySchema.safeParse(run.dataQuality) : null;
  const snapshots = run?.snapshots ?? [];
  const sections = [
    { kind: "SALES_TREND", title: "Sales trend projections", description: "Recorded confirmed and fulfilled sales revenue by currency." },
    { kind: "CASH_FLOW", title: "Cash-flow outlook", description: "Sales less recorded expenses and received purchase totals; a transaction proxy, not a bank balance." },
    { kind: "PURCHASE_COST", title: "Purchase cost outlook", description: "Received purchase line costs by currency." },
    { kind: "DEMAND", title: "Finished-goods demand", description: "Weekly quantity trends from recorded sales; raw-material demand is unavailable without bills of materials." },
    { kind: "INVENTORY_SHORTAGE", title: "Inventory shortage warnings", description: "Forecast finished-goods demand by sales warehouse compared with current ledger stock at that warehouse. Sales without a warehouse and archived products are excluded. Replenishment is not assumed." },
  ] as const;
  return <div className="mx-auto max-w-[1500px] space-y-6 px-4 pb-12 pt-7 sm:px-6 lg:px-9 lg:pt-9">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-medium text-slate-500">Workspace / Forecasting</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Forecasting Centre<span className="text-cyan-300">.</span></h1><p className="mt-2 max-w-2xl text-xs leading-5 text-slate-400">Transparent weekly projections from verified factory history, with uncertainty ranges and data coverage alongside every result.</p></div>{(center.role === "OWNER" || center.role === "ADMIN") && <form action={generateForecastAction} className="flex items-center gap-2"><input type="hidden" name="horizonDays" value={horizonDays} /><button className="rounded-lg border border-cyan-300/25 bg-cyan-300/[.09] px-4 py-2.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-300/[.15]">Generate forecast</button></form>}</div>
    <section className="rounded-2xl border border-white/[.07] bg-[#0d1725] p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-white">Forecast horizon</h2><p className="mt-1 text-[10px] text-slate-500">Choose the forward view. Each generation is stored as an immutable snapshot.</p></div><nav aria-label="Forecast horizon" className="flex gap-1 rounded-lg border border-white/[.06] bg-black/10 p-1">{horizons.map((days) => <Link key={days} href={`/forecasting?horizonDays=${days}`} aria-current={days === horizonDays ? "page" : undefined} className={`rounded-md px-3 py-2 text-[10px] ${days === horizonDays ? "bg-blue-300/[.13] text-blue-100" : "text-slate-500 hover:text-slate-200"}`}>{days} days</Link>)}</nav></div></section>
    {!run ? <section className="rounded-2xl border border-dashed border-white/[.1] bg-[#0b1521] px-6 py-14 text-center"><h2 className="text-sm font-semibold text-slate-100">No forecast snapshot for this horizon</h2><p className="mx-auto mt-2 max-w-lg text-xs leading-5 text-slate-500">Generate a forecast to evaluate the latest 26 completed weeks. Each result requires enough activity and will remain unavailable when history is insufficient.</p>{center.runs.length > 0 && <p className="mt-2 text-[10px] text-slate-600">Previous runs for this horizon are available in forecast history below.</p>}</section> : <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-xl border border-white/[.07] bg-[#0e1927] p-4"><p className="text-[9px] text-slate-500">Generated</p><p className="mt-1.5 text-sm font-semibold text-white">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(run.createdAt)}</p></div><div className="rounded-xl border border-white/[.07] bg-[#0e1927] p-4"><p className="text-[9px] text-slate-500">Historical window</p><p className="mt-1.5 text-xs font-semibold text-white">{run.windowDays} days · {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(run.windowStart)} – {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(run.windowEnd)}</p></div><div className="rounded-xl border border-white/[.07] bg-[#0e1927] p-4"><p className="text-[9px] text-slate-500">Method</p><p className="mt-1.5 text-sm font-semibold text-white">OLS weekly trend</p></div><div className="rounded-xl border border-white/[.07] bg-[#0e1927] p-4"><p className="text-[9px] text-slate-500">Forecast series</p><p className="mt-1.5 text-sm font-semibold text-white">{snapshots.length}</p></div></section>
      <section className="rounded-2xl border border-white/[.07] bg-[#0d1725] p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-blue-200">Data quality</p><h2 className="mt-1 text-sm font-semibold text-white">Evidence and coverage</h2></div><span className="rounded-full border border-white/[.08] px-2 py-1 text-[9px] text-slate-400">{dataQuality?.success ? "Source coverage recorded" : "Coverage unavailable"}</span></div>{dataQuality?.success ? <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{dataQuality.data.map((item) => <div key={item.source} className="rounded-lg border border-white/[.05] bg-black/10 p-3"><p className="text-[10px] font-medium text-slate-200">{label(item.source)}</p><p className="mt-1 text-[9px] text-slate-500">{item.source === "finished-goods demand series" ? `${item.evidenceLinked} / ${item.loaded} product series included` : item.source === "source events" ? `${item.loaded} source events loaded` : `${item.evidenceLinked} / ${item.loaded} records linked to events`}{item.truncated ? " · cap reached" : ""}</p></div>)}</div> : <p className="mt-3 text-[10px] text-slate-500">Stored source coverage metadata could not be read.</p>}<p className="mt-4 text-[9px] leading-5 text-slate-600">Only records with matching immutable business events support forecasts. History is not backfilled. An empty line chart or unavailable series indicates that the activity threshold was not met.</p></section>
      {sections.map((section) => { const items = snapshots.filter((snapshot) => snapshot.kind === section.kind); return <section key={section.kind} className="space-y-3"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-cyan-200">Prediction module</p><h2 className="mt-1 text-lg font-semibold text-white">{section.title}</h2><p className="mt-1 max-w-3xl text-[10px] leading-5 text-slate-500">{section.description}</p></div>{items.length ? <div className={`grid gap-3 ${items.length > 1 ? "xl:grid-cols-2" : "grid-cols-1"}`}>{items.map((snapshot) => <ForecastCard key={snapshot.id} snapshot={snapshot} />)}</div> : <div className="rounded-xl border border-dashed border-white/[.07] px-4 py-5 text-[10px] text-slate-500">No eligible series in this source category for the selected window.</div>}</section>; })}
    </>}
    <section className="rounded-2xl border border-white/[.07] bg-[#0d1725] p-4 sm:p-5"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-blue-200">Immutable run history</p><h2 className="mt-1 text-sm font-semibold text-white">Recent forecast generations</h2></div>{center.runs.length ? <div className="mt-3 divide-y divide-white/[.05]">{center.runs.map((item) => <Link key={item.id} href={`/forecasting?horizonDays=${item.horizonDays}&runId=${item.id}`} className={`flex flex-wrap items-center justify-between gap-2 py-3 ${item.id === run?.id ? "text-cyan-100" : "text-slate-300 hover:text-white"}`}><span className="text-[10px]">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(item.createdAt)} · {item.horizonDays}-day horizon</span><span className="text-[9px] text-slate-500">{item._count.snapshots} series · {item.methodVersion}</span></Link>)}</div> : <p className="mt-3 text-[10px] text-slate-500">Generated runs will appear here.</p>}</section>
    <p className="text-[9px] leading-5 text-slate-600">A deterministic projection is not a guarantee or investment recommendation. The interval widens with historical mean absolute error and lead time; its confidence score measures data coverage and historical fit, not a calibrated probability. Cash movement is inferred from sales, expenses and received purchases because payment and receivable records are not modeled. If a purchase is also entered as an expense, its outflow may be counted twice.</p>
  </div>;
}
