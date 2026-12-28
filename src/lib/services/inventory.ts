import { db, nowIso, sqlDaysAgo, tx } from "@/lib/db";
import { BusinessError, type Actor } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { staffAlert } from "@/lib/services/notifications";

/**
 * Live stock management – Annexe A12.
 *
 * One stock record per variant (inventory table) shared by the website and
 * the store POS. Every change goes through `applyMovement`, which
 *   1. updates on-hand / reserved with a CONDITIONAL update so the database
 *      constraints (reserved ≤ on hand, both ≥ 0) can never be broken,
 *   2. writes the stock history row (date/time, user or process, quantity,
 *      reason, related order number),
 *   3. raises a low-stock alert when available stock falls to the threshold.
 *
 * | Event                                   | on hand | reserved |
 * |-----------------------------------------|---------|----------|
 * | Order placed                            |   0     |   +q     |
 * | Order confirmed                         |  −q     |   −q     |
 * | Cancelled before confirmation           |   0     |   −q     |
 * | Cancelled after confirmation / RTS      |  +q     |    0     |
 * | Return received (resellable)            |  +q     |    0     |
 * | POS sale                                |  −q     |    0     |
 * | Supplier delivery                       |  +q     |    0     |
 * | Manual adjustment (with reason)         |  ±q     |    0     |
 */

export type MovementType =
  | "ORDER_PLACED"
  | "ORDER_CONFIRMED"
  | "ORDER_AMENDED"
  | "CANCELLED_BEFORE_CONFIRMATION"
  | "CANCELLED_AFTER_CONFIRMATION"
  | "RETURNED_TO_SENDER"
  | "RETURN_RESTOCKED"
  | "POS_SALE"
  | "SUPPLIER_DELIVERY"
  | "MANUAL_ADJUSTMENT"
  | "INITIAL_STOCK";

export interface StockLevel {
  variantId: number;
  onHand: number;
  reserved: number;
  available: number;
}

export async function getStock(variantId: number): Promise<StockLevel> {
  const row = await db().prepare("SELECT stock_on_hand, stock_reserved FROM inventory WHERE variant_id = ?").get(variantId) as
    | { stock_on_hand: number; stock_reserved: number }
    | undefined;
  if (!row) return { variantId, onHand: 0, reserved: 0, available: 0 };
  return { variantId, onHand: row.stock_on_hand, reserved: row.stock_reserved, available: row.stock_on_hand - row.stock_reserved };
}

export async function getStockMap(variantIds: number[]): Promise<Map<number, StockLevel>> {
  const map = new Map<number, StockLevel>();
  if (variantIds.length === 0) return map;
  const rows = await db()
    .prepare(`SELECT variant_id, stock_on_hand, stock_reserved FROM inventory WHERE variant_id IN (${variantIds.map(() => "?").join(",")})`)
    .all(...variantIds) as { variant_id: number; stock_on_hand: number; stock_reserved: number }[];
  for (const r of rows) map.set(r.variant_id, { variantId: r.variant_id, onHand: r.stock_on_hand, reserved: r.stock_reserved, available: r.stock_on_hand - r.stock_reserved });
  for (const id of variantIds) if (!map.has(id)) map.set(id, { variantId: id, onHand: 0, reserved: 0, available: 0 });
  return map;
}

/** Customer-facing availability text (A12). */
export async function availabilityLabel(available: number): Promise<{ label: string; tone: "out" | "low" | "in" }> {
  if (available <= 0) return { label: "Out of stock", tone: "out" };
  if (available <= (await getSettings()).lowStockThreshold) return { label: `Only ${available} left`, tone: "low" };
  return { label: "In stock", tone: "in" };
}

export interface MovementInput {
  variantId: number;
  type: MovementType;
  onHandChange: number;
  reservedChange: number;
  reason: string;
  actor: Actor;
  orderId?: number | null;
  orderNumber?: string | null;
}

