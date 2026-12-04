import { z } from "zod";

const id = z.string().uuid();
const decimal = z.string().trim().regex(/^\d{1,15}(\.\d{1,4})?$/, "Enter a valid amount with up to four decimal places.");
const adjustmentDecimal = z.string().trim().regex(/^-?\d{1,15}(\.\d{1,4})?$/, "Enter a valid quantity with up to four decimal places.");
const positive = decimal.refine((value) => /[1-9]/.test(value), "Must be greater than zero.");
export const productInput = z.object({ sku: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(180), type: z.enum(["RAW_MATERIAL", "FINISHED_GOOD", "COMPONENT", "OTHER"]), unit: z.string().trim().min(1).max(24), unitCost: decimal.optional(), salePrice: decimal.optional(), reorderLevel: decimal, description: z.string().trim().max(2000).optional() });
export const partnerInput = z.object({ name: z.string().trim().min(1).max(180), email: z.union([z.email(), z.literal("")]).optional(), phone: z.string().trim().max(40).optional(), address: z.string().trim().max(1000).optional(), notes: z.string().trim().max(2000).optional() });
export const warehouseInput = z.object({ name: z.string().trim().min(1).max(120), code: z.string().trim().min(1).max(40), address: z.string().trim().max(1000).optional() });
export const movementInput = z.object({ productId: id, warehouseId: id, sourceWarehouseId: id.optional(), type: z.enum(["RECEIPT", "ISSUE", "ADJUSTMENT", "TRANSFER"]), quantity: adjustmentDecimal, unitCost: decimal.optional(), reference: z.string().trim().max(120).optional(), note: z.string().trim().max(2000).optional(), idempotencyKey: z.string().uuid() }).refine((data) => data.type === "ADJUSTMENT" ? /[1-9]/.test(data.quantity) : /^\d/.test(data.quantity) && /[1-9]/.test(data.quantity), { message: "Quantity must be non-zero for adjustments and positive otherwise." }).refine((data) => data.type !== "TRANSFER" || (!!data.sourceWarehouseId && data.sourceWarehouseId !== data.warehouseId), { message: "Transfers need different source and destination warehouses." });
export const saleInput = z.object({ customerId: id.optional(), warehouseId: id, discountAmount: decimal, notes: z.string().trim().max(2000).optional(), idempotencyKey: z.string().uuid(), items: z.array(z.object({ productId: id, quantity: positive })).min(1).max(100) });
export const purchaseInput = z.object({ supplierId: id, warehouseId: id, notes: z.string().trim().max(2000).optional(), idempotencyKey: z.string().uuid(), items: z.array(z.object({ productId: id, quantity: positive, unitCost: decimal })).min(1).max(100) });
export const expenseInput = z.object({ category: z.enum(["MATERIALS", "PAYROLL", "UTILITIES", "RENT", "MAINTENANCE", "SHIPPING", "OTHER"]), description: z.string().trim().min(1).max(240), amount: positive, supplierId: id.optional(), occurredAt: z.coerce.date(), notes: z.string().trim().max(2000).optional(), idempotencyKey: z.string().uuid() });
export const recordIdInput = z.object({ id });
export const archiveInput = z.object({ id, type: z.enum(["product", "warehouse", "customer", "supplier"]) });
export const transitionInput = z.object({ id, kind: z.enum(["sale", "purchase"]), transition: z.enum(["cancel", "fulfill", "receive"]) }).refine((data) => data.kind === "sale" ? data.transition !== "receive" : data.transition !== "fulfill", { message: "This action does not apply to the selected record type." });

export type OperationFormState = { error?: string; message?: string };
