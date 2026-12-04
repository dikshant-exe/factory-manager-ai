import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { withOrganizationAuthorization } from "@/lib/auth/access";

export async function getProducts(search = "", type?: "RAW_MATERIAL" | "FINISHED_GOOD" | "COMPONENT" | "OTHER") { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.product.findMany({ where: { organizationId: actor.organizationId, ...(type ? { type } : {}), ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { sku: { contains: search, mode: "insensitive" } }] } : {}) }, orderBy: { name: "asc" }, take: 200 })); }
export async function getProduct(id: string) { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.product.findFirst({ where: { id, organizationId: actor.organizationId }, include: { inventoryMovements: { orderBy: { occurredAt: "desc" }, take: 30, include: { warehouse: { select: { name: true } } } } } })); }
export async function getPartners(kind: "customer" | "supplier", search = "") { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
  if (kind === "customer") { const rows = await tx.customer.findMany({ where: { organizationId: actor.organizationId, ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {}) }, include: { _count: { select: { sales: true } } }, orderBy: { name: "asc" }, take: 200 }); return rows.map(({ _count, ...row }) => ({ ...row, _count: { sales: _count.sales, purchases: 0, expenses: 0 } })); }
  const rows = await tx.supplier.findMany({ where: { organizationId: actor.organizationId, ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {}) }, include: { _count: { select: { expenses: true, purchases: true } } }, orderBy: { name: "asc" }, take: 200 }); return rows.map(({ _count, ...row }) => ({ ...row, _count: { ..._count, sales: 0 } }));
}); }
export async function getPartner(kind: "customer" | "supplier", id: string) { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => kind === "customer" ? tx.customer.findFirst({ where: { id, organizationId: actor.organizationId }, include: { sales: { orderBy: { occurredAt: "desc" }, take: 50 } } }) : tx.supplier.findFirst({ where: { id, organizationId: actor.organizationId }, include: { purchases: { orderBy: { occurredAt: "desc" }, take: 50 }, expenses: { orderBy: { occurredAt: "desc" }, take: 50 } } })); }
export async function getCustomer(id: string) { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.customer.findFirst({ where: { id, organizationId: actor.organizationId }, include: { sales: { orderBy: { occurredAt: "desc" }, take: 50 } } })); }
export async function getSupplier(id: string) { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.supplier.findFirst({ where: { id, organizationId: actor.organizationId }, include: { purchases: { orderBy: { occurredAt: "desc" }, take: 50 }, expenses: { orderBy: { occurredAt: "desc" }, take: 50 } } })); }
export async function getWarehouses() { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.warehouse.findMany({ where: { organizationId: actor.organizationId }, orderBy: { name: "asc" } })); }
export async function getInventory() { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
  const [products, warehouses, movements, stockRows] = await Promise.all([
    tx.product.findMany({ where: { organizationId: actor.organizationId }, orderBy: { name: "asc" }, take: 300 }),
    tx.warehouse.findMany({ where: { organizationId: actor.organizationId }, orderBy: { name: "asc" } }),
    tx.inventoryMovement.findMany({ where: { organizationId: actor.organizationId }, include: { product: { select: { name: true, sku: true } }, warehouse: { select: { name: true } }, sourceWarehouse: { select: { name: true } } }, orderBy: { occurredAt: "desc" }, take: 50 }),
    tx.$queryRaw<Array<{ productId: string; warehouseId: string; quantity: string }>>`
      SELECT "productId", "warehouseId", SUM("delta")::text AS quantity FROM (
        SELECT "productId", "warehouseId", "quantity" AS delta FROM "InventoryMovement" WHERE "organizationId" = ${actor.organizationId}::uuid
        UNION ALL
        SELECT "productId", "sourceWarehouseId" AS "warehouseId", -"quantity" AS delta FROM "InventoryMovement" WHERE "organizationId" = ${actor.organizationId}::uuid AND "type" = 'TRANSFER'::"InventoryMovementType"
      ) movement GROUP BY "productId", "warehouseId"`,
  ]);
  return { products, warehouses, movements, stockRows };
}); }
export async function getSales() { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.sale.findMany({ where: { organizationId: actor.organizationId }, include: { customer: { select: { name: true } }, _count: { select: { items: true } } }, orderBy: { occurredAt: "desc" }, take: 100 })); }
export async function getSale(id: string) { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.sale.findFirst({ where: { id, organizationId: actor.organizationId }, include: { customer: { select: { name: true } }, items: { include: { product: { select: { name: true, sku: true } } } } } })); }
export async function getPurchases() { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.purchase.findMany({ where: { organizationId: actor.organizationId }, include: { supplier: { select: { name: true } }, _count: { select: { items: true } } }, orderBy: { occurredAt: "desc" }, take: 100 })); }
export async function getExpenses() { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => tx.expense.findMany({ where: { organizationId: actor.organizationId }, include: { supplier: { select: { name: true } } }, orderBy: { occurredAt: "desc" }, take: 100 })); }
export async function getTransactionOptions() { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => Promise.all([
  tx.product.findMany({ where: { organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true, sku: true, salePrice: true }, orderBy: { name: "asc" } }),
  tx.warehouse.findMany({ where: { organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  tx.customer.findMany({ where: { organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  tx.supplier.findMany({ where: { organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
])); }
export async function getDashboardSummary(days = 30) { return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
  const since = new Date(); since.setDate(since.getDate() - days);
  const [sales, salesSummary, expenses, expenseCategories, purchases, products, warehouses, stockRows, weekly, recentExpenses, recentPurchases, organization] = await Promise.all([
    tx.sale.findMany({ where: { organizationId: actor.organizationId, status: { in: ["CONFIRMED", "FULFILLED"] }, occurredAt: { gte: since } }, select: { id: true, totalAmount: true, occurredAt: true, saleNumber: true, currency: true }, orderBy: { occurredAt: "desc" }, take: 10 }),
    tx.sale.aggregate({ where: { organizationId: actor.organizationId, status: { in: ["CONFIRMED", "FULFILLED"] }, occurredAt: { gte: since } }, _sum: { totalAmount: true }, _count: { _all: true } }),
    tx.expense.aggregate({ where: { organizationId: actor.organizationId, occurredAt: { gte: since } }, _sum: { amount: true }, _count: { _all: true } }),
    tx.expense.groupBy({ by: ["category"], where: { organizationId: actor.organizationId, occurredAt: { gte: since } }, _sum: { amount: true }, orderBy: { category: "asc" } }),
    tx.purchase.aggregate({ where: { organizationId: actor.organizationId, status: "RECEIVED", receivedAt: { gte: since } }, _sum: { totalAmount: true }, _count: { _all: true } }),
    tx.product.findMany({ where: { organizationId: actor.organizationId, isActive: true }, orderBy: { name: "asc" }, take: 300 }),
    tx.warehouse.findMany({ where: { organizationId: actor.organizationId, isActive: true }, orderBy: { name: "asc" } }),
    tx.$queryRaw<Array<{ productId: string; warehouseId: string; quantity: string }>>`
      SELECT "productId", "warehouseId", SUM("delta")::text AS quantity FROM (
        SELECT "productId", "warehouseId", "quantity" AS delta FROM "InventoryMovement" WHERE "organizationId" = ${actor.organizationId}::uuid
        UNION ALL SELECT "productId", "sourceWarehouseId" AS "warehouseId", -"quantity" AS delta FROM "InventoryMovement" WHERE "organizationId" = ${actor.organizationId}::uuid AND "type" = 'TRANSFER'::"InventoryMovementType"
      ) movement GROUP BY "productId", "warehouseId"`,
    tx.$queryRaw<Array<{ period: Date; revenue: string; expense: string }>>`
      SELECT weeks.period,
        COALESCE(SUM(s."totalAmount"), 0)::text AS revenue,
        COALESCE((SELECT SUM(e."amount") FROM "Expense" e WHERE e."organizationId" = ${actor.organizationId}::uuid AND e."occurredAt" >= ${since} AND date_trunc('week', e."occurredAt") = weeks.period), 0)::text AS expense
      FROM (SELECT generate_series(date_trunc('week', ${since}::timestamptz), date_trunc('week', now()), interval '1 week') AS period) weeks
      LEFT JOIN "Sale" s ON s."organizationId" = ${actor.organizationId}::uuid AND s."status" IN ('CONFIRMED', 'FULFILLED') AND s."occurredAt" >= ${since} AND date_trunc('week', s."occurredAt") = weeks.period
      GROUP BY weeks.period ORDER BY weeks.period`,
    tx.expense.findMany({ where: { organizationId: actor.organizationId, occurredAt: { gte: since } }, select: { id: true, description: true, amount: true, currency: true, occurredAt: true }, orderBy: { occurredAt: "desc" }, take: 10 }),
    tx.purchase.findMany({ where: { organizationId: actor.organizationId, status: "RECEIVED", receivedAt: { gte: since } }, select: { id: true, purchaseNumber: true, totalAmount: true, currency: true, receivedAt: true }, orderBy: { receivedAt: "desc" }, take: 10 }),
    tx.organization.findUniqueOrThrow({ where: { id: actor.organizationId }, select: { defaultCurrency: true } }),
  ]);
  const lowStock = products.flatMap((product) => warehouses.map((warehouse) => {
    const row = stockRows.find((stock) => stock.productId === product.id && stock.warehouseId === warehouse.id);
    const quantity = row?.quantity ?? "0";
    return { product, warehouse, quantity };
  })).filter(({ product, quantity }) => product.reorderLevel.gt(0) && new Prisma.Decimal(quantity).lte(product.reorderLevel)).slice(0, 10);
  const revenue = salesSummary._sum.totalAmount ?? new Prisma.Decimal(0);
  const expenseTotal = expenses._sum.amount ?? new Prisma.Decimal(0);
  const recentActivity = [
    ...sales.map((sale) => ({ id: sale.id, label: sale.saleNumber, kind: "Sale", occurredAt: sale.occurredAt, amount: sale.totalAmount, currency: sale.currency })),
    ...recentExpenses.map((expense) => ({ id: expense.id, label: expense.description, kind: "Expense", occurredAt: expense.occurredAt, amount: expense.amount, currency: expense.currency })),
    ...recentPurchases.filter((purchase) => purchase.receivedAt).map((purchase) => ({ id: purchase.id, label: purchase.purchaseNumber, kind: "Purchase", occurredAt: purchase.receivedAt!, amount: purchase.totalAmount, currency: purchase.currency })),
  ].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime()).slice(0, 12);
  return { currency: organization.defaultCurrency, sales, weekly, revenue, expenses: expenseTotal, expenseCategories, recentActivity, profit: revenue.sub(expenseTotal), salesCount: salesSummary._count._all, expenseCount: expenses._count._all, purchaseTotal: purchases._sum.totalAmount, purchaseCount: purchases._count._all, lowStock };
}); }
