function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-white/[0.045] ${className}`} />;
}

export default function DashboardLoading() {
  return (
    <div aria-label="Loading dashboard" className="mx-auto max-w-[1600px] px-4 py-8 sm:px-6 lg:px-9">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-4 h-9 w-64" />
      <Skeleton className="mt-3 h-3 w-52" />
      <div className="mt-7 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-32" />)}</div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.8fr_.85fr]"><Skeleton className="h-[390px]" /><Skeleton className="h-[390px]" /></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
    </div>
  );
}
