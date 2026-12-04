"use client";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#070f1b] px-6 text-center text-slate-100">
      <div className="max-w-md">
        <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-blue-300">Factory Manager AI</p>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">This page couldn’t load</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">A temporary service issue prevented this page from opening. Please try again.</p>
        <button onClick={() => reset()} className="mt-5 rounded-lg border border-blue-300/20 bg-blue-300/[0.08] px-4 py-2.5 text-xs font-medium text-blue-100 transition hover:bg-blue-300/[0.14]">Try again</button>
      </div>
    </main>
  );
}
