import Link from "next/link";
import { notFound } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { getCrossDepartmentContext } from "@/features/perception/server/queries";
import { sourceRecordHref } from "@/features/perception/components/perception-screen";

function serialize(_key: string, value: unknown) {
  if (value instanceof Prisma.Decimal) return value.toString();
  if (value instanceof Date) return value.toISOString();
  return value;
}

export default async function PerceptionEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getCrossDepartmentContext(id);
  if (!context) notFound();
  const event = context.event;
  return <div className="mx-auto max-w-5xl space-y-5 px-4 pb-12 pt-8 sm:px-6 lg:px-9"><Link href="/perception" className="text-[10px] text-blue-200">← Perception Engine</Link><header className="rounded-2xl border border-white/[.075] bg-gradient-to-br from-[#101c2c] to-[#0b1522] p-5 sm:p-7"><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-cyan-200">{event.eventType.replaceAll("_", " ")}</p><h1 className="mt-2 text-2xl font-semibold text-white">Source evidence</h1><p className="mt-2 text-xs text-slate-500">Recorded {new Intl.DateTimeFormat("en", { dateStyle: "full", timeStyle: "medium" }).format(event.createdAt)} · {event.sourceEntityType} · {event.id}</p><Link href={sourceRecordHref(event.sourceEntityType, event.sourceEntityId)} className="mt-4 inline-flex rounded-lg border border-blue-300/20 px-3 py-2 text-[10px] text-blue-100">Open source record ↗</Link></header><section className="rounded-2xl border border-white/[.075] bg-[#0e1927] p-5"><h2 className="text-sm font-semibold text-white">Cross-department context</h2><p className="mt-1 text-[10px] text-slate-500">Resolved from current records in your organization. Missing or archived records remain represented by the immutable event payload.</p><pre className="mt-4 max-h-[560px] overflow-auto rounded-lg border border-white/[.05] bg-black/20 p-4 text-[10px] leading-5 text-slate-300">{JSON.stringify(context, serialize, 2)}</pre></section></div>;
}
