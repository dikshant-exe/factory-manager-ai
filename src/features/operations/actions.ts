"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { amount, lineTotal, sumAmounts } from "@/features/operations/calculations";
import { lockAndCheckStockRequirements } from "@/features/operations/stock-workflow";
import { archiveInput, expenseInput, movementInput, partnerInput, productInput, purchaseInput, recordIdInput, saleInput, transitionInput, warehouseInput, type OperationFormState } from "@/features/operations/schemas";
import { recordBusinessEvent } from "@/features/perception/server/event-writer";

function readText(form: FormData, key: string) { const value = form.get(key); return typeof value === "string" ? value : ""; }
function failure(error: unknown): OperationFormState {
  if (error instanceof Error && error.message.startsWith("OP:")) return { error: error.message.slice(3) };
  return { error: "We could not save this operation. Check the details and try again." };
}
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(`OP:${result.error.issues[0]?.message ?? "Check the submitted details."}`);
  return result.data;
}
async function lockProducts(tx: Prisma.TransactionClient, organizationId: string, productIds: string[]) {
  for (const id of [...new Set(productIds)].sort()) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Product" WHERE "id" = ${id}::uuid AND "organizationId" = ${organizationId}::uuid FOR UPDATE`;
    if (!rows.length) throw new Error("OP:One or more selected products are unavailable.");
  }
}
async function lockWarehouses(tx: Prisma.TransactionClient, organizationId: string, warehouseIds: string[]) {
  for (const id of [...new Set(warehouseIds)].sort()) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Warehouse" WHERE "id" = ${id}::uuid AND "organizationId" = ${organizationId}::uuid FOR UPDATE`;
    if (!rows.length) throw new Error("OP:Select a warehouse in this organization.");
  }
}
async function stock(tx: Prisma.TransactionClient, organizationId: string, productId: string, warehouseId: string) {
  const result = await tx.$queryRaw<Array<{ quantity: string }>>`
    SELECT COALESCE(SUM(CASE
      WHEN "warehouseId" = ${warehouseId}::uuid THEN "quantity"
      WHEN "type" = 'TRANSFER'::"InventoryMovementType" AND "sourceWarehouseId" = ${warehouseId}::uuid THEN -"quantity"
      ELSE 0 END), 0)::text AS quantity
    FROM "InventoryMovement"
    WHERE "organizationId" = ${organizationId}::uuid AND "productId" = ${productId}::uuid
      AND ("warehouseId" = ${warehouseId}::uuid OR ("type" = 'TRANSFER'::"InventoryMovementType" AND "sourceWarehouseId" = ${warehouseId}::uuid))`;
  return amount(result[0]?.quantity ?? "0");
}
async function warehouseStock(tx: Prisma.TransactionClient, organizationId: string, warehouseId: string) {
  const result = await tx.$queryRaw<Array<{ quantity: string }>>`
    SELECT COALESCE(SUM(CASE
      WHEN "type" = 'TRANSFER'::"InventoryMovementType" AND "sourceWarehouseId" = ${warehouseId}::uuid THEN -"quantity"
      WHEN "warehouseId" = ${warehouseId}::uuid AND "type" = 'ISSUE'::"InventoryMovementType" THEN -"quantity"
      WHEN "warehouseId" = ${warehouseId}::uuid THEN "quantity"
      ELSE 0 END), 0)::text AS quantity
    FROM "InventoryMovement"
    WHERE "organizationId" = ${organizationId}::uuid AND ("warehouseId" = ${warehouseId}::uuid OR "sourceWarehouseId" = ${warehouseId}::uuid)`;
  return amount(result[0]?.quantity ?? "0");
}
async function assertActiveRecords(tx: Prisma.TransactionClient, organizationId: string, productIds: string[], warehouseId: string) {
  const warehouse = await tx.warehouse.findFirst({ where: { id: warehouseId, organizationId, isActive: true }, select: { id: true } });
  if (!warehouse) throw new Error("OP:Select an active warehouse.");
  const products = await tx.product.findMany({ where: { id: { in: productIds }, organizationId, isActive: true }, select: { id: true, salePrice: true, sku: true, name: true } });
  if (products.length !== new Set(productIds).size) throw new Error("OP:One or more selected products are unavailable.");
  return products;
}

