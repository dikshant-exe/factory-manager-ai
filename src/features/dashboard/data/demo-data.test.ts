import assert from "node:assert/strict";
import test from "node:test";
import {
  expenseCategories,
  orderCounts,
  percentageChange,
  revenueSeries,
  summarizePeriod,
  type Period,
} from "@/features/dashboard/data/demo-data";

test("period summaries reconcile to their chart and order fixtures", () => {
  const periods: Period[] = ["7D", "30D", "90D"];
  const expectedChanges: Record<Period, { revenue: string; expenses: string; profit: string; orders: string }> = {
    "7D": { revenue: "+7.9%", expenses: "+5.5%", profit: "+12.4%", orders: "+8.1%" },
    "30D": { revenue: "+3.5%", expenses: "+1.6%", profit: "+6.9%", orders: "+8.3%" },
    "90D": { revenue: "+6.1%", expenses: "+5.4%", profit: "+7.3%", orders: "+7.2%" },
  };

  for (const period of periods) {
    const summary = summarizePeriod(period);
    const revenue = revenueSeries[period].reduce((sum, point) => sum + point.revenue, 0);
    const profit = revenueSeries[period].reduce((sum, point) => sum + point.profit, 0);
    const orders = orderCounts[period].reduce((sum, count) => sum + count, 0);

    assert.equal(summary.revenue, revenue, `${period} revenue matches its chart`);
    assert.equal(summary.profit, profit, `${period} profit matches its chart`);
    assert.equal(summary.expenses + summary.profit, summary.revenue, `${period} revenue reconciles`);
    assert.equal(summary.orders, orders, `${period} order KPI matches its sparkline`);
    assert.deepEqual({
      revenue: percentageChange(summary.revenue, summary.previous.revenue),
      expenses: percentageChange(summary.expenses, summary.previous.expenses),
      profit: percentageChange(summary.profit, summary.previous.profit),
      orders: percentageChange(summary.orders, summary.previous.orders),
    }, expectedChanges[period]);
  }
});

test("expense category shares cover the whole period expense total", () => {
  assert.equal(expenseCategories.reduce((sum, category) => sum + category.share, 0), 100);
});
