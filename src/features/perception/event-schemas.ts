import { z } from "zod";

const id = z.string().uuid();
const decimal = z.string().regex(/^-?\d{1,15}(\.\d{1,4})?$/);
const product = z.object({ productId: id, sku: z.string().max(80), name: z.string().max(180) });
const partner = z.object({ recordId: id, name: z.string().max(180) });
const inventory = z.object({ movementId: id, productId: id, productName: z.string().max(180), warehouseId: id, warehouseName: z.string().max(120), quantity: decimal });

export const businessEventPayloads = {
  PRODUCT_CREATED: product.extend({ productType: z.enum(["RAW_MATERIAL", "FINISHED_GOOD", "COMPONENT", "OTHER"]) }),
  PRODUCT_UPDATED: product.extend({ changedFields: z.array(z.enum(["sku", "name", "type", "unit", "unitCost", "salePrice", "reorderLevel", "description"])).max(8) }),
  PRODUCT_ARCHIVED: product,
  STOCK_RECEIVED: inventory,
  STOCK_REDUCED: inventory,
  STOCK_ADJUSTED: inventory.extend({ direction: z.enum(["INCREASE", "DECREASE"]) }),
  STOCK_TRANSFERRED: inventory.extend({ sourceWarehouseId: id, sourceWarehouseName: z.string().max(120) }),
  INVENTORY_REORDER_THRESHOLD_REACHED: z.object({ movementId: id, productId: id, productName: z.string().max(180), sku: z.string().max(80), warehouseId: id, warehouseName: z.string().max(120), onHand: decimal, reorderLevel: decimal, unit: z.string().max(24) }),
  SALE_CREATED: z.object({ saleId: id, saleNumber: z.string().max(80), customerId: id.optional(), productIds: z.array(id).max(100), totalAmount: decimal, currency: z.string().length(3), itemCount: z.number().int().min(1).max(100) }),
  SALE_CONFIRMED: z.object({ saleId: id, saleNumber: z.string().max(80), customerId: id.optional(), productIds: z.array(id).max(100), totalAmount: decimal, currency: z.string().length(3), itemCount: z.number().int().min(1).max(100) }),
  PURCHASE_CREATED: z.object({ purchaseId: id, purchaseNumber: z.string().max(80), supplierId: id, totalAmount: decimal, currency: z.string().length(3), itemCount: z.number().int().min(1).max(100) }),
  PURCHASE_RECEIVED: z.object({ purchaseId: id, purchaseNumber: z.string().max(80), supplierId: id, totalAmount: decimal, currency: z.string().length(3), itemCount: z.number().int().min(1).max(100) }),
  EXPENSE_RECORDED: z.object({ expenseId: id, category: z.enum(["MATERIALS", "PAYROLL", "UTILITIES", "RENT", "MAINTENANCE", "SHIPPING", "OTHER"]), amount: decimal, currency: z.string().length(3), supplierId: id.optional() }),
  CUSTOMER_CREATED: partner,
  CUSTOMER_UPDATED: partner.extend({ changedFields: z.array(z.enum(["name", "email", "phone", "address", "notes"])).max(5) }),
  CUSTOMER_ARCHIVED: partner,
  SUPPLIER_CREATED: partner,
  SUPPLIER_UPDATED: partner.extend({ changedFields: z.array(z.enum(["name", "email", "phone", "address", "notes"])).max(5) }),
  SUPPLIER_ARCHIVED: partner,
  WAREHOUSE_CREATED: z.object({ warehouseId: id, name: z.string().max(120), code: z.string().max(40) }),
  WAREHOUSE_ARCHIVED: z.object({ warehouseId: id, name: z.string().max(120), code: z.string().max(40) }),
} as const;

export type BusinessEventType = keyof typeof businessEventPayloads;
export type BusinessEventPayload<T extends BusinessEventType = BusinessEventType> = z.infer<(typeof businessEventPayloads)[T]>;

export const eventCategoryByType: Record<BusinessEventType, "PRODUCT" | "INVENTORY" | "SALES" | "PURCHASING" | "FINANCE" | "RELATIONSHIPS"> = {
  PRODUCT_CREATED: "PRODUCT", PRODUCT_UPDATED: "PRODUCT", PRODUCT_ARCHIVED: "PRODUCT",
  STOCK_RECEIVED: "INVENTORY", STOCK_REDUCED: "INVENTORY", STOCK_ADJUSTED: "INVENTORY", STOCK_TRANSFERRED: "INVENTORY", INVENTORY_REORDER_THRESHOLD_REACHED: "INVENTORY",
  SALE_CREATED: "SALES", SALE_CONFIRMED: "SALES", PURCHASE_CREATED: "PURCHASING", PURCHASE_RECEIVED: "PURCHASING", EXPENSE_RECORDED: "FINANCE",
  CUSTOMER_CREATED: "RELATIONSHIPS", CUSTOMER_UPDATED: "RELATIONSHIPS", CUSTOMER_ARCHIVED: "RELATIONSHIPS", SUPPLIER_CREATED: "RELATIONSHIPS", SUPPLIER_UPDATED: "RELATIONSHIPS", SUPPLIER_ARCHIVED: "RELATIONSHIPS",
  WAREHOUSE_CREATED: "INVENTORY", WAREHOUSE_ARCHIVED: "INVENTORY",
};