export async function saveProductAction(_state: OperationFormState, form: FormData): Promise<OperationFormState> {
  try {
    const data = parse(productInput, { sku: readText(form, "sku"), name: readText(form, "name"), type: readText(form, "type"), unit: readText(form, "unit"), unitCost: readText(form, "unitCost") || undefined, salePrice: readText(form, "salePrice") || undefined, reorderLevel: readText(form, "reorderLevel") || "0", description: readText(form, "description") || undefined });
    await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
      const id = readText(form, "id");
      const values = { sku: data.sku, name: data.name, type: data.type, unit: data.unit, unitCost: data.unitCost ? amount(data.unitCost) : null, salePrice: data.salePrice ? amount(data.salePrice) : null, reorderLevel: amount(data.reorderLevel), description: data.description };
      if (id) {
        const validId = parse(recordIdInput, { id }).id;
        const prior = await tx.product.findFirst({ where: { id: validId, organizationId: actor.organizationId }, select: { sku: true, name: true, type: true, unit: true, unitCost: true, salePrice: true, reorderLevel: true, description: true } });
        if (!prior) throw new Error("OP:Product not found.");
        await tx.product.updateMany({ where: { id: validId, organizationId: actor.organizationId }, data: values });
        const changedFields = (Object.keys(values) as (keyof typeof values)[]).filter((key) => String(prior[key] ?? "") !== String(values[key] ?? ""));
        await recordBusinessEvent(tx, actor, { type: "PRODUCT_UPDATED", sourceEntityType: "Product", sourceEntityId: validId, payload: { productId: validId, sku: data.sku, name: data.name, changedFields } });
      } else {
        const created = await tx.product.create({ data: { ...values, organizationId: actor.organizationId }, select: { id: true } });
        await recordBusinessEvent(tx, actor, { type: "PRODUCT_CREATED", sourceEntityType: "Product", sourceEntityId: created.id, payload: { productId: created.id, sku: data.sku, name: data.name, productType: data.type } });
      }
    });
    revalidatePath("/products"); return { message: "Product saved." };
  } catch (error) { return failure(error); }
}

export async function archiveRecordAction(form: FormData): Promise<void> {
  const { type, id: validId } = parse(archiveInput, { type: readText(form, "type"), id: readText(form, "id") });
  await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    if (type === "product") {
      await lockProducts(tx, actor.organizationId, [validId]);
      const product = await tx.product.findFirst({ where: { id: validId, organizationId: actor.organizationId, isActive: true }, select: { id: true, sku: true, name: true } });
      if (!product) throw new Error("OP:Product not found or already archived.");
      await tx.product.updateMany({ where: { id: validId, organizationId: actor.organizationId }, data: { isActive: false } });
      await recordBusinessEvent(tx, actor, { type: "PRODUCT_ARCHIVED", sourceEntityType: "Product", sourceEntityId: product.id, payload: { productId: product.id, sku: product.sku, name: product.name } });
    }
    else if (type === "customer" || type === "supplier") {
      const entity = type === "customer" ? await tx.customer.findFirst({ where: { id: validId, organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true } }) : await tx.supplier.findFirst({ where: { id: validId, organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true } });
      if (!entity) throw new Error("OP:Record not found or already archived.");
      if (type === "customer") { await tx.customer.updateMany({ where: { id: validId, organizationId: actor.organizationId }, data: { isActive: false } }); await recordBusinessEvent(tx, actor, { type: "CUSTOMER_ARCHIVED", sourceEntityType: "Customer", sourceEntityId: entity.id, payload: { recordId: entity.id, name: entity.name } }); }
      else { await tx.supplier.updateMany({ where: { id: validId, organizationId: actor.organizationId }, data: { isActive: false } }); await recordBusinessEvent(tx, actor, { type: "SUPPLIER_ARCHIVED", sourceEntityType: "Supplier", sourceEntityId: entity.id, payload: { recordId: entity.id, name: entity.name } }); }
    }
    else if (type === "warehouse") {
      await lockWarehouses(tx, actor.organizationId, [validId]);
      if ((await warehouseStock(tx, actor.organizationId, validId)).gt(0)) throw new Error("OP:Move all stock out of this warehouse before archiving it.");
      const warehouse = await tx.warehouse.findFirst({ where: { id: validId, organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true, code: true } });
      if (!warehouse) throw new Error("OP:Warehouse not found or already archived.");
      await tx.warehouse.updateMany({ where: { id: validId, organizationId: actor.organizationId }, data: { isActive: false } });
      await recordBusinessEvent(tx, actor, { type: "WAREHOUSE_ARCHIVED", sourceEntityType: "Warehouse", sourceEntityId: warehouse.id, payload: { warehouseId: warehouse.id, name: warehouse.name, code: warehouse.code } });
    }
  });
  revalidatePath("/products"); revalidatePath("/customers"); revalidatePath("/suppliers"); revalidatePath("/inventory");
}

