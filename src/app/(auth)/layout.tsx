import Link from "next/link";

function FactoryMark() {
  return (
    <span className="grid h-10 w-10 place-items-center rounded-xl border border-blue-300/25 bg-blue-300/[0.08] text-blue-200">
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
        <path d="M4 19V9l4 2V7l4 2V4h4v7l4-2v10H4Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M9 19v-4h3v4m3-8h2m-2 3h2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-10 sm:px-8">
      <div className="pointer-events-none absolute -left-48 -top-40 h-[34rem] w-[34rem] rounded-full bg-blue-500/[0.08] blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-64 -right-40 h-[38rem] w-[38rem] rounded-full bg-cyan-500/[0.045] blur-[140px]" />
      <div className="relative w-full max-w-6xl">
        <header className="mb-8 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <FactoryMark />
            <span className="text-sm font-semibold tracking-tight text-white">Factory Manager <span className="text-blue-300">AI</span></span>
          </Link>
          <Link href="/" className="text-xs text-slate-500 transition hover:text-slate-200">Back to overview</Link>
        </header>
        <div className="grid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b1523]/90 shadow-2xl shadow-black/30 lg:grid-cols-[1fr_0.86fr]">
          <section className="relative hidden min-h-[580px] flex-col justify-between overflow-hidden border-r border-white/[0.07] bg-[#0d1929] p-10 lg:flex xl:p-14">
            <div className="absolute -right-32 top-16 h-80 w-80 rounded-full border border-blue-300/[0.07]" />
            <div className="absolute -right-20 top-28 h-56 w-56 rounded-full border border-blue-300/[0.08]" />
            <div className="relative">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-300/15 bg-blue-300/[0.06] px-3 py-1.5 text-[11px] text-blue-200"><span className="h-1.5 w-1.5 rounded-full bg-blue-300" />Your operation, in focus</div>
              <h1 className="mt-8 max-w-lg text-4xl font-semibold leading-tight tracking-[-0.04em] text-white">Clarity for the people who keep things moving.</h1>
              <p className="mt-5 max-w-md text-sm leading-7 text-slate-400">A connected workspace for production, inventory, and the business decisions behind every shift.</p>
            </div>
            <div className="relative space-y-4 text-sm text-slate-400">
              {["One view of your business", "Inventory with context", "Decisions grounded in your data"].map((item) => (
                <p key={item} className="flex items-center gap-3"><span className="grid h-5 w-5 place-items-center rounded-full border border-blue-300/25 text-[10px] text-blue-200">✓</span>{item}</p>
              ))}
            </div>
            <p className="relative text-[11px] text-slate-600">Designed for growing manufacturers</p>
          </section>
          <section className="flex min-h-[520px] items-center justify-center p-6 sm:p-10 lg:p-12">
            <div className="w-full max-w-sm">{children}</div>
          </section>
        </div>
        <footer className="mt-5 flex justify-between text-[10px] text-slate-600"><span>Factory Manager AI</span><span>Secure workspace access</span></footer>
      </div>
    </main>
  );
}