/** Must be called inside a transaction (see `tx`). Throws BusinessError if stock rules would be broken. */
export async function applyMovement(m: MovementInput): Promise<StockLevel> {
  const before = await getStock(m.variantId);
  const exists = await db().prepare("SELECT 1 FROM inventory WHERE variant_id = ?").get(m.variantId);
  if (!exists) await db().prepare("INSERT INTO inventory (variant_id, stock_on_hand, stock_reserved, updated_at) VALUES (?, 0, 0, ?)").run(m.variantId, nowIso());

  // Conditional update: the WHERE clause guarantees available stock never goes negative.
  const result = await db()
    .prepare(
      `UPDATE inventory
          SET stock_on_hand = stock_on_hand + @dOn,
              stock_reserved = stock_reserved + @dRes,
              updated_at = @now
        WHERE variant_id = @id
          AND stock_on_hand + @dOn >= 0
          AND stock_reserved + @dRes >= 0
          AND (stock_on_hand + @dOn) - (stock_reserved + @dRes) >= 0`,
    )
    .run({ id: m.variantId, dOn: m.onHandChange, dRes: m.reservedChange, now: nowIso() });

  if (result.changes !== 1) {
    const sku = (await db().prepare("SELECT sku FROM product_variants WHERE id = ?").get(m.variantId) as { sku: string } | undefined)?.sku;
    throw new BusinessError(
      m.type === "ORDER_PLACED" || m.type === "POS_SALE"
        ? `Sorry, ${sku ?? "this item"} is no longer available in the quantity requested (only ${Math.max(0, before.available)} available).`
        : `Stock for ${sku ?? "this item"} cannot change by that amount (on hand ${before.onHand}, reserved ${before.reserved}).`,
      "OUT_OF_STOCK",
    );
  }

  const after = await getStock(m.variantId);
  await db()
    .prepare(
      `INSERT INTO stock_movements (variant_id, movement_type, on_hand_change, reserved_change, on_hand_after, reserved_after,
                                    reason, order_id, order_number, actor_type, actor_id, actor_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      m.variantId,
      m.type,
      m.onHandChange,
      m.reservedChange,
      after.onHand,
      after.reserved,
      m.reason,
      m.orderId ?? null,
      m.orderNumber ?? null,
      m.actor.type,
      m.actor.id,
      m.actor.label,
      nowIso(),
    );

  const threshold = (await getSettings()).lowStockThreshold;
  if (after.available <= threshold && before.available > threshold) {
    const v = await db()
      .prepare("SELECT v.sku, p.name, v.colour, v.size_label FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?")
      .get(m.variantId) as { sku: string; name: string; colour: string; size_label: string | null };
    await staffAlert(
      "LOW_STOCK",
      `Low stock: ${v.name} – ${v.colour}${v.size_label ? ` ${v.size_label}` : ""} (${v.sku}) has ${after.available} available.`,
      { variantId: m.variantId },
    );
  }
  return after;
}

// ---------------------------------------------------------------------------
// Staff operations (each runs in its own transaction)
// ---------------------------------------------------------------------------

export async function recordPosSale(items: { variantId: number; quantity: number }[], storeName: string, actor: Actor) {
  if (items.length === 0) throw new BusinessError("Add at least one item to the sale.");
  return await tx(async () => {
    let total = 0;
    const saleId = Number(
      (await db().prepare("INSERT INTO pos_sales (store_name, staff_label, total_pkr, created_at) VALUES (?, ?, 0, ?)").run(storeName, actor.label, nowIso()))
        .lastInsertRowid,
    );
    for (const item of items) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new BusinessError("Quantities must be whole numbers of at least 1.");
      const price = await db()
        .prepare("SELECT COALESCE(p.sale_price_pkr_minor, p.price_pkr_minor) AS price FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?")
        .get(item.variantId) as { price: number } | undefined;
      if (!price) throw new BusinessError("Unknown SKU.");
      await applyMovement({
        variantId: item.variantId,
        type: "POS_SALE",
        onHandChange: -item.quantity,
        reservedChange: 0,
        reason: `In-store sale at ${storeName} (POS #${saleId})`,
        actor,
      });
      await db().prepare("INSERT INTO pos_sale_items (pos_sale_id, variant_id, quantity, unit_price_pkr) VALUES (?, ?, ?, ?)").run(saleId, item.variantId, item.quantity, price.price);
      total += price.price * item.quantity;
    }
    await db().prepare("UPDATE pos_sales SET total_pkr = ? WHERE id = ?").run(total, saleId);
    return saleId;
  });
}