async function savePartner(form: FormData, kind: "customer" | "supplier"): Promise<OperationFormState> {
  try {
    const data = parse(partnerInput, { name: readText(form, "name"), email: readText(form, "email") || undefined, phone: readText(form, "phone") || undefined, address: readText(form, "address") || undefined, notes: readText(form, "notes") || undefined });
    await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
      const id = readText(form, "id");
      if (kind === "customer") {
        if (id) {
          const validId = parse(recordIdInput, { id }).id;
          const prior = await tx.customer.findFirst({ where: { id: validId, organizationId: actor.organizationId }, select: { name: true, email: true, phone: true, address: true, notes: true } });
          if (!prior) throw new Error("OP:Customer not found.");
          await tx.customer.updateMany({ where: { id: validId, organizationId: actor.organizationId }, data });
          const changedFields = (Object.keys(data) as (keyof typeof data)[]).filter((key) => String(prior[key] ?? "") !== String(data[key] ?? ""));
          await recordBusinessEvent(tx, actor, { type: "CUSTOMER_UPDATED", sourceEntityType: "Customer", sourceEntityId: validId, payload: { recordId: validId, name: data.name, changedFields } });
        } else {
          const created = await tx.customer.create({ data: { ...data, organizationId: actor.organizationId }, select: { id: true } });
          await recordBusinessEvent(tx, actor, { type: "CUSTOMER_CREATED", sourceEntityType: "Customer", sourceEntityId: created.id, payload: { recordId: created.id, name: data.name } });
        }
      } else {
        if (id) {
          const validId = parse(recordIdInput, { id }).id;
          const prior = await tx.supplier.findFirst({ where: { id: validId, organizationId: actor.organizationId }, select: { name: true, email: true, phone: true, address: true, notes: true } });
          if (!prior) throw new Error("OP:Supplier not found.");
          await tx.supplier.updateMany({ where: { id: validId, organizationId: actor.organizationId }, data });
          const changedFields = (Object.keys(data) as (keyof typeof data)[]).filter((key) => String(prior[key] ?? "") !== String(data[key] ?? ""));
          await recordBusinessEvent(tx, actor, { type: "SUPPLIER_UPDATED", sourceEntityType: "Supplier", sourceEntityId: validId, payload: { recordId: validId, name: data.name, changedFields } });
        } else {
          const created = await tx.supplier.create({ data: { ...data, organizationId: actor.organizationId }, select: { id: true } });
          await recordBusinessEvent(tx, actor, { type: "SUPPLIER_CREATED", sourceEntityType: "Supplier", sourceEntityId: created.id, payload: { recordId: created.id, name: data.name } });
        }
      }
    });
    revalidatePath(`/${kind === "customer" ? "customers" : "suppliers"}`); return { message: `${kind === "customer" ? "Customer" : "Supplier"} saved.` };
  } catch (error) { return failure(error); }
}
export async function saveCustomerAction(state: OperationFormState, form: FormData) { return savePartner(form, "customer"); }
export async function saveSupplierAction(state: OperationFormState, form: FormData) { return savePartner(form, "supplier"); }

