function Block({ className = "" }: { className?: string }) { return <div className={`animate-pulse rounded-xl bg-white/[.045] ${className}`} />; }

export default function OperationsLoading() {
  return <div aria-label="Loading workspace" className="mx-auto max-w-[1500px] space-y-4 px-4 py-7 sm:px-6 lg:px-9">
    <Block className="h-3 w-28" /><Block className="h-9 w-56" /><Block className="h-4 w-80 max-w-full" />
    <div className="grid gap-4 lg:grid-cols-[minmax(280px,.7fr)_minmax(0,1.3fr)]"><Block className="h-72" /><Block className="h-72" /></div>
    <Block className="h-80" />
  </div>;
}