export async function recordSupplierDelivery(input: {
  supplierId: number;
  reference: string;
  notes?: string;
  items: { variantId: number; quantity: number }[];
  actor: Actor;
}) {
  if (!input.reference.trim()) throw new BusinessError("Enter the supplier's delivery reference.");
  if (input.items.length === 0) throw new BusinessError("Add at least one SKU to the delivery.");
  return await tx(async () => {
    const deliveryId = Number(
      (await db()
        .prepare("INSERT INTO supplier_deliveries (supplier_id, reference, received_by, received_at, notes) VALUES (?, ?, ?, ?, ?)")
        .run(input.supplierId, input.reference.trim(), input.actor.label, nowIso(), input.notes ?? null)).lastInsertRowid,
    );
    for (const item of input.items) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new BusinessError("Quantities must be whole numbers of at least 1.");
      await db().prepare("INSERT INTO supplier_delivery_items (delivery_id, variant_id, quantity) VALUES (?, ?, ?)").run(deliveryId, item.variantId, item.quantity);
      await applyMovement({
        variantId: item.variantId,
        type: "SUPPLIER_DELIVERY",
        onHandChange: item.quantity,
        reservedChange: 0,
        reason: `Supplier delivery ${input.reference.trim()}`,
        actor: input.actor,
      });
    }
    return deliveryId;
  });
}

export async function adjustStock(input: { variantId: number; change: number; reason: string; actor: Actor }) {
  if (!Number.isInteger(input.change) || input.change === 0) throw new BusinessError("Enter a whole-number change other than zero.");
  if (input.reason.trim().length < 3) throw new BusinessError("A reason is required for every manual adjustment.");
  return await tx(async () =>
    await applyMovement({
      variantId: input.variantId,
      type: "MANUAL_ADJUSTMENT",
      onHandChange: input.change,
      reservedChange: 0,
      reason: input.reason.trim(),
      actor: input.actor,
    }),
  );
}

export interface ReorderRow {
  variantId: number;
  sku: string;
  productName: string;
  productCode: string;
  colour: string;
  sizeLabel: string | null;
  onHand: number;
  reserved: number;
  available: number;
  sold30: number;
}

/** Reorder report – every variant with available stock at or below the threshold (A12). */
export async function reorderReport(): Promise<ReorderRow[]> {
  const threshold = (await getSettings()).lowStockThreshold;
  return await db()
    .prepare(
      `SELECT v.id AS "variantId", v.sku, p.name AS "productName", p.code AS "productCode", v.colour, v.size_label AS "sizeLabel",
              i.stock_on_hand AS "onHand", i.stock_reserved AS reserved, (i.stock_on_hand - i.stock_reserved) AS available,
              COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id
                         WHERE oi.variant_id = v.id AND o.status <> 'CANCELLED' AND o.placed_at >= ${sqlDaysAgo(30)}), 0) AS sold30
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
         JOIN inventory i ON i.variant_id = v.id
        WHERE v.status = 'ACTIVE' AND p.status <> 'DISCONTINUED' AND (i.stock_on_hand - i.stock_reserved) <= ?
        ORDER BY available ASC, sold30 DESC, v.id`,
    )
    .all(threshold) as ReorderRow[];
}
