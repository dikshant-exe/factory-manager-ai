const features = [
  { number: "01", title: "See the whole operation", text: "Bring sales, costs, and stock into one clear view, so you can spot what needs attention." },
  { number: "02", title: "Know what is on hand", text: "Follow raw materials and inventory as they move through your business." },
  { number: "03", title: "Make decisions with context", text: "Turn day-to-day business data into practical answers for the next shift and beyond." },
];

function Mark() {
  return <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-lg border border-blue-400/30 bg-blue-400/10 text-blue-300"><svg viewBox="0 0 24 24" fill="none" className="h-5 w-5"><path d="M4 19V9l4 2V7l4 2V4h4v7l4-2v10H4Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M9 19v-4h3v4m3-8h2m-2 3h2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg></span>;
}

function DashboardPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[550px]">
      <div className="absolute -inset-8 rounded-full bg-blue-500/10 blur-3xl" />
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d1929] shadow-2xl shadow-black/40">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3"><Mark /><div><p className="text-sm font-semibold">Operations overview</p><p className="mt-0.5 text-[11px] text-slate-500">Monday, October 21</p></div></div>
          <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-2.5 py-1 text-[10px] text-emerald-300">● All systems steady</span>
        </div>
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          {[ ["Net sales", "$48,290", "+12.8%"], ["Orders", "184", "+8.2%"], ["Materials", "76%", "In stock"], ["Operating costs", "$12,640", "On track"] ].map(([label, value, note]) => <div key={label} className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-2 text-lg font-semibold tracking-tight">{value}</p><p className="mt-1 text-[10px] text-blue-300">{note}</p></div>)}
        </div>
        <div className="grid gap-3 px-4 pb-4 sm:grid-cols-[1.6fr_1fr]">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
            <div className="flex items-start justify-between"><div><p className="text-xs font-medium">Sales performance</p><p className="mt-1 text-[10px] text-slate-500">Weekly overview</p></div><span className="text-[10px] text-slate-500">This week⌄</span></div>
            <div className="mt-4 flex h-28 items-end gap-2 border-b border-l border-white/[0.08] px-2 pb-0">
              {[38, 56, 45, 73, 59, 88, 68, 96, 72, 83, 63, 100, 77, 90].map((height, i) => <div key={i} style={{ height: `${height}%` }} className={`w-full rounded-t-sm ${i === 11 ? "bg-blue-400" : "bg-blue-400/25"}`} />)}
            </div>
            <div className="mt-2 flex justify-between text-[9px] text-slate-600"><span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span></div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
            <div className="flex items-center justify-between"><p className="text-xs font-medium">Stock watch</p><span className="text-[10px] text-blue-300">View all →</span></div>
            {[ ["Steel coil", "Low stock", "bg-amber-400"], ["Polymer resin", "Healthy", "bg-emerald-400"], ["Fasteners", "Healthy", "bg-emerald-400"] ].map(([name, status, color]) => <div key={name} className="mt-4 flex items-center justify-between border-b border-white/[0.06] pb-3 last:border-0 last:pb-0"><div><p className="text-[10px] text-slate-300">{name}</p><p className="mt-1 text-[9px] text-slate-600">Raw material</p></div><span className="flex items-center gap-1.5 text-[9px] text-slate-400"><i className={`h-1.5 w-1.5 rounded-full ${color}`} />{status}</span></div>)}
          </div>
        </div>
        <div className="border-t border-white/[0.07] px-5 py-3 text-[10px] text-slate-600">Illustrative preview · Your data stays yours</div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen overflow-hidden">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-10">
        <a href="#top" className="flex items-center gap-3"><Mark /><span className="text-sm font-semibold tracking-tight">Factory Manager <span className="text-blue-300">AI</span></span></a>
        <nav className="hidden items-center gap-8 text-xs text-slate-400 sm:flex"><a href="#features" className="transition hover:text-white">Features</a><a href="#approach" className="transition hover:text-white">Our approach</a></nav>
        <div className="flex items-center gap-3"><a href="/login" className="hidden px-2 py-2 text-xs font-medium text-slate-300 transition hover:text-white sm:block">Sign in</a><a href="/register" className="rounded-lg border border-blue-300/20 bg-blue-300/[0.08] px-4 py-2 text-xs font-medium text-blue-100 transition hover:border-blue-300/40 hover:bg-blue-300/[0.13]">Create workspace <span className="ml-1 text-blue-300">↗</span></a></div>
      </header>

      <section id="top" className="relative mx-auto grid max-w-7xl items-center gap-14 px-6 pb-24 pt-14 lg:grid-cols-[0.92fr_1.08fr] lg:px-10 lg:pb-32 lg:pt-24">
        <div className="absolute left-0 top-0 -z-10 h-[500px] w-[500px] rounded-full bg-blue-500/[0.035] blur-3xl" />
        <div>
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-blue-300/15 bg-blue-300/[0.06] px-3 py-1.5 text-[11px] text-blue-200"><span className="h-1.5 w-1.5 rounded-full bg-blue-300" />Business intelligence, built for the factory floor</div>
          <h1 className="max-w-xl text-4xl font-semibold leading-[1.1] tracking-[-0.045em] text-white sm:text-5xl lg:text-[58px]">Run your factory with <span className="text-blue-300">more clarity.</span></h1>
          <p className="mt-6 max-w-lg text-sm leading-7 text-slate-400 sm:text-base">A simpler way to understand the numbers behind your operation. Bring sales, spending, and materials together to make the next decision with confidence.</p>
          <div className="mt-8 flex flex-wrap items-center gap-4"><a href="#features" className="rounded-lg bg-blue-400 px-5 py-3 text-xs font-semibold text-[#07111e] shadow-lg shadow-blue-500/15 transition hover:bg-blue-300">Explore what’s possible <span className="ml-2">→</span></a><span className="text-[11px] text-slate-500">Designed for growing manufacturers</span></div>
          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-[11px] text-slate-500"><span>✓ Operations at a glance</span><span>✓ Inventory awareness</span><span>✓ Practical insights</span></div>
        </div>
        <DashboardPreview />
      </section>

      <section id="features" className="border-y border-white/[0.07] bg-[#0b1523]">
        <div className="mx-auto max-w-7xl px-6 py-20 lg:px-10 lg:py-24">
          <div className="max-w-xl"><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-300">One connected picture</p><h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">The details that keep work moving.</h2><p className="mt-4 text-sm leading-6 text-slate-400">Factory management shouldn’t mean piecing together yesterday’s spreadsheets. Get a shared view of the essentials.</p></div>
          <div className="mt-12 grid gap-4 md:grid-cols-3">{features.map((feature) => <article key={feature.number} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-6 transition hover:border-blue-300/25"><p className="text-xs font-medium text-blue-300">{feature.number}</p><h3 className="mt-5 text-base font-semibold">{feature.title}</h3><p className="mt-3 text-sm leading-6 text-slate-400">{feature.text}</p></article>)}</div>
        </div>
      </section>

      <section id="approach" className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-6 py-16 sm:flex-row sm:items-center lg:px-10"><div><p className="text-lg font-medium">Built around how your business runs.</p><p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">A focused workspace for the people who keep production, purchasing, and the business moving.</p></div><a href="#top" className="shrink-0 text-xs font-medium text-blue-300 transition hover:text-blue-200">Back to top ↑</a></section>

      <footer className="border-t border-white/[0.07]"><div className="mx-auto flex max-w-7xl flex-col gap-3 px-6 py-6 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between lg:px-10"><a href="#top" className="flex items-center gap-2 text-slate-300"><Mark />Factory Manager AI</a><span>Clearer decisions for the work that makes things.</span><span>© {new Date().getFullYear()} Factory Manager AI</span></div></footer>
    </main>
  );
}
