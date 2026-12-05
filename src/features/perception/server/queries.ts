import "server-only";

import { z } from "zod";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { findEventInOrganization, findEventsInOrganization } from "@/features/perception/server/scoped-data";

export const eventFilterSchema = z.enum(["ALL", "PRODUCT", "INVENTORY", "SALES", "PURCHASING", "FINANCE", "RELATIONSHIPS"]).catch("ALL");

export async function getPerceptionOverview(category: z.infer<typeof eventFilterSchema> = "ALL") {
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
    const [events, observations, findings, queueCounts] = await Promise.all([
      tx.businessEvent.findMany({
        where: { organizationId: actor.organizationId, ...(category === "ALL" ? {} : { category }) },
        orderBy: { createdAt: "desc" }, take: 100,
        select: { id: true, eventType: true, category: true, sourceEntityType: true, sourceEntityId: true, payload: true, processingStatus: true, processingAttempts: true, lastError: true, processedAt: true, createdAt: true },
      }),
      tx.businessObservation.findMany({
        where: { organizationId: actor.organizationId }, orderBy: { observedAt: "desc" }, take: 30,
        include: { evidence: { include: { event: { select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, createdAt: true } } } } },
      }),
      tx.businessFinding.findMany({
        where: { organizationId: actor.organizationId }, orderBy: { createdAt: "desc" }, take: 20,
        include: { evidence: { include: { event: { select: { id: true, eventType: true, sourceEntityType: true, sourceEntityId: true, createdAt: true } } } } },
      }),
      tx.businessEvent.groupBy({ by: ["processingStatus"], where: { organizationId: actor.organizationId }, _count: { _all: true } }),
    ]);
    return { events, observations, findings, queueCounts, role: actor.role };
  });
}

/** Resolve event references against current same-organization source records. */
export async function getCrossDepartmentContext(eventId: string) {
  const id = z.string().uuid().parse(eventId);
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
    const event = await findEventInOrganization(tx, actor.organizationId, id);
    if (!event) return null;
    const payload = event.payload as Record<string, unknown>;
    const relatedProductIds = [...new Set([payload.productId, ...(Array.isArray(payload.productIds) ? payload.productIds : [])].filter((value): value is string => typeof value === "string"))];
    switch (event.sourceEntityType) {
      case "Product":
        return {
          event,
          product: await tx.product.findFirst({
            where: { id: event.sourceEntityId, organizationId: actor.organizationId },
            include: {
              inventoryMovements: { orderBy: { occurredAt: "desc" }, take: 30, include: { warehouse: { select: { name: true } } } },
              saleItems: { take: 30, include: { sale: { select: { saleNumber: true, occurredAt: true, customer: { select: { name: true } } } } } },
              purchaseItems: { take: 30, include: { purchase: { select: { purchaseNumber: true, occurredAt: true, supplier: { select: { name: true } } } } } },
            },
          }),
        };
      case "Sale":
        return {
          event,
          sale: await tx.sale.findFirst({
            where: { id: event.sourceEntityId, organizationId: actor.organizationId },
            include: { customer: { select: { name: true } }, items: { include: { product: { select: { id: true, name: true, sku: true, unitCost: true } } } } },
          }),
          relatedPurchases: relatedProductIds.length ? await tx.purchaseItem.findMany({
            where: { organizationId: actor.organizationId, productId: { in: relatedProductIds } },
            include: { purchase: { select: { purchaseNumber: true, occurredAt: true, supplier: { select: { name: true } } } }, product: { select: { name: true } } }, take: 50,
          }) : [],
        };
      case "Purchase":
        return {
          event,
          purchase: await tx.purchase.findFirst({
            where: { id: event.sourceEntityId, organizationId: actor.organizationId },
            include: { supplier: { select: { name: true } }, items: { include: { product: { select: { id: true, name: true, sku: true, salePrice: true } } } } },
          }),
          supplierExpenses: await tx.expense.findMany({ where: { organizationId: actor.organizationId, supplierId: typeof payload.supplierId === "string" ? payload.supplierId : undefined }, orderBy: { occurredAt: "desc" }, take: 20 }),
        };
      case "Expense": {
        const expense = await tx.expense.findFirst({ where: { id: event.sourceEntityId, organizationId: actor.organizationId }, include: { supplier: { select: { id: true, name: true } } } });
        const relatedPurchases = expense?.supplierId ? await tx.purchase.findMany({
          where: { organizationId: actor.organizationId, supplierId: expense.supplierId }, orderBy: { occurredAt: "desc" }, take: 20,
          include: { items: { include: { product: { select: { name: true, sku: true } } } } },
        }) : [];
        return { event, expense, relatedPurchases };
      }
      case "Customer":
        return { event, customer: await tx.customer.findFirst({ where: { id: event.sourceEntityId, organizationId: actor.organizationId }, include: { sales: { orderBy: { occurredAt: "desc" }, take: 30 } } }) };
      case "Supplier":
        return {
          event,
          supplier: await tx.supplier.findFirst({
            where: { id: event.sourceEntityId, organizationId: actor.organizationId },
            include: { purchases: { orderBy: { occurredAt: "desc" }, take: 30, include: { items: { include: { product: { select: { name: true, sku: true } } } } } }, expenses: { orderBy: { occurredAt: "desc" }, take: 30 } },
          }),
        };
      case "Warehouse":
        return { event, warehouse: await tx.warehouse.findFirst({ where: { id: event.sourceEntityId, organizationId: actor.organizationId }, include: { inventoryMovements: { orderBy: { occurredAt: "desc" }, take: 50, include: { product: { select: { name: true, sku: true } } } } } }) };
      case "InventoryMovement":
        return {
          event,
          movement: await tx.inventoryMovement.findFirst({
            where: { id: event.sourceEntityId, organizationId: actor.organizationId },
            include: {
              product: { select: { id: true, name: true, sku: true, unitCost: true, salePrice: true } },
              warehouse: { select: { name: true } },
              sourceWarehouse: { select: { name: true } },
              saleItem: { include: { sale: { select: { saleNumber: true, customer: { select: { name: true } } } } } },
              purchaseItem: { select: { purchaseId: true, quantity: true, unitCost: true } },
            },
          }),
        };
      default:
        return { event, relatedProducts: relatedProductIds.length ? await tx.product.findMany({ where: { id: { in: relatedProductIds }, organizationId: actor.organizationId }, select: { id: true, name: true, sku: true, unitCost: true, salePrice: true } }) : [] };
    }
  });
}

export async function getEvidenceForAnalysis(input: { eventIds: string[] }) {
  const args = z.object({ eventIds: z.array(z.string().uuid()).max(100) }).parse(input);
  return withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => findEventsInOrganization(tx, actor.organizationId, args.eventIds));
}