export async function createWarehouseAction(_state: OperationFormState, form: FormData): Promise<OperationFormState> {
  try { const data = parse(warehouseInput, { name: readText(form, "name"), code: readText(form, "code"), address: readText(form, "address") || undefined }); await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => { const warehouse = await tx.warehouse.create({ data: { ...data, organizationId: actor.organizationId }, select: { id: true } }); await recordBusinessEvent(tx, actor, { type: "WAREHOUSE_CREATED", sourceEntityType: "Warehouse", sourceEntityId: warehouse.id, payload: { warehouseId: warehouse.id, name: data.name, code: data.code } }); }); revalidatePath("/inventory"); return { message: "Warehouse created." }; } catch (error) { return failure(error); }
}

export async function recordMovementAction(_state: OperationFormState, form: FormData): Promise<OperationFormState> {
  try {
    const data = parse(movementInput, { productId: readText(form, "productId"), warehouseId: readText(form, "warehouseId"), sourceWarehouseId: readText(form, "sourceWarehouseId") || undefined, type: readText(form, "type"), quantity: readText(form, "quantity"), unitCost: readText(form, "unitCost") || undefined, reference: readText(form, "reference") || undefined, note: readText(form, "note") || undefined, idempotencyKey: readText(form, "idempotencyKey") });
    await withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
      const prior = await tx.inventoryMovement.findFirst({ where: { organizationId: actor.organizationId, idempotencyKey: data.idempotencyKey }, select: { id: true } }); if (prior) return;
      await lockProducts(tx, actor.organizationId, [data.productId]); await lockWarehouses(tx, actor.organizationId, [data.warehouseId, ...(data.sourceWarehouseId ? [data.sourceWarehouseId] : [])]);
      const qty = amount(data.quantity);
      const productMustBeActive = data.type === "RECEIPT" || (data.type === "ADJUSTMENT" && qty.gt(0));
      const product = await tx.product.findFirst({ where: { id: data.productId, organizationId: actor.organizationId, ...(productMustBeActive ? { isActive: true } : {}) }, select: { id: true, sku: true, name: true, unit: true, reorderLevel: true } });
      if (!product) throw new Error("OP:Select a product available for this stock operation.");
      const destination = await tx.warehouse.findFirst({ where: { id: data.warehouseId, organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true } });
      if (!destination) throw new Error("OP:Select an active destination warehouse.");
      const source = data.sourceWarehouseId ? await tx.warehouse.findFirst({ where: { id: data.sourceWarehouseId, organizationId: actor.organizationId, isActive: true }, select: { id: true, name: true } }) : null;
      if (data.sourceWarehouseId && !source) throw new Error("OP:Select an active source warehouse.");
      const reducing = data.type === "ISSUE" || data.type === "TRANSFER" || (data.type === "ADJUSTMENT" && qty.lt(0)); const sourceWarehouse = data.type === "TRANSFER" ? data.sourceWarehouseId! : data.warehouseId;
      const before = await stock(tx, actor.organizationId, data.productId, sourceWarehouse);
      if (reducing && before.lt(qty.abs())) throw new Error("OP:This movement would reduce stock below zero.");
      const movement = await tx.inventoryMovement.create({ data: { ...data, organizationId: actor.organizationId, sourceWarehouseId: data.type === "TRANSFER" ? sourceWarehouse : null, quantity: data.type === "ADJUSTMENT" ? qty : qty.abs(), unitCost: data.unitCost ? amount(data.unitCost) : null, createdByUserId: actor.userId }, select: { id: true } });
      const movementPayload = { movementId: movement.id, productId: product.id, productName: product.name, warehouseId: destination.id, warehouseName: destination.name, quantity: qty.abs().toString() };
      const eventType = data.type === "RECEIPT" ? "STOCK_RECEIVED" : data.type === "ISSUE" ? "STOCK_REDUCED" : data.type === "TRANSFER" ? "STOCK_TRANSFERRED" : "STOCK_ADJUSTED";
      if (data.type === "TRANSFER") await recordBusinessEvent(tx, actor, { type: "STOCK_TRANSFERRED", sourceEntityType: "InventoryMovement", sourceEntityId: movement.id, payload: { ...movementPayload, sourceWarehouseId: source!.id, sourceWarehouseName: source!.name }, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey });
      else if (data.type === "ADJUSTMENT") await recordBusinessEvent(tx, actor, { type: "STOCK_ADJUSTED", sourceEntityType: "InventoryMovement", sourceEntityId: movement.id, payload: { ...movementPayload, direction: qty.gt(0) ? "INCREASE" : "DECREASE" }, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey });
      else await recordBusinessEvent(tx, actor, { type: eventType, sourceEntityType: "InventoryMovement", sourceEntityId: movement.id, payload: movementPayload, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey });
      const after = reducing ? await stock(tx, actor.organizationId, product.id, sourceWarehouse) : before;
      if (reducing && product.reorderLevel.gt(0) && before.gt(product.reorderLevel) && after.lte(product.reorderLevel)) {
        await recordBusinessEvent(tx, actor, { type: "INVENTORY_REORDER_THRESHOLD_REACHED", sourceEntityType: "Product", sourceEntityId: product.id, payload: { movementId: movement.id, productId: product.id, productName: product.name, sku: product.sku, warehouseId: sourceWarehouse, warehouseName: data.type === "TRANSFER" ? source!.name : destination.name, onHand: after.toString(), reorderLevel: product.reorderLevel.toString(), unit: product.unit }, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey + ":threshold" });
      }
    }); revalidatePath("/inventory"); revalidatePath("/dashboard"); return { message: "Stock movement recorded." };
  } catch (error) { return failure(error); }
}

