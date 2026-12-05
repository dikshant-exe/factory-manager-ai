"use client";

export default function Error({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <div className="mx-auto max-w-3xl px-4 py-20 text-center"><p className="text-[10px] uppercase tracking-[.18em] text-rose-200">Perception unavailable</p><h1 className="mt-3 text-2xl font-semibold text-white">We could not load the event stream.</h1><p className="mt-2 text-sm text-slate-400">Your business records remain unchanged. Try loading this view again.</p><button onClick={() => retry()} className="mt-6 rounded-lg border border-blue-300/20 bg-blue-300/[.08] px-4 py-2 text-xs text-blue-100">Retry loading</button></div>;
}
