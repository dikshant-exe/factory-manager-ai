"use client";

import { useMemo, useState } from "react";
import {
  activity,
  directory,
  expenseCategories,
  formatCurrency,
  lowStockItems,
  orderCounts,
  percentageChange,
  revenueSeries,
  summarizePeriod,
  transactions,
  type Period,
} from "@/features/dashboard/data/demo-data";
import { Icon, type IconName } from "@/features/dashboard/components/icon";

function Panel({ children, className = "", id }: { children: React.ReactNode; className?: string; id?: string }) {
  return <section id={id} className={`rounded-2xl border border-white/[0.075] bg-gradient-to-br from-[#101c2c] to-[#0b1522] shadow-[0_12px_32px_rgba(0,0,0,.14)] ${className}`}>{children}</section>;
}

function PanelHeading({ eyebrow, title, aside }: { eyebrow?: string; title: string; aside?: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><div>{eyebrow && <p className="mb-1 text-[9px] font-semibold uppercase tracking-[.16em] text-slate-600">{eyebrow}</p>}<h2 className="text-[13px] font-semibold tracking-tight text-slate-100">{title}</h2></div>{aside}</div>;
}

function MiniLine({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${22 - ((value - min) / (max - min || 1)) * 18}`).join(" ");
  return <svg viewBox="0 0 100 25" className="h-8 w-[86px]" preserveAspectRatio="none" aria-hidden="true"><polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>;
}

function TrendChart({ period }: { period: Period }) {
  const series = revenueSeries[period];
  const width = 720;
  const height = 236;
  const left = 2;
  const right = 2;
  const top = 10;
  const bottom = 10;
  const maxValue = Math.ceil(Math.max(...series.map(({ revenue }) => revenue)) / 10000) * 10000;
  const x = (index: number) => left + (index / (series.length - 1)) * (width - left - right);
  const y = (value: number) => top + (1 - value / maxValue) * (height - top - bottom);
  const revenuePoints = series.map((point, index) => `${x(index)},${y(point.revenue)}`).join(" ");
  const profitPoints = series.map((point, index) => `${x(index)},${y(point.profit)}`).join(" ");
  const revenueArea = `${x(0)},${height - bottom} ${revenuePoints} ${x(series.length - 1)},${height - bottom}`;

  return <div className="mt-4">
    <div className="flex items-center gap-2"><div aria-hidden="true" className="flex h-[172px] w-8 shrink-0 flex-col justify-between py-1 text-[8px] text-slate-600 sm:h-[236px]">{[0, 1, 2, 3].map((step) => <span key={step}>${Math.round((maxValue * (1 - step / 3)) / 1000)}k</span>)}</div><div className="min-w-0 flex-1"><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-[172px] w-full sm:h-[236px]" role="img" aria-label={`Illustrative ${period} revenue and profit trend; vertical scale to ${formatCurrency(maxValue)}`}>
      <defs><linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#55aaff" stopOpacity=".2" /><stop offset="100%" stopColor="#55aaff" stopOpacity="0" /></linearGradient><filter id="line-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
      {[0, 1, 2, 3].map((step) => { const yPos = top + (step / 3) * (height - top - bottom); return <line key={step} x1={left} x2={width - right} y1={yPos} y2={yPos} stroke="rgba(148,163,184,.105)" strokeDasharray={step ? "3 5" : undefined} />; })}
      <polygon points={revenueArea} fill="url(#revenue-fill)" />
      <polyline points={revenuePoints} fill="none" stroke="#63b2ff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" filter="url(#line-glow)" vectorEffect="non-scaling-stroke" />
      <polyline points={profitPoints} fill="none" stroke="#43d4ce" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
      {series.map((point, index) => <g key={point.label}><circle cx={x(index)} cy={y(point.revenue)} r="4" fill="#081321" stroke="#7ac4ff" strokeWidth="2" vectorEffect="non-scaling-stroke"><title>{point.label}: Revenue {formatCurrency(point.revenue)}</title></circle><circle cx={x(index)} cy={y(point.profit)} r="3" fill="#081321" stroke="#43d4ce" strokeWidth="1.5" vectorEffect="non-scaling-stroke"><title>{point.label}: Profit {formatCurrency(point.profit)}</title></circle></g>)}
    </svg><div className="grid text-center text-[9px] text-slate-600" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>{series.map((point) => <span key={point.label} className="truncate">{point.label}</span>)}</div></div></div>
    <div className="mt-1 flex items-center gap-5 border-t border-white/[0.06] pt-3 text-[10px] text-slate-500"><span className="flex items-center gap-2"><i className="h-0.5 w-4 rounded bg-blue-300" />Revenue</span><span className="flex items-center gap-2"><i className="h-0.5 w-4 rounded bg-cyan-300" />Profit</span><span className="ml-auto text-[9px] text-slate-600">Illustrative sample series</span></div>
  </div>;
}

const metrics: { label: string; icon: IconName; color: string }[] = [
  { label: "Total revenue", icon: "sales", color: "#67b4ff" },
  { label: "Total expenses", icon: "expenses", color: "#a78bfa" },
  { label: "Net profit", icon: "analytics", color: "#3dd6cf" },
  { label: "Orders fulfilled", icon: "inventory", color: "#f1b969" },
];

const health = [
  { label: "Financial", status: "Strong", score: 86, detail: "Margin is holding above target", color: "#39d5c8" },
  { label: "Inventory", status: "Watch", score: 64, detail: "3 items below reorder point", color: "#f5b85e" },
  { label: "Sales", status: "Strong", score: 91, detail: "Order volume is accelerating", color: "#64b0ff" },
];

export function DashboardOverview() {
  const [period, setPeriod] = useState<Period>("30D");
  const [prompt, setPrompt] = useState("");
  const [aiNotice, setAiNotice] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const series = revenueSeries[period];
  const summary = useMemo(() => summarizePeriod(period), [period]);
  const { revenue, profit, expenses, orders, previous } = summary;
  const profitMargin = `${(profit / revenue * 100).toFixed(1)}%`;
  const expenseRatio = `${(expenses / revenue * 100).toFixed(1)}%`;
  const currentMetrics = metrics.map((metric) => {
    const values = metric.label === "Total revenue"
      ? { current: revenue, prior: previous.revenue }
      : metric.label === "Total expenses"
        ? { current: expenses, prior: previous.expenses }
        : metric.label === "Net profit"
          ? { current: profit, prior: previous.profit }
          : { current: orders, prior: previous.orders };
    const bars = metric.label === "Total revenue"
      ? series.map(({ revenue: value }) => value)
      : metric.label === "Net profit"
        ? series.map(({ profit: value }) => value)
        : metric.label === "Total expenses"
          ? series.map((point) => point.revenue - point.profit)
          : orderCounts[period];
    return {
      ...metric,
      value: metric.label === "Orders fulfilled" ? values.current.toLocaleString("en-US") : formatCurrency(values.current),
      change: percentageChange(values.current, values.prior),
      caption: "vs. previous sample period",
      bars,
      isFavorable: metric.label === "Total expenses" ? values.current <= values.prior : values.current >= values.prior,
    };
  });
  const currentExpenseCategories = expenseCategories.map((category, index) => ({
    ...category,
    amount: index === expenseCategories.length - 1
      ? expenses - expenseCategories.slice(0, -1).reduce((sum, item) => sum + Math.round(expenses * item.share / 100), 0)
      : Math.round(expenses * category.share / 100),
  }));
  const expenseSegments = currentExpenseCategories.map((category, index) => ({
    ...category,
    dash: 289 * category.share / 100,
    offset: currentExpenseCategories.slice(0, index).reduce((sum, item) => sum + 289 * item.share / 100, 0),
  }));

  function exportDemoReport() {
    const rows = ["id,name,type,date,amount,status", ...transactions.map((item) => `${item.id},"${item.name}",${item.type},"${item.date}",${item.amount},${item.status}`)];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "factory-manager-demo-transactions.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setReportMessage("Sample CSV downloaded. It contains illustrative data only.");
  }

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-14 pt-7 sm:px-6 lg:px-9 lg:pt-9">
      <div id="overview" className="scroll-mt-28">
        <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
          <div><div className="flex items-center gap-2 text-[10px] font-medium text-slate-500"><span>Workspace</span><span className="text-slate-700">/</span><span className="text-slate-300">Overview</span></div><div className="mt-3 flex flex-wrap items-center gap-3"><h1 className="text-[25px] font-semibold tracking-[-.035em] text-white sm:text-[30px]">Factory intelligence<span className="text-blue-300">.</span></h1><span className="rounded-full border border-cyan-300/15 bg-cyan-300/[0.06] px-2.5 py-1 text-[9px] font-medium uppercase tracking-[.12em] text-cyan-200">Operations overview</span></div><p className="mt-2 text-[12px] text-slate-500">Illustrative operating data · no live records connected</p></div>
          <div className="flex flex-wrap items-center gap-2"><div className="flex rounded-lg border border-white/[0.08] bg-[#0a1421] p-1" aria-label="Select dashboard period">{(["7D", "30D", "90D"] as const).map((range) => <button key={range} onClick={() => setPeriod(range)} aria-pressed={period === range} className={`rounded-md px-3 py-1.5 text-[10px] font-medium transition ${period === range ? "bg-blue-300/[0.12] text-blue-100 shadow-sm" : "text-slate-500 hover:text-slate-200"}`}>{range}</button>)}</div><a href="#reports" className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] px-3.5 py-2 text-[10px] font-medium text-slate-300 transition hover:border-blue-300/30 hover:bg-blue-300/[0.04]"><Icon name="download" className="h-3.5 w-3.5" />Export</a></div>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          {currentMetrics.map((metric, index) => <Panel key={metric.label} className="relative overflow-hidden p-4 sm:p-5"><div className="absolute -right-8 -top-12 h-32 w-32 rounded-full opacity-[0.035] blur-2xl" style={{ backgroundColor: metric.color }} /><div className="relative flex items-start justify-between"><div><p className="text-[10px] font-medium text-slate-500">{metric.label}</p><p className="mt-3 text-[23px] font-semibold tracking-[-.04em] text-white sm:text-[26px]">{metric.value}</p><div className="mt-2 flex items-center gap-1.5 text-[9px]"><span className={`rounded px-1.5 py-0.5 font-medium ${metric.isFavorable ? "bg-emerald-300/[0.08] text-emerald-300" : metric.label === "Total expenses" ? "bg-amber-300/[0.08] text-amber-200" : "bg-rose-300/[0.08] text-rose-200"}`}>{metric.change}</span><span className="text-slate-600">{metric.caption}</span></div></div><span className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-2 text-slate-400"><Icon name={metric.icon} className="h-4 w-4" /></span></div><div className="mt-1 flex justify-end"><MiniLine values={metric.bars} color={metric.color} /></div><span className="absolute left-4 top-2 text-[8px] text-slate-700">{index === 0 ? "01" : `0${index + 1}`}</span></Panel>)}
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(280px,.85fr)]">
        <Panel id="sales" className="scroll-mt-28 p-4 sm:p-5"><PanelHeading eyebrow="Financial performance" title="Revenue & profit" aside={<span className="hidden rounded-md border border-white/[0.07] px-2 py-1 text-[9px] text-slate-500 sm:inline">USD · {period === "7D" ? "Daily" : period === "30D" ? "4-day intervals" : "Bi-weekly"}</span>} /><div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[26px] font-semibold tracking-[-.04em] text-white">{formatCurrency(revenue)}</p><p className="mt-1 text-[10px] text-slate-500">Revenue in selected sample period</p></div><p className="text-right text-[10px] text-slate-500">Net profit <span className="ml-1 font-medium text-cyan-200">{formatCurrency(profit)}</span></p></div><TrendChart period={period} /></Panel>

        <Panel id="factory-pulse" className="scroll-mt-28 p-4 sm:p-5"><div className="flex items-start justify-between"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-cyan-300">Factory Pulse</p><h2 className="mt-1.5 text-[13px] font-semibold text-white">Business health</h2></div><span className="grid h-9 w-9 place-items-center rounded-full border border-cyan-300/15 bg-cyan-300/[0.06] text-cyan-200"><Icon name="pulse" className="h-4 w-4" /></span></div><div className="mt-5 flex items-center gap-4 rounded-xl border border-white/[0.06] bg-white/[0.018] p-3"><div className="relative grid h-[66px] w-[66px] shrink-0 place-items-center rounded-full" style={{ background: "conic-gradient(#45d8ce 0deg 302deg, rgba(148,163,184,.1) 302deg 360deg)" }}><div className="grid h-[54px] w-[54px] place-items-center rounded-full bg-[#0e1a2a] text-center"><span className="text-[18px] font-semibold leading-none text-white">84</span><span className="mt-1 text-[7px] uppercase tracking-wider text-slate-500">/ 100</span></div></div><div><p className="text-[11px] font-medium text-white">Operations steady</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Based on sample financial, stock and sales indicators.</p></div></div><div className="mt-4 space-y-3">{health.map((item) => <div key={item.label}><div className="mb-1.5 flex items-center justify-between"><div className="flex items-center gap-2"><span className="text-[10px] font-medium text-slate-300">{item.label}</span><span className="text-[8px] text-slate-600">{item.status}</span></div><span className="text-[9px] text-slate-500">{item.score}</span></div><div className="h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full" style={{ width: `${item.score}%`, backgroundColor: item.color, boxShadow: `0 0 12px ${item.color}50` }} /></div><p className="mt-1 text-[9px] text-slate-600">{item.detail}</p></div>)}</div><div className="mt-4 border-t border-white/[0.06] pt-3"><p className="text-[8px] font-semibold uppercase tracking-[.13em] text-slate-600">Prioritized insight preview · rules-based sample</p><div className="mt-2 space-y-2"><div className="rounded-lg border border-amber-300/[0.12] bg-amber-300/[0.035] p-2.5"><div className="flex items-center gap-1.5 text-[9px] font-medium text-amber-100"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" />Risk · Replenishment timing</div><p className="mt-1 text-[8px] leading-4 text-slate-400">Steel sheet and 2 other SKUs are below their demo reorder points. Review supplier lead times before scheduling work.</p><p className="mt-1 text-[7px] text-slate-600">Evidence: 84 sheets on hand vs 120 minimum · sample inventory fixture</p></div><div className="rounded-lg border border-blue-300/[0.12] bg-blue-300/[0.035] p-2.5"><div className="flex items-center gap-1.5 text-[9px] font-medium text-blue-100"><span className="h-1.5 w-1.5 rounded-full bg-blue-300" />Opportunity · Order momentum</div><p className="mt-1 text-[8px] leading-4 text-slate-400">Sample fulfilled orders are up {percentageChange(orders, previous.orders)} against a previous-period fixture. Confirm capacity before committing delivery dates.</p><p className="mt-1 text-[7px] text-slate-600">Evidence: {orders.toLocaleString("en-US")} fulfilled orders in this period vs {previous.orders.toLocaleString("en-US")} in the prior sample period</p></div></div></div><p className="mt-3 text-[8px] leading-4 text-slate-600">Illustrative scores and rules only. No AI model or live business records are connected.</p></Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
        <Panel id="expenses" className="scroll-mt-28 p-4 sm:p-5"><PanelHeading eyebrow="Spend visibility" title="Expense breakdown" aside={<span className="text-[9px] text-slate-600">Selected sample period</span>} /><div className="mt-5 grid items-center gap-5 sm:grid-cols-[160px_1fr]"><div className="relative mx-auto h-36 w-36"><svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label="Illustrative expense category breakdown"><circle cx="60" cy="60" r="46" fill="none" stroke="rgba(148,163,184,.08)" strokeWidth="13" />{expenseSegments.map((category) => <circle key={category.label} cx="60" cy="60" r="46" fill="none" stroke={category.color} strokeWidth="13" strokeDasharray={`${category.dash - 2} ${289 - category.dash + 2}`} strokeDashoffset={-category.offset} strokeLinecap="round"><title>{category.label}: {formatCurrency(category.amount)}</title></circle>)}</svg><div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-[18px] font-semibold tracking-tight text-white">{formatCurrency(expenses)}</span><span className="mt-0.5 text-[8px] uppercase tracking-[.12em] text-slate-600">total spend</span></div></div><div className="space-y-3">{currentExpenseCategories.map((category) => <div key={category.label} className="flex items-center gap-2.5"><span className="h-2 w-2 rounded-sm" style={{ background: category.color }} /><span className="min-w-0 flex-1 truncate text-[10px] text-slate-400">{category.label}</span><span className="text-[10px] font-medium text-slate-300">{formatCurrency(category.amount)}</span><span className="w-7 text-right text-[9px] text-slate-600">{category.share}%</span></div>)}</div></div></Panel>

        <Panel id="inventory" className="scroll-mt-28 p-4 sm:p-5"><div className="flex items-start justify-between"><div><PanelHeading eyebrow="Stock control" title="Inventory health" /></div><span className="rounded-md border border-amber-300/15 bg-amber-300/[0.06] px-2 py-1 text-[9px] text-amber-200">3 need attention</span></div><div className="mt-4 rounded-lg border border-amber-300/[0.12] bg-amber-300/[0.035] px-3 py-2 text-[9px] leading-4 text-amber-100/75">Low-stock alerts use illustrative minimum levels. Verify before purchasing.</div><div className="mt-3 divide-y divide-white/[0.055]">{lowStockItems.map((item) => <div key={item.sku} className="flex items-center gap-3 py-3"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.urgency === "Critical" ? "bg-rose-400" : "bg-amber-300"}`} /><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-medium text-slate-200">{item.name}</p><p className="mt-1 text-[8px] text-slate-600">{item.sku} · minimum {item.minimum} {item.unit}</p></div><div className="text-right"><p className={`text-[10px] font-medium ${item.urgency === "Critical" ? "text-rose-300" : "text-amber-200"}`}>{item.current} <span className="font-normal text-slate-600">{item.unit}</span></p><p className="mt-1 text-[8px] text-slate-600">{item.urgency}</p></div></div>)}</div><a href="#products" className="mt-2 inline-flex items-center gap-1.5 text-[9px] font-medium text-blue-300 hover:text-blue-200">Review sample stock <Icon name="arrow" className="h-3 w-3" /></a></Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)]">
        <Panel id="recent-transactions" className="scroll-mt-28 overflow-hidden"><div className="flex items-center justify-between p-4 pb-3 sm:px-5 sm:pt-5"><PanelHeading eyebrow="Latest records" title="Recent transactions" /><a href="#reports" className="text-[9px] font-medium text-blue-300 hover:text-blue-200">View reports →</a></div><div className="overflow-x-auto"><table className="w-full min-w-[570px] text-left"><thead><tr className="border-y border-white/[0.055] bg-white/[0.015] text-[8px] uppercase tracking-[.12em] text-slate-600"><th className="px-5 py-2.5 font-medium">Reference</th><th className="px-3 py-2.5 font-medium">Contact</th><th className="px-3 py-2.5 font-medium">Type</th><th className="px-3 py-2.5 font-medium">Date</th><th className="px-3 py-2.5 text-right font-medium">Amount</th><th className="px-5 py-2.5 text-right font-medium">Status</th></tr></thead><tbody>{transactions.map((item) => <tr key={item.id} className="border-b border-white/[0.045] transition hover:bg-white/[0.018]"><td className="px-5 py-3 text-[10px] font-medium text-slate-300">{item.id}</td><td className="max-w-[155px] truncate px-3 py-3 text-[10px] text-slate-400">{item.name}</td><td className="px-3 py-3 text-[9px] text-slate-500">{item.type}</td><td className="px-3 py-3 text-[9px] text-slate-600">{item.date}</td><td className={`px-3 py-3 text-right text-[10px] font-medium ${item.amount > 0 ? "text-slate-200" : "text-slate-400"}`}>{formatCurrency(item.amount)}</td><td className="px-5 py-3 text-right"><span className="rounded-full border border-white/[0.07] bg-white/[0.025] px-2 py-1 text-[8px] text-slate-400">{item.status}</span></td></tr>)}</tbody></table></div><p className="px-5 py-2.5 text-[8px] text-slate-700">Sample transactions · no live records are available</p></Panel>

        <Panel className="p-4 sm:p-5"><PanelHeading eyebrow="Team operations" title="Recent activity" aside={<span className="flex items-center gap-1.5 text-[8px] text-slate-600"><span className="h-1.5 w-1.5 rounded-full bg-slate-600" />Preview feed</span>} /><div className="mt-3 divide-y divide-white/[0.055]">{activity.map((item) => <div key={item.title} className="flex gap-3 py-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[9px] font-medium ${item.tint === "blue" ? "border-blue-300/15 bg-blue-300/[0.07] text-blue-200" : item.tint === "cyan" ? "border-cyan-300/15 bg-cyan-300/[0.06] text-cyan-200" : "border-violet-300/15 bg-violet-300/[0.06] text-violet-200"}`}>{item.initials}</span><div className="min-w-0 flex-1"><p className="text-[10px] leading-4 text-slate-300"><span className="font-medium text-white">{item.title}</span> {item.event}</p><p className="mt-1 truncate text-[9px] text-slate-600">{item.detail}</p></div><span className="whitespace-nowrap pt-0.5 text-[8px] text-slate-600">{item.time}</span></div>)}</div><p className="mt-2 border-t border-white/[0.055] pt-3 text-[8px] text-slate-700">Illustrative team activity · not connected to a live system</p></Panel>
      </div>

      <section id="ai-command-center" className="mt-4 scroll-mt-28 overflow-hidden rounded-2xl border border-blue-300/[0.14] bg-[radial-gradient(ellipse_at_top_right,rgba(24,117,190,.12),transparent_50%),linear-gradient(120deg,#0d1928,#0a1421_55%,#0c1b2a)] p-5 shadow-[0_18px_45px_rgba(0,0,0,.18)] sm:p-6">
        <div className="grid gap-6 lg:grid-cols-[.82fr_1.18fr] lg:items-center"><div><div className="inline-flex items-center gap-2 rounded-full border border-blue-300/15 bg-blue-300/[0.06] px-2.5 py-1.5 text-[8px] font-semibold uppercase tracking-[.14em] text-blue-200"><Icon name="spark" className="h-3 w-3" />AI Command Center <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[7px] text-slate-400">PREVIEW</span></div><h2 className="mt-3 text-[19px] font-semibold tracking-tight text-white">Ask better questions.<br /><span className="text-blue-200">When your data is ready.</span></h2><p className="mt-2 max-w-md text-[10px] leading-5 text-slate-400">A natural-language interface is on the roadmap. It will use verified, organization-scoped data and explain the figures behind every answer.</p><div className="mt-4 flex items-center gap-2 text-[9px] text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" />Live business data not enabled <span className="text-slate-700">·</span> No AI request will be sent</div></div><div><form onSubmit={(event) => { event.preventDefault(); setAiNotice(prompt.trim() ? "Your question was not sent. Add business-data queries and configure an LLM provider to enable verified answers." : "Enter a question to create a local draft."); }} className="rounded-xl border border-white/[0.09] bg-[#07111e]/75 p-2 shadow-inner"><label htmlFor="ai-prompt" className="sr-only">Draft a business question</label><textarea id="ai-prompt" value={prompt} onChange={(event) => { setPrompt(event.target.value); setAiNotice(""); }} maxLength={500} placeholder="e.g. Which materials are driving our cost increases?" className="min-h-[74px] w-full resize-y bg-transparent px-3 py-2 text-[11px] leading-5 text-slate-200 outline-none placeholder:text-slate-600" /><div className="flex items-center justify-between border-t border-white/[0.06] px-2 pt-2"><span className="text-[8px] text-slate-600">Draft only · max 500 characters</span><button type="submit" className="inline-flex items-center gap-2 rounded-lg border border-blue-300/20 bg-blue-300/[0.1] px-3 py-2 text-[9px] font-medium text-blue-100 transition hover:bg-blue-300/[0.16]">Check availability <Icon name="arrow" className="h-3 w-3" /></button></div></form>{aiNotice && <p role="status" className="mt-2 text-[9px] leading-4 text-amber-100/75">{aiNotice}</p>}<div className="mt-3 flex flex-wrap gap-2">{["How is inventory health measured?", "What can the assistant analyze?"].map((suggestion) => <button key={suggestion} onClick={() => { setPrompt(suggestion); setAiNotice("This is a local prompt draft; no AI request will be sent."); }} className="rounded-full border border-white/[0.07] px-2.5 py-1.5 text-[8px] text-slate-500 transition hover:border-blue-300/20 hover:text-blue-100">{suggestion}</button>)}</div></div></div>
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(280px,.85fr)]">
        <Panel className="p-4 sm:p-5"><PanelHeading eyebrow="Directory preview" title="Business records" /><div className="mt-4 grid gap-4 md:grid-cols-3">{(Object.keys(directory) as (keyof typeof directory)[]).map((group) => <div key={group} id={group.toLowerCase()} className="scroll-mt-28"><p className="mb-2 text-[9px] font-semibold uppercase tracking-[.12em] text-blue-200">{group}</p><div className="space-y-1.5">{directory[group].slice(0, 3).map((entry, index) => <div key={entry} className="flex min-w-0 items-center gap-2 rounded-md border border-white/[0.05] bg-white/[0.012] px-2.5 py-2"><span className="text-[8px] text-slate-600">0{index + 1}</span><span className="truncate text-[9px] text-slate-400">{entry}</span></div>)}</div></div>)}</div><p className="mt-3 text-[8px] text-slate-700">Sample directory entries · management is not connected yet</p></Panel>

        <Panel id="analytics" className="scroll-mt-28 p-4 sm:p-5"><PanelHeading eyebrow="Operating signals" title="Performance snapshot" /><div className="mt-4 space-y-4">{[{ label: "Profit margin", value: profitMargin, note: "Sample profit ÷ revenue", progress: Math.round(profit / revenue * 100), color: "#3dd6cf" }, { label: "Expense to revenue", value: expenseRatio, note: "Sample expenses ÷ revenue", progress: Math.round(expenses / revenue * 100), color: "#9b8af5" }, { label: "Order fulfillment", value: "94.6%", note: "Sample completion rate", progress: 95, color: "#63b2ff" }].map((item) => <div key={item.label}><div className="flex items-baseline justify-between"><span className="text-[10px] text-slate-400">{item.label}</span><span className="text-[14px] font-semibold tracking-tight text-white">{item.value}</span></div><div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.055]"><div className="h-full rounded-full" style={{ width: `${item.progress}%`, background: item.color }} /></div><p className="mt-1 text-[8px] text-slate-700">{item.note} · illustrative figures</p></div>)}</div></Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Panel id="reports" className="scroll-mt-28 flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5"><div><PanelHeading eyebrow="Exports" title="Reports & data" /><p className="mt-2 text-[9px] leading-4 text-slate-500">Download a clearly labeled CSV preview. Report scheduling and live exports will follow database connection.</p>{reportMessage && <p role="status" className="mt-2 text-[9px] text-cyan-200">{reportMessage}</p>}</div><button onClick={exportDemoReport} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-blue-300/20 bg-blue-300/[0.08] px-4 py-2.5 text-[10px] font-medium text-blue-100 transition hover:bg-blue-300/[0.14]"><Icon name="download" className="h-3.5 w-3.5" />Download sample CSV</button></Panel>
        <Panel id="settings" className="scroll-mt-28 p-4 sm:p-5"><PanelHeading eyebrow="Workspace controls" title="Settings preview" /><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] text-slate-300">Workspace currency</p><p className="mt-1 text-[8px] text-slate-600">Display-only preview setting</p></div><select aria-label="Sample workspace currency" defaultValue="USD" className="rounded-lg border border-white/[0.08] bg-[#0a1421] px-3 py-2 text-[10px] text-slate-300 outline-none"><option value="USD">USD · US Dollar</option><option value="EUR">EUR · Euro</option><option value="GBP">GBP · Pound Sterling</option></select></div><div className="mt-4 flex items-center gap-2 border-t border-white/[0.05] pt-3 text-[8px] text-slate-600"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" />Preferences are not saved while using sample data</div></Panel>
      </div>
      <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-4 text-[8px] text-slate-700"><span>Factory Manager AI · Industrial Intelligence X</span><span>Sample dashboard · no financial figures are live</span></footer>
    </div>
  );
}
