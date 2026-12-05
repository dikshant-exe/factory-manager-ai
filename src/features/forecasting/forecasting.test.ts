import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@/generated/prisma/client";
import { forecastHorizonSchema } from "@/features/forecasting/schemas";
import { buildWeeklyBuckets, fitsForecastDecimal, mondayUtc, predictsShortage, projectWeeklyTrend, shouldForecastShortage, warehouseStockKey } from "@/features/forecasting/statistics";

const D = Prisma.Decimal;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("OLS forecasts are deterministic and project a supported linear trend", () => {
  const values = Array.from({ length: 26 }, (_, index) => new D(index + 1));
  const projected = projectWeeklyTrend(values, 26, 4);
  assert.ok(projected);
  assert.deepEqual(projected.points.map((item) => item.value.toFixed(4)), ["27.0000", "28.0000", "29.0000", "30.0000"]);
  assert.equal(projected.total.toFixed(4), "114.0000");
  assert.equal(projected.confidence.toFixed(4), "1.0000");
});

test("non-week-aligned horizons prorate the final partial week with Decimal math", () => {
  const values = Array.from({ length: 26 }, (_, index) => new D(index + 1));
  const projected = projectWeeklyTrend(values, 26, 5, false, 2);
  assert.ok(projected);
  assert.equal(projected.points.at(-1)?.value.toFixed(4), "8.8571");
  assert.equal(projected.total.toFixed(4), "122.8571");
});

test("decimal inputs stay exact across a prorated financial projection", () => {
  const projected = projectWeeklyTrend(Array.from({ length: 26 }, () => new D("0.1")), 26, 5, false, 2);
  assert.equal(projected?.total.toFixed(4), "0.4286");
});

test("forecasts refuse insufficient weekly history instead of filling an estimate", () => {
  assert.equal(projectWeeklyTrend(Array.from({ length: 11 }, () => new D(100)), 11, 4), null);
  assert.equal(projectWeeklyTrend(Array.from({ length: 26 }, () => new D(0)), 3, 4), null);
  assert.equal(projectWeeklyTrend(Array.from({ length: 26 }, () => new D(100)), 4, 0), null);
});

test("uncertainty grows with lead time and demand outputs cannot predict negative quantities", () => {
  const noisy = Array.from({ length: 26 }, (_, index) => new D(index % 2 ? 12 : 8));
  const near = projectWeeklyTrend(noisy, 20, 1);
  const farther = projectWeeklyTrend(noisy, 20, 8);
  assert.ok(near && farther);
  assert.ok(farther.points.at(-1)!.upper.sub(farther.points.at(-1)!.lower).gt(near.points[0]!.upper.sub(near.points[0]!.lower)));
  const falling = projectWeeklyTrend(Array.from({ length: 26 }, (_, index) => new D(30 - index * 2)), 26, 8);
  assert.ok(falling);
  assert.ok(falling.points.every((point) => point.value.gte(0) && point.lower.gte(0)));
});

test("cash movement may be negative while demand model clamps at zero", () => {
  const outflow = Array.from({ length: 26 }, () => new D(-25));
  const net = projectWeeklyTrend(outflow, 26, 3, true);
  const demand = projectWeeklyTrend(outflow, 26, 3, false);
  assert.equal(net?.total.toFixed(4), "-75.0000");
  assert.equal(demand?.total.toFixed(4), "0.0000");
});

test("shortage warnings compare stock with the conservative demand band", () => {
  assert.equal(predictsShortage(new D("14.9"), new D("15")), true);
  assert.equal(predictsShortage(new D("15"), new D("15")), false);
});

test("weekly-equivalent chart rates do not make a prorated final period look like a demand collapse", () => {
  const projected = projectWeeklyTrend(Array.from({ length: 26 }, () => new D("0.1")), 26, 5, false, 2);
  assert.ok(projected);
  assert.equal(projected.points.at(-1)!.value.toFixed(4), "0.0286");
  assert.equal(projected.points.at(-1)!.weeklyRate.toFixed(4), "0.1000");
});

test("warehouse stock dimensions stay separate and shortage eligibility excludes unassigned and archived products", () => {
  const productId = uuid(10);
  const stocks = new Map([[warehouseStockKey(productId, uuid(11)), new D(0)], [warehouseStockKey(productId, uuid(12)), new D(50)]]);
  assert.equal(stocks.get(warehouseStockKey(productId, uuid(11)))?.toFixed(0), "0");
  assert.equal(stocks.get(warehouseStockKey(productId, uuid(12)))?.toFixed(0), "50");
  assert.equal(shouldForecastShortage(true, uuid(11)), true);
  assert.equal(shouldForecastShortage(true, null), false);
  assert.equal(shouldForecastShortage(false, uuid(11)), false);
});

test("forecast snapshot Decimal columns reject values at or above DECIMAL(19,4) capacity", () => {
  assert.equal(fitsForecastDecimal(new D("999999999999999.9999")), true);
  assert.equal(fitsForecastDecimal(new D("1000000000000000")), false);
  assert.equal(fitsForecastDecimal(new D("-1000000000000000")), false);
});

test("weekly aggregation aligns to UTC Monday and retains linked event evidence", () => {
  const start = new Date("2026-01-05T00:00:00.000Z");
  const end = new Date("2026-04-06T00:00:00.000Z");
  const result = buildWeeklyBuckets([
    { date: new Date("2026-01-06T15:00:00.000Z"), amount: new D("1.25"), eventId: uuid(1) },
    { date: new Date("2026-01-11T22:00:00.000Z"), amount: new D("0.75"), eventId: uuid(2) },
    { date: new Date("2025-12-29T00:00:00.000Z"), amount: new D("900"), eventId: uuid(3) },
  ], start, end, (row) => row.date, (row) => row.amount);
  assert.equal(result.starts.length, 13);
  assert.equal(result.values[0]?.toFixed(4), "2.0000");
  assert.deepEqual(result.evidenceEventIds, [uuid(1), uuid(2)]);
  assert.equal(mondayUtc(new Date("2026-01-11T22:00:00.000Z")).toISOString(), start.toISOString());
});

test("only supported forecast horizons are accepted", () => {
  assert.equal(forecastHorizonSchema.parse("30"), 30);
  assert.equal(forecastHorizonSchema.safeParse("45").success, false);
});
