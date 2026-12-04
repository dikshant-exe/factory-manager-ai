"use client";

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl border border-rose-300/15 bg-rose-300/[0.06] text-lg text-rose-200">!</span>
      <h1 className="mt-5 text-xl font-semibold tracking-tight text-white">Workspace couldn’t load</h1>
      <p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">The workspace may be temporarily unavailable. Try again, or return later.</p>
      <button onClick={() => reset()} className="mt-5 rounded-lg border border-blue-300/20 bg-blue-300/[0.08] px-4 py-2.5 text-xs font-medium text-blue-100 transition hover:bg-blue-300/[0.14]">Try again</button>
    </div>
  );
}
