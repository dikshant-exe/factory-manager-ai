import { Prisma } from "@/generated/prisma/client";

/** Organization-bound ledger reconstruction, with transfers reflected at both warehouses. */
export function warehouseLedgerBalanceQuery(organizationId: string, asOf: Date) {
  return Prisma.sql`SELECT "productId", "warehouseId", SUM(delta)::text AS quantity FROM (
    SELECT "productId", "warehouseId", CASE
      WHEN "type" = 'RECEIPT'::"InventoryMovementType" THEN "quantity"
      WHEN "type" = 'ISSUE'::"InventoryMovementType" THEN -"quantity"
      WHEN "type" = 'ADJUSTMENT'::"InventoryMovementType" THEN "quantity"
      WHEN "type" = 'TRANSFER'::"InventoryMovementType" THEN "quantity"
      ELSE 0 END AS delta
    FROM "InventoryMovement" WHERE "organizationId" = ${organizationId}::uuid AND "occurredAt" <= ${asOf}
    UNION ALL
    SELECT "productId", "sourceWarehouseId" AS "warehouseId", -"quantity" AS delta
    FROM "InventoryMovement" WHERE "organizationId" = ${organizationId}::uuid AND "occurredAt" <= ${asOf} AND "type" = 'TRANSFER'::"InventoryMovementType"
  ) ledger GROUP BY "productId", "warehouseId"`;
}
