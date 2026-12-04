export type Period = "7D" | "30D" | "90D";

export const revenueSeries: Record<Period, { label: string; revenue: number; profit: number }[]> = {
  "7D": [
    { label: "Mon", revenue: 12400, profit: 3820 },
    { label: "Tue", revenue: 15100, profit: 5010 },
    { label: "Wed", revenue: 13900, profit: 4310 },
    { label: "Thu", revenue: 18200, profit: 6730 },
    { label: "Fri", revenue: 16400, profit: 5890 },
    { label: "Sat", revenue: 21100, profit: 8460 },
    { label: "Sun", revenue: 19400, profit: 7380 },
  ],
  "30D": [
    { label: "1–4", revenue: 42800, profit: 14200 },
    { label: "5–8", revenue: 51200, profit: 18100 },
    { label: "9–12", revenue: 47300, profit: 15900 },
    { label: "13–16", revenue: 63800, profit: 24600 },
    { label: "17–20", revenue: 57100, profit: 21300 },
    { label: "21–24", revenue: 72800, profit: 29800 },
    { label: "25–28", revenue: 69400, profit: 27700 },
    { label: "29–30", revenue: 38700, profit: 15100 },
  ],
  "90D": [
    { label: "Sep 1", revenue: 178000, profit: 63400 },
    { label: "Sep 15", revenue: 194000, profit: 71200 },
    { label: "Oct 1", revenue: 206000, profit: 75800 },
    { label: "Oct 15", revenue: 221000, profit: 82400 },
    { label: "Nov 1", revenue: 217000, profit: 79800 },
    { label: "Nov 15", revenue: 248000, profit: 96200 },
    { label: "Dec 1", revenue: 263000, profit: 103000 },
  ],
};

export const orderCounts: Record<Period, number[]> = {
  "7D": [22, 24, 23, 25, 27, 31, 34],
  "30D": [140, 152, 145, 164, 158, 175, 181, 169],
  "90D": [420, 468, 502, 520, 530, 650, 760],
};

const previousPeriodTotals: Record<Period, { revenue: number; profit: number; orders: number }> = {
  "7D": { revenue: 108_000, profit: 37_000, orders: 172 },
  "30D": { revenue: 428_000, profit: 156_000, orders: 1_186 },
  "90D": { revenue: 1_439_000, profit: 533_000, orders: 3_590 },
};

export function summarizePeriod(period: Period) {
  const series = revenueSeries[period];
  const revenue = series.reduce((sum, point) => sum + point.revenue, 0);
  const profit = series.reduce((sum, point) => sum + point.profit, 0);
  const orders = orderCounts[period].reduce((sum, count) => sum + count, 0);
  const previous = previousPeriodTotals[period];
  const previousExpenses = previous.revenue - previous.profit;

  return {
    revenue,
    profit,
    expenses: revenue - profit,
    orders,
    previous: {
      revenue: previous.revenue,
      profit: previous.profit,
      expenses: previousExpenses,
      orders: previous.orders,
    },
  };
}

export function percentageChange(current: number, previous: number) {
  const change = ((current - previous) / previous) * 100;
  return `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;
}

export const expenseCategories = [
  { label: "Raw materials", color: "#5da8ff", share: 42 },
  { label: "Payroll", color: "#37d5d2", share: 27 },
  { label: "Operations", color: "#a78bfa", share: 15 },
  { label: "Utilities", color: "#f6b75d", share: 9 },
  { label: "Other", color: "#62748a", share: 7 },
];

export const lowStockItems = [
  { name: "Cold-rolled steel sheet", sku: "RM-2048", current: 84, minimum: 120, unit: "sheets", urgency: "Critical" },
  { name: "M8 stainless fastener", sku: "CP-1182", current: 310, minimum: 500, unit: "units", urgency: "Low" },
  { name: "Industrial bearing 6204", sku: "CP-0316", current: 18, minimum: 24, unit: "units", urgency: "Low" },
];

export const transactions = [
  { id: "SO-2481", name: "Apex Fabrication Co.", type: "Sale", date: "Today, 10:42 AM", amount: 8420, status: "Fulfilled" },
  { id: "EX-0914", name: "Metro Steel Supply", type: "Expense", date: "Today, 9:18 AM", amount: -3160, status: "Paid" },
  { id: "SO-2480", name: "Pioneer Equipment", type: "Sale", date: "Yesterday", amount: 12680, status: "Confirmed" },
  { id: "EX-0913", name: "City Power & Light", type: "Expense", date: "Yesterday", amount: -1840, status: "Pending" },
];

export const activity = [
  { initials: "JM", title: "Jordan Mills", event: "received a material shipment", detail: "Cold-rolled steel · 240 sheets", time: "18 min ago", tint: "blue" },
  { initials: "SK", title: "Sam Kim", event: "confirmed a sales order", detail: "SO-2481 · Apex Fabrication", time: "42 min ago", tint: "cyan" },
  { initials: "AL", title: "Alex Lee", event: "recorded an expense", detail: "Maintenance · Press line 02", time: "2 hours ago", tint: "violet" },
];

export const directory = {
  Products: ["Steel bracket assembly", "Precision housing A4", "M8 stainless fastener", "Industrial bearing 6204"],
  Suppliers: ["Metro Steel Supply", "Northline Components", "Industrial Parts Direct", "City Power & Light"],
  Customers: ["Apex Fabrication Co.", "Pioneer Equipment", "West Ridge Manufacturing", "Harbor Industrial Group"],
} as const;

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}
