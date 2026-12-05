import { Prisma } from "@/generated/prisma/client";

const D = Prisma.Decimal;
const four = (value: Prisma.Decimal) => value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
const clampUnit = (value: Prisma.Decimal) => value.lt(0) ? new D(0) : value.gt(1) ? new D(1) : value;

export type ProjectionPoint = { step: number; value: Prisma.Decimal; lower: Prisma.Decimal; upper: Prisma.Decimal; weeklyRate: Prisma.Decimal; weeklyLower: Prisma.Decimal; weeklyUpper: Prisma.Decimal };
export type Projection = { points: ProjectionPoint[]; total: Prisma.Decimal; lowerTotal: Prisma.Decimal; upperTotal: Prisma.Decimal; confidence: Prisma.Decimal; sampleSize: number };

export function predictsShortage(onHand: Prisma.Decimal, upperDemand: Prisma.Decimal) {
  return upperDemand.gt(onHand);
}

/** ForecastSnapshot numeric columns are DECIMAL(19,4), with 15 integer digits. */
export function fitsForecastDecimal(value: Prisma.Decimal) {
  return value.abs().lt("1000000000000000");
}

export function warehouseStockKey(productId: string, warehouseId: string) {
  return `${productId}:${warehouseId}`;
}

export function shouldForecastShortage(isActive: boolean, warehouseId: string | null) {
  return isActive && warehouseId !== null;
}

/** OLS linear trend over equally spaced weekly totals, with widening MAE-based bands. */
export function projectWeeklyTrend(values: readonly Prisma.Decimal[], activeWeeks: number, horizonWeeks: number, allowNegative = false, finalWeekDays = 7): Projection | null {
  if (values.length < 12 || activeWeeks < 4 || horizonWeeks < 1 || horizonWeeks > 13 || finalWeekDays < 1 || finalWeekDays > 7) return null;
  const n = new D(values.length);
  const xs = values.map((_, i) => new D(i));
  const sumX = xs.reduce((sum, value) => sum.add(value), new D(0));
  const sumY = values.reduce((sum, value) => sum.add(value), new D(0));
  const sumXX = xs.reduce((sum, value) => sum.add(value.mul(value)), new D(0));
  const sumXY = values.reduce((sum, value, i) => sum.add(value.mul(xs[i]!)), new D(0));
  const denominator = n.mul(sumXX).sub(sumX.mul(sumX));
  if (denominator.isZero()) return null;
  const slope = n.mul(sumXY).sub(sumX.mul(sumY)).div(denominator);
  const intercept = sumY.sub(slope.mul(sumX)).div(n);
  const fitted = values.map((_, i) => intercept.add(slope.mul(i)));
  const mae = values.reduce((sum, value, i) => sum.add(value.sub(fitted[i]!).abs()), new D(0)).div(n);
  const meanAbsolute = values.reduce((sum, value) => sum.add(value.abs()), new D(0)).div(n);
  const fit = meanAbsolute.isZero() ? new D(0) : clampUnit(new D(1).sub(mae.div(meanAbsolute.mul(2))));
  const coverage = clampUnit(new D(activeWeeks).div(12));
  const confidence = four(clampUnit(coverage.mul(fit)));
  const points: ProjectionPoint[] = [];
  for (let step = 1; step <= horizonWeeks; step++) {
    const fraction = step === horizonWeeks ? new D(finalWeekDays).div(7) : new D(1);
    const weeklyEstimate = intercept.add(slope.mul(values.length - 1 + step));
    const weeklyRadius = mae.mul("1.28").mul(new D(1).add(new D(step).div(6)));
    const estimate = weeklyEstimate.mul(fraction);
    const radius = weeklyRadius.mul(fraction);
    const clamp = (value: Prisma.Decimal) => allowNegative || value.gte(0) ? four(value) : new D(0);
    points.push({ step, value: clamp(estimate), lower: clamp(estimate.sub(radius)), upper: clamp(estimate.add(radius)), weeklyRate: clamp(weeklyEstimate), weeklyLower: clamp(weeklyEstimate.sub(weeklyRadius)), weeklyUpper: clamp(weeklyEstimate.add(weeklyRadius)) });
  }
  return {
    points,
    total: four(points.reduce((sum, point) => sum.add(point.value), new D(0))),
    lowerTotal: four(points.reduce((sum, point) => sum.add(point.lower), new D(0))),
    upperTotal: four(points.reduce((sum, point) => sum.add(point.upper), new D(0))),
    confidence,
    sampleSize: values.length,
  };
}

export function mondayUtc(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const offset = (day.getUTCDay() + 6) % 7;
  day.setUTCDate(day.getUTCDate() - offset);
  return day;
}

export function buildWeeklyBuckets<T>(rows: readonly T[], windowStart: Date, windowEnd: Date, occurredAt: (row: T) => Date, value: (row: T) => Prisma.Decimal) {
  const starts: Date[] = [];
  const end = mondayUtc(windowEnd);
  for (let cursor = new Date(windowStart); cursor < end; cursor = new Date(cursor.getTime() + 7 * 86_400_000)) starts.push(new Date(cursor));
  const buckets = starts.map(() => new D(0));
  const observedWeeks = new Set<number>();
  const index = new Map(starts.map((start, i) => [start.toISOString(), i]));
  const evidence = new Set<string>();
  for (const row of rows) {
    const date = occurredAt(row);
    const bucket = index.get(mondayUtc(date).toISOString());
    if (bucket === undefined) continue;
    buckets[bucket] = buckets[bucket]!.add(value(row));
    observedWeeks.add(bucket);
    const maybeEvidence = row as T & { eventId?: string | null };
    if (maybeEvidence.eventId) evidence.add(maybeEvidence.eventId);
  }
  return { starts, values: buckets, activeWeeks: observedWeeks.size, evidenceEventIds: [...evidence].slice(0, 100) };
}