export async function createSaleAction(_state: OperationFormState, form: FormData): Promise<OperationFormState> {
  try {
    const rawItems = JSON.parse(readText(form, "items"));
    const data = parse(saleInput, { customerId: readText(form, "customerId") || undefined, warehouseId: readText(form, "warehouseId"), discountAmount: readText(form, "discountAmount") || "0", notes: readText(form, "notes") || undefined, idempotencyKey: readText(form, "idempotencyKey"), items: rawItems });
    await withOrganizationAuthorization(["OWNER", "ADMIN", "MEMBER"], async (tx, actor) => {
      if (await tx.sale.findFirst({ where: { organizationId: actor.organizationId, idempotencyKey: data.idempotencyKey }, select: { id: true } })) return;
      await lockAndCheckStockRequirements(data.items, (ids) => lockProducts(tx, actor.organizationId, ids), (id) => stock(tx, actor.organizationId, id, data.warehouseId));
      await lockWarehouses(tx, actor.organizationId, [data.warehouseId]);
      const products = await assertActiveRecords(tx, actor.organizationId, data.items.map((item) => item.productId), data.warehouseId);
      const warehouse = await tx.warehouse.findFirstOrThrow({ where: { id: data.warehouseId, organizationId: actor.organizationId }, select: { name: true } });
      const stockBefore = new Map<string, Prisma.Decimal>();
      for (const productId of new Set(data.items.map((item) => item.productId))) stockBefore.set(productId, await stock(tx, actor.organizationId, productId, data.warehouseId));
      if (data.customerId && !(await tx.customer.findFirst({ where: { id: data.customerId, organizationId: actor.organizationId, isActive: true }, select: { id: true } }))) throw new Error("OP:Select an active customer.");
      const lines = data.items.map((item) => { const product = products.find((entry) => entry.id === item.productId); if (!product?.salePrice) throw new Error("OP:Set a sale price on each product before selling it."); return { ...item, quantity: amount(item.quantity), unitPrice: product.salePrice, lineTotal: lineTotal(item.quantity, product.salePrice.toString()) }; });
      const subtotal = sumAmounts(lines.map((line) => line.lineTotal)); const discountAmount = amount(data.discountAmount); if (discountAmount.gt(subtotal)) throw new Error("OP:Discount cannot exceed the subtotal.");
      const organization = await tx.organization.findUniqueOrThrow({ where: { id: actor.organizationId }, select: { defaultCurrency: true } });
      const sale = await tx.sale.create({ data: { organizationId: actor.organizationId, customerId: data.customerId, warehouseId: data.warehouseId, saleNumber: `S-${randomUUID().slice(0, 8).toUpperCase()}`, currency: organization.defaultCurrency, subtotal, discountAmount, taxAmount: new Prisma.Decimal(0), totalAmount: subtotal.sub(discountAmount), notes: data.notes, idempotencyKey: data.idempotencyKey, items: { create: lines.map(({ productId, quantity, unitPrice, lineTotal: total }) => ({ organizationId: actor.organizationId, productId, quantity, unitPrice, lineTotal: total })) } }, include: { items: true } });
      for (const item of sale.items) await tx.inventoryMovement.create({ data: { organizationId: actor.organizationId, productId: item.productId, warehouseId: data.warehouseId, type: "ISSUE", quantity: item.quantity, reference: sale.saleNumber, note: `Sale ${sale.saleNumber}`, saleItemId: item.id, createdByUserId: actor.userId } });
      await tx.sale.update({ where: { id: sale.id }, data: { status: "CONFIRMED" } });
      const salePayload = { saleId: sale.id, saleNumber: sale.saleNumber, ...(data.customerId ? { customerId: data.customerId } : {}), productIds: [...new Set(sale.items.map((item) => item.productId))], totalAmount: sale.totalAmount.toString(), currency: sale.currency.trim(), itemCount: sale.items.length };
      await recordBusinessEvent(tx, actor, { type: "SALE_CREATED", sourceEntityType: "Sale", sourceEntityId: sale.id, payload: salePayload, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey });
      await recordBusinessEvent(tx, actor, { type: "SALE_CONFIRMED", sourceEntityType: "Sale", sourceEntityId: sale.id, payload: salePayload, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey });
      for (const item of sale.items) {
        const movement = await tx.inventoryMovement.findFirstOrThrow({ where: { organizationId: actor.organizationId, saleItemId: item.id }, select: { id: true } });
        const product = products.find((entry) => entry.id === item.productId)!;
        await recordBusinessEvent(tx, actor, { type: "STOCK_REDUCED", sourceEntityType: "InventoryMovement", sourceEntityId: movement.id, payload: { movementId: movement.id, productId: item.productId, productName: product.name, warehouseId: data.warehouseId, warehouseName: warehouse.name, quantity: item.quantity.toString() }, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey + ":sale-item:" + item.id });
      }
      for (const productId of new Set(sale.items.map((item) => item.productId))) {
        const product = products.find((entry) => entry.id === productId)!;
        const before = stockBefore.get(productId)!;
        const after = await stock(tx, actor.organizationId, productId, data.warehouseId);
        const full = await tx.product.findFirstOrThrow({ where: { id: productId, organizationId: actor.organizationId }, select: { reorderLevel: true, unit: true } });
        if (full.reorderLevel.gt(0) && before.gt(full.reorderLevel) && after.lte(full.reorderLevel)) {
          const movement = await tx.inventoryMovement.findFirstOrThrow({ where: { organizationId: actor.organizationId, saleItemId: { in: sale.items.filter((item) => item.productId === productId).map((item) => item.id) } }, orderBy: { createdAt: "desc" }, select: { id: true } });
          await recordBusinessEvent(tx, actor, { type: "INVENTORY_REORDER_THRESHOLD_REACHED", sourceEntityType: "Product", sourceEntityId: productId, payload: { movementId: movement.id, productId, productName: product.name, sku: product.sku, warehouseId: data.warehouseId, warehouseName: warehouse.name, onHand: after.toString(), reorderLevel: full.reorderLevel.toString(), unit: full.unit }, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey + ":threshold:" + productId });
        }
      }
    }); revalidatePath("/sales"); revalidatePath("/inventory"); revalidatePath("/dashboard"); return { message: "Sale confirmed and stock updated." };
  } catch (error) { return failure(error); }
}

