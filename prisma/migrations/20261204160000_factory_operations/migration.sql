ALTER TABLE "Product" ADD COLUMN "reorderLevel" DECIMAL(19,4) NOT NULL DEFAULT 0;
ALTER TABLE "Customer" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Supplier" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Sale" ADD COLUMN "warehouseId" UUID, ADD COLUMN "discountAmount" DECIMAL(19,4) NOT NULL DEFAULT 0, ADD COLUMN "idempotencyKey" VARCHAR(100);
ALTER TABLE "Expense" ADD COLUMN "idempotencyKey" VARCHAR(100);
ALTER TABLE "InventoryMovement" ADD COLUMN "saleItemId" UUID, ADD COLUMN "purchaseItemId" UUID, ADD COLUMN "createdByUserId" UUID, ADD COLUMN "idempotencyKey" VARCHAR(100);
ALTER TABLE "InventoryMovement" DROP CONSTRAINT "InventoryMovement_quantity_positive";
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_quantity_valid" CHECK (("type" = 'ADJUSTMENT' AND "quantity" <> 0) OR ("type" <> 'ADJUSTMENT' AND "quantity" > 0));
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_discount_nonnegative" CHECK ("discountAmount" >= 0 AND "discountAmount" <= "subtotal");
ALTER TABLE "Product" ADD CONSTRAINT "Product_reorderLevel_nonnegative" CHECK ("reorderLevel" >= 0);
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_sale_item_type" CHECK ("saleItemId" IS NULL OR ("type" = 'ISSUE' AND "purchaseItemId" IS NULL));
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_purchase_item_type" CHECK ("purchaseItemId" IS NULL OR "type" = 'RECEIPT');

CREATE TYPE "PurchaseStatus" AS ENUM ('DRAFT', 'RECEIVED', 'CANCELLED');

CREATE TABLE "Purchase" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "supplierId" UUID NOT NULL,
  "warehouseId" UUID NOT NULL,
  "purchaseNumber" VARCHAR(80) NOT NULL,
  "status" "PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
  "currency" CHAR(3) NOT NULL,
  "subtotal" DECIMAL(19,4) NOT NULL,
  "totalAmount" DECIMAL(19,4) NOT NULL,
  "idempotencyKey" VARCHAR(100),
  "notes" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "receivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Purchase_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Purchase_amounts_nonnegative" CHECK ("subtotal" >= 0 AND "totalAmount" >= 0)
);
CREATE TABLE "PurchaseItem" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "purchaseId" UUID NOT NULL,
  "productId" UUID NOT NULL,
  "quantity" DECIMAL(19,4) NOT NULL,
  "unitCost" DECIMAL(19,4) NOT NULL,
  "lineTotal" DECIMAL(19,4) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PurchaseItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PurchaseItem_amounts_valid" CHECK ("quantity" > 0 AND "unitCost" >= 0 AND "lineTotal" >= 0)
);

CREATE UNIQUE INDEX "Sale_organizationId_idempotencyKey_key" ON "Sale"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX "Expense_organizationId_idempotencyKey_key" ON "Expense"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX "InventoryMovement_organizationId_idempotencyKey_key" ON "InventoryMovement"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX "InventoryMovement_organizationId_saleItemId_key" ON "InventoryMovement"("organizationId", "saleItemId");
CREATE UNIQUE INDEX "InventoryMovement_organizationId_purchaseItemId_key" ON "InventoryMovement"("organizationId", "purchaseItemId");
CREATE UNIQUE INDEX "Purchase_organizationId_purchaseNumber_key" ON "Purchase"("organizationId", "purchaseNumber");
CREATE UNIQUE INDEX "Purchase_organizationId_idempotencyKey_key" ON "Purchase"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX "Purchase_id_organizationId_key" ON "Purchase"("id", "organizationId");
CREATE UNIQUE INDEX "SaleItem_id_productId_organizationId_key" ON "SaleItem"("id", "productId", "organizationId");
CREATE UNIQUE INDEX "PurchaseItem_id_productId_organizationId_key" ON "PurchaseItem"("id", "productId", "organizationId");
CREATE INDEX "Customer_organizationId_isActive_name_idx" ON "Customer"("organizationId", "isActive", "name");
CREATE INDEX "Supplier_organizationId_isActive_name_idx" ON "Supplier"("organizationId", "isActive", "name");
CREATE INDEX "Purchase_organizationId_occurredAt_idx" ON "Purchase"("organizationId", "occurredAt");
CREATE INDEX "Purchase_organizationId_status_occurredAt_idx" ON "Purchase"("organizationId", "status", "occurredAt");
CREATE INDEX "Purchase_organizationId_supplierId_idx" ON "Purchase"("organizationId", "supplierId");
CREATE INDEX "PurchaseItem_organizationId_purchaseId_idx" ON "PurchaseItem"("organizationId", "purchaseId");
CREATE INDEX "PurchaseItem_organizationId_productId_idx" ON "PurchaseItem"("organizationId", "productId");

ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_supplierId_organizationId_fkey" FOREIGN KEY ("supplierId", "organizationId") REFERENCES "Supplier"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_warehouseId_organizationId_fkey" FOREIGN KEY ("warehouseId", "organizationId") REFERENCES "Warehouse"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_purchaseId_organizationId_fkey" FOREIGN KEY ("purchaseId", "organizationId") REFERENCES "Purchase"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_productId_organizationId_fkey" FOREIGN KEY ("productId", "organizationId") REFERENCES "Product"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_warehouseId_organizationId_fkey" FOREIGN KEY ("warehouseId", "organizationId") REFERENCES "Warehouse"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_saleItemId_productId_organizationId_fkey" FOREIGN KEY ("saleItemId", "productId", "organizationId") REFERENCES "SaleItem"("id", "productId", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_purchaseItemId_productId_organizationId_fkey" FOREIGN KEY ("purchaseItemId", "productId", "organizationId") REFERENCES "PurchaseItem"("id", "productId", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DO $$ DECLARE tenant_table TEXT; BEGIN
  FOREACH tenant_table IN ARRAY ARRAY['Purchase', 'PurchaseItem'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('CREATE POLICY organization_isolation ON %I USING ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid) WITH CHECK ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid)', tenant_table);
  END LOOP;
END $$;
