export default function ForecastingLoading() {
  return <div className="mx-auto max-w-[1500px] space-y-5 px-4 pb-12 pt-8 sm:px-6 lg:px-9" aria-label="Loading forecasts">
    <div className="h-10 w-72 animate-pulse rounded-lg bg-white/[.06]" />
    <div className="h-20 animate-pulse rounded-2xl bg-white/[.04]" />
    <div className="grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((item) => <div key={item} className="h-72 animate-pulse rounded-2xl bg-white/[.04]" />)}</div>
  </div>;
}