export async function createPurchaseAction(_state: OperationFormState, form: FormData): Promise<OperationFormState> {
  try {
    const data = parse(purchaseInput, { supplierId: readText(form, "supplierId"), warehouseId: readText(form, "warehouseId"), notes: readText(form, "notes") || undefined, idempotencyKey: readText(form, "idempotencyKey"), items: JSON.parse(readText(form, "items")) });
    await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
      if (await tx.purchase.findFirst({ where: { organizationId: actor.organizationId, idempotencyKey: data.idempotencyKey }, select: { id: true } })) return;
      await lockProducts(tx, actor.organizationId, data.items.map((item) => item.productId)); await lockWarehouses(tx, actor.organizationId, [data.warehouseId]); await assertActiveRecords(tx, actor.organizationId, data.items.map((item) => item.productId), data.warehouseId);
      if (!(await tx.supplier.findFirst({ where: { id: data.supplierId, organizationId: actor.organizationId, isActive: true }, select: { id: true } }))) throw new Error("OP:Select an active supplier.");
      const lines = data.items.map((item) => ({ ...item, quantity: amount(item.quantity), unitCost: amount(item.unitCost), lineTotal: lineTotal(item.quantity, item.unitCost) })); const subtotal = sumAmounts(lines.map((line) => line.lineTotal)); const organization = await tx.organization.findUniqueOrThrow({ where: { id: actor.organizationId }, select: { defaultCurrency: true } });
      await tx.purchase.create({ data: { organizationId: actor.organizationId, supplierId: data.supplierId, warehouseId: data.warehouseId, purchaseNumber: `P-${randomUUID().slice(0, 8).toUpperCase()}`, status: "DRAFT", currency: organization.defaultCurrency, subtotal, totalAmount: subtotal, notes: data.notes, idempotencyKey: data.idempotencyKey, items: { create: lines.map(({ productId, quantity, unitCost, lineTotal: total }) => ({ organizationId: actor.organizationId, productId, quantity, unitCost, lineTotal: total })) } } });
      const purchase = await tx.purchase.findFirstOrThrow({ where: { organizationId: actor.organizationId, idempotencyKey: data.idempotencyKey }, include: { _count: { select: { items: true } } } });
      const purchasePayload = { purchaseId: purchase.id, purchaseNumber: purchase.purchaseNumber, supplierId: purchase.supplierId, totalAmount: purchase.totalAmount.toString(), currency: purchase.currency.trim(), itemCount: purchase._count.items };
      await recordBusinessEvent(tx, actor, { type: "PURCHASE_CREATED", sourceEntityType: "Purchase", sourceEntityId: purchase.id, payload: purchasePayload, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey });
    }); revalidatePath("/purchases"); return { message: "Purchase draft recorded. Receive it to add stock." };
  } catch (error) { return failure(error); }
}

export async function transitionAction(form: FormData): Promise<void> {
  const { kind, transition: action, id } = parse(transitionInput, { kind: readText(form, "kind"), transition: readText(form, "transition"), id: readText(form, "id") });
  const allowedRoles = kind === "purchase" ? ["OWNER", "ADMIN"] as const : ["OWNER", "ADMIN", "MEMBER"] as const;
  await withOrganizationAuthorization(allowedRoles, async (tx, actor) => {
    if (kind === "sale") {
      await tx.$queryRaw`SELECT "id" FROM "Sale" WHERE "id" = ${id}::uuid AND "organizationId" = ${actor.organizationId}::uuid FOR UPDATE`;
      const sale = await tx.sale.findFirst({ where: { id, organizationId: actor.organizationId }, include: { items: true } }); if (!sale) throw new Error("OP:Record not found.");
      if (action === "cancel" && sale.status === "DRAFT") await tx.sale.update({ where: { id }, data: { status: "CANCELLED" } });
      else if (action === "fulfill" && sale.status === "CONFIRMED") await tx.sale.update({ where: { id }, data: { status: "FULFILLED" } });
      else throw new Error("OP:This sale can no longer be changed.");
    } else if (kind === "purchase") {
      await tx.$queryRaw`SELECT "id" FROM "Purchase" WHERE "id" = ${id}::uuid AND "organizationId" = ${actor.organizationId}::uuid FOR UPDATE`;
      const purchase = await tx.purchase.findFirst({ where: { id, organizationId: actor.organizationId }, include: { items: true } }); if (!purchase) throw new Error("OP:Record not found.");
      if (action === "cancel" && purchase.status === "DRAFT") await tx.purchase.update({ where: { id }, data: { status: "CANCELLED" } });
      else if (action === "receive" && purchase.status === "DRAFT") {
        await lockProducts(tx, actor.organizationId, purchase.items.map((item) => item.productId));
        await lockWarehouses(tx, actor.organizationId, [purchase.warehouseId]);
        await assertActiveRecords(tx, actor.organizationId, purchase.items.map((item) => item.productId), purchase.warehouseId);
        for (const item of purchase.items) await tx.inventoryMovement.create({ data: { organizationId: actor.organizationId, productId: item.productId, warehouseId: purchase.warehouseId, type: "RECEIPT", quantity: item.quantity, unitCost: item.unitCost, reference: purchase.purchaseNumber, note: `Purchase ${purchase.purchaseNumber}`, purchaseItemId: item.id, createdByUserId: actor.userId } });
        await tx.purchase.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date() } });
        const warehouse = await tx.warehouse.findFirstOrThrow({ where: { id: purchase.warehouseId, organizationId: actor.organizationId }, select: { name: true } });
        const purchasePayload = { purchaseId: purchase.id, purchaseNumber: purchase.purchaseNumber, supplierId: purchase.supplierId, totalAmount: purchase.totalAmount.toString(), currency: purchase.currency.trim(), itemCount: purchase.items.length };
        await recordBusinessEvent(tx, actor, { type: "PURCHASE_RECEIVED", sourceEntityType: "Purchase", sourceEntityId: purchase.id, payload: purchasePayload, correlationId: purchase.idempotencyKey ?? undefined, idempotencyKey: purchase.idempotencyKey ?? undefined });
        for (const item of purchase.items) {
          const movement = await tx.inventoryMovement.findFirstOrThrow({ where: { organizationId: actor.organizationId, purchaseItemId: item.id }, select: { id: true } });
          const product = await tx.product.findFirstOrThrow({ where: { id: item.productId, organizationId: actor.organizationId }, select: { name: true } });
          await recordBusinessEvent(tx, actor, { type: "STOCK_RECEIVED", sourceEntityType: "InventoryMovement", sourceEntityId: movement.id, payload: { movementId: movement.id, productId: item.productId, productName: product.name, warehouseId: purchase.warehouseId, warehouseName: warehouse.name, quantity: item.quantity.toString() }, correlationId: purchase.idempotencyKey ?? undefined, idempotencyKey: (purchase.idempotencyKey ?? purchase.id) + ":receipt:" + item.id });
        }
      } else throw new Error("OP:This purchase can no longer be changed.");
    } else throw new Error("OP:Unsupported operation.");
  });
  revalidatePath("/sales"); revalidatePath("/purchases"); revalidatePath("/inventory"); revalidatePath("/dashboard");
}

export async function createExpenseAction(_state: OperationFormState, form: FormData): Promise<OperationFormState> {
  try {
    const data = parse(expenseInput, { category: readText(form, "category"), description: readText(form, "description"), amount: readText(form, "amount"), supplierId: readText(form, "supplierId") || undefined, occurredAt: readText(form, "occurredAt"), notes: readText(form, "notes") || undefined, idempotencyKey: readText(form, "idempotencyKey") });
    await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
      if (await tx.expense.findFirst({ where: { organizationId: actor.organizationId, idempotencyKey: data.idempotencyKey }, select: { id: true } })) return;
      if (data.supplierId && !(await tx.supplier.findFirst({ where: { id: data.supplierId, organizationId: actor.organizationId, isActive: true }, select: { id: true } }))) throw new Error("OP:Select an active supplier.");
      const currency = await tx.organization.findUniqueOrThrow({ where: { id: actor.organizationId }, select: { defaultCurrency: true } });
      const expense = await tx.expense.create({ data: { organizationId: actor.organizationId, supplierId: data.supplierId, category: data.category, description: data.description, amount: amount(data.amount), currency: currency.defaultCurrency, occurredAt: data.occurredAt, notes: data.notes, idempotencyKey: data.idempotencyKey }, select: { id: true } });
      await recordBusinessEvent(tx, actor, { type: "EXPENSE_RECORDED", sourceEntityType: "Expense", sourceEntityId: expense.id, payload: { expenseId: expense.id, category: data.category, amount: amount(data.amount).toString(), currency: currency.defaultCurrency.trim(), ...(data.supplierId ? { supplierId: data.supplierId } : {}) }, correlationId: data.idempotencyKey, idempotencyKey: data.idempotencyKey });
    }); revalidatePath("/expenses"); revalidatePath("/dashboard"); return { message: "Expense recorded." };
  } catch (error) { return failure(error); }
}
