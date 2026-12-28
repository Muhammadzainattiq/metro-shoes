import { db, nowIso, tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { applyMovement } from "@/lib/services/inventory";
import type { Actor } from "@/lib/errors";

/**
 * Back-office data maintenance (A14): products, variants, categories, promotions,
 * alerts and the audit trail. Stock never changes here directly – only through
 * inventory movements so the history stays complete (A12).
 */

export async function audit(actor: string, action: string, entity: string, entityId: string | number | null, details?: unknown) {
  await db()
    .prepare("INSERT INTO audit_log (actor, action, entity, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(actor, action, entity, entityId == null ? null : String(entityId), details === undefined ? null : JSON.stringify(details), nowIso());
}

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 80);

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
export interface ProductInput {
  code: string;
  name: string;
  subcategoryId: number;
  description: string;
  details: string;
  colourFamily: string;
  pricePkr: number;
  salePricePkr: number | null;
  status: "ACTIVE" | "HIDDEN" | "DISCONTINUED";
  sizeType: "SHOE" | "BELT" | "NONE";
  isNew: boolean;
  isFeatured: boolean;
  collection: string;
  isPierced: boolean;
}

async function validateProduct(p: ProductInput) {
  if (!/^MS-[A-Z]{2}-\d{3}$/.test(p.code)) throw new BusinessError("Product code must look like MS-HL-101.");
  if (p.name.trim().length < 3) throw new BusinessError("Enter a product name.");
  if (!Number.isInteger(p.pricePkr) || p.pricePkr <= 0) throw new BusinessError("Enter a regular price greater than zero.");
  if (p.salePricePkr != null && (p.salePricePkr <= 0 || p.salePricePkr >= p.pricePkr)) throw new BusinessError("The sale price must be lower than the regular price.");
  const sub = await db().prepare("SELECT id, parent_id FROM categories WHERE id = ? AND parent_id IS NOT NULL").get(p.subcategoryId) as { id: number; parent_id: number } | undefined;
  if (!sub) throw new BusinessError("Choose a subcategory.");
  return sub;
}

export async function saveProduct(p: ProductInput, actor: Actor, id?: number): Promise<number> {
  const sub = await validateProduct(p);
  return await tx(async () => {
    const vals = {
      code: p.code, name: p.name.trim(), cat: sub.parent_id, sub: sub.id, description: p.description.trim(), details: p.details.trim() || null,
      family: p.colourFamily.trim() || null, price: p.pricePkr, sale: p.salePricePkr, status: p.status, sizeType: p.sizeType,
      isNew: p.isNew ? 1 : 0, featured: p.isFeatured ? 1 : 0, collection: p.collection.trim() || null, pierced: p.isPierced ? 1 : 0, now: nowIso(),
    };
    let productId = id;
    if (id) {
      const before = await db().prepare("SELECT price_pkr_minor, sale_price_pkr_minor, status FROM products WHERE id = ?").get(id);
      if (!before) throw new BusinessError("Product not found.");
      await db().prepare(
        `UPDATE products SET code=@code, name=@name, category_id=@cat, subcategory_id=@sub, description=@description, details=@details, colour_family=@family,
           price_pkr_minor=@price, sale_price_pkr_minor=@sale, status=@status, size_type=@sizeType, is_new_arrival=@isNew, is_featured=@featured,
           collection=@collection, is_pierced_jewellery=@pierced, updated_at=@now WHERE id=@id`,
      ).run({ ...vals, id });
      await audit(actor.label, "UPDATE", "product", id, { before, after: { price: vals.price, sale: vals.sale, status: vals.status } });
    } else {
      if (await db().prepare("SELECT 1 FROM products WHERE code = ?").get(p.code)) throw new BusinessError("That product code is already in use.");
      let slug = slugify(p.name);
      if (await db().prepare("SELECT 1 FROM products WHERE slug = ?").get(slug)) slug = `${slug}-${p.code.slice(-3)}`;
      productId = Number(
        (await db().prepare(
          `INSERT INTO products (code, slug, name, category_id, subcategory_id, description, details, colour_family, price_pkr_minor, sale_price_pkr_minor,
             status, size_type, is_new_arrival, is_featured, collection, is_pierced_jewellery, created_at, updated_at)
           VALUES (@code, @slug, @name, @cat, @sub, @description, @details, @family, @price, @sale, @status, @sizeType, @isNew, @featured, @collection, @pierced, @now, @now)`,
        ).run({ ...vals, slug })).lastInsertRowid,
      );
      await audit(actor.label, "CREATE", "product", productId, { code: p.code });
    }
    return productId!;
  });
}

export async function addVariant(input: { productId: number; sku: string; colour: string; colourHex: string; sizeLabel: string; material: string; openingStock: number; actor: Actor }) {
  const sku = input.sku.trim().toUpperCase();
  if (!/^MS-[A-Z0-9-]+$/.test(sku)) throw new BusinessError("SKU must start with MS- and use capital letters, numbers and dashes.");
  if (!input.colour.trim()) throw new BusinessError("Enter a colour.");
  if (await db().prepare("SELECT 1 FROM product_variants WHERE sku = ?").get(sku)) throw new BusinessError("That SKU already exists.");
  const product = await db().prepare("SELECT size_type FROM products WHERE id = ?").get(input.productId) as { size_type: string } | undefined;
  if (!product) throw new BusinessError("Product not found.");
  let sizeLabel: string | null = input.sizeLabel.trim() || null;
  let uk: number | null = null;
  if (product.size_type === "SHOE") {
    const n = Number.parseFloat((sizeLabel ?? "").replace(/^UK\s*/i, ""));
    const allowed = await db().prepare("SELECT 1 FROM size_guide WHERE uk_size = ?").get(n);
    if (!allowed) throw new BusinessError("Shoe sizes must be a UK size listed in the size guide (3–8, half sizes allowed).");
    uk = n;
    sizeLabel = `UK ${Number.isInteger(n) ? n : n.toFixed(1)}`;
  } else if (product.size_type === "BELT") {
    if (!["S", "M", "L"].includes((sizeLabel ?? "").toUpperCase())) throw new BusinessError("Belt sizes are S, M or L.");
    sizeLabel = sizeLabel!.toUpperCase();
  } else sizeLabel = null;
  if (!Number.isInteger(input.openingStock) || input.openingStock < 0) throw new BusinessError("Opening stock must be zero or more.");
  return await tx(async () => {
    const id = Number(
      (await db().prepare("INSERT INTO product_variants (product_id, sku, colour, colour_hex, size_label, uk_size, material) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(input.productId, sku, input.colour.trim(), input.colourHex.trim() || null, sizeLabel, uk, input.material.trim() || null)).lastInsertRowid,
    );
    await db().prepare("INSERT INTO inventory (variant_id, stock_on_hand, stock_reserved, updated_at) VALUES (?, 0, 0, ?)").run(id, nowIso());
    if (input.openingStock > 0)
      await applyMovement({ variantId: id, type: "INITIAL_STOCK", onHandChange: input.openingStock, reservedChange: 0, reason: "Opening stock for new SKU", actor: input.actor });
    await audit(input.actor.label, "CREATE", "variant", id, { sku });
    return id;
  });
}

export async function setVariantStatus(variantId: number, status: "ACTIVE" | "DISCONTINUED", actor: Actor) {
  await db().prepare("UPDATE product_variants SET status = ? WHERE id = ?").run(status, variantId);
  await audit(actor.label, status === "ACTIVE" ? "REACTIVATE" : "DISCONTINUE", "variant", variantId);
}

export async function addImage(productId: number, url: string, alt: string, actor: Actor) {
  if (!/^\/images\/[\w/.-]+\.(jpg|jpeg|png|webp|avif)$/i.test(url.trim()) && !/^https:\/\/images\.unsplash\.com\//.test(url.trim()))
    throw new BusinessError("Use an image path under /images/ (e.g. /images/catalogue/heel-black-pump.jpg).");
  const next = (await db().prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 n FROM product_images WHERE product_id = ?").get(productId) as { n: number }).n;
  await db().prepare("INSERT INTO product_images (product_id, url, alt, sort_order) VALUES (?, ?, ?, ?)").run(productId, url.trim(), alt.trim() || "Product image", next);
  await audit(actor.label, "ADD_IMAGE", "product", productId, { url });
}

export async function removeImage(imageId: number, actor: Actor) {
  await db().prepare("DELETE FROM product_images WHERE id = ?").run(imageId);
  await audit(actor.label, "REMOVE_IMAGE", "product_image", imageId);
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export async function saveCategory(input: { id?: number; parentId: number | null; name: string; description: string; isActive: boolean; sortOrder: number }, actor: Actor) {
  if (input.name.trim().length < 2) throw new BusinessError("Enter a category name.");
  if (input.id) {
    await db().prepare("UPDATE categories SET name = ?, description = ?, is_active = ?, sort_order = ? WHERE id = ?").run(input.name.trim(), input.description.trim() || null, input.isActive ? 1 : 0, input.sortOrder, input.id);
    await audit(actor.label, "UPDATE", "category", input.id, { active: input.isActive });
    return input.id;
  }
  const slug = slugify(input.name);
  if (await db().prepare("SELECT 1 FROM categories WHERE parent_id IS NOT DISTINCT FROM ? AND slug = ?").get(input.parentId, slug)) throw new BusinessError("A category with that name already exists here.");
  const id = Number((await db().prepare("INSERT INTO categories (parent_id, slug, name, description, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)").run(input.parentId, slug, input.name.trim(), input.description.trim() || null, input.sortOrder, input.isActive ? 1 : 0)).lastInsertRowid);
  await audit(actor.label, "CREATE", "category", id, { slug });
  return id;
}

// ---------------------------------------------------------------------------
// Promotions
// ---------------------------------------------------------------------------
export async function listPromoAdmin() {
  return await db()
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM promo_redemptions r WHERE r.promo_id = p.id AND r.voided_at IS NULL) AS used FROM promo_codes p ORDER BY p.created_at DESC`,
    )
    .all() as {
    id: number; code: string; description: string | null; discount_type: "PERCENT" | "FIXED"; value: number; starts_at: string; ends_at: string;
    min_spend_pkr_minor: number | null; total_usage_limit: number | null; per_customer_limit: number | null; is_active: number; used: number;
  }[];
}

export async function createPromo(input: { code: string; description: string; type: "PERCENT" | "FIXED"; value: number; startsAt: string; endsAt: string; minSpend: number | null; totalLimit: number | null; perCustomer: number | null }, actor: Actor) {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new BusinessError("Codes are 3–20 capital letters or numbers.");
  if (!Number.isInteger(input.value) || input.value <= 0) throw new BusinessError("Enter a discount value greater than zero.");
  if (input.type === "PERCENT" && input.value > 10000) throw new BusinessError("A percentage cannot exceed 100%.");
  if (!input.startsAt || !input.endsAt || input.endsAt <= input.startsAt) throw new BusinessError("The end date must be after the start date.");
  if (await db().prepare("SELECT 1 FROM promo_codes WHERE code = ?").get(code)) throw new BusinessError("That code already exists.");
  const id = Number(
    (await db().prepare(
      `INSERT INTO promo_codes (code, description, discount_type, value, starts_at, ends_at, min_spend_pkr_minor, total_usage_limit, per_customer_limit, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    ).run(code, input.description.trim() || null, input.type, input.value, input.startsAt, input.endsAt, input.minSpend, input.totalLimit, input.perCustomer, nowIso())).lastInsertRowid,
  );
  await audit(actor.label, "CREATE", "promo", id, { code });
  return id;
}

export async function setPromoActive(id: number, active: boolean, actor: Actor) {
  await db().prepare("UPDATE promo_codes SET is_active = ? WHERE id = ?").run(active ? 1 : 0, id);
  await audit(actor.label, active ? "ACTIVATE" : "DEACTIVATE", "promo", id);
}

// ---------------------------------------------------------------------------
// Alerts, customers, staff, logs
// ---------------------------------------------------------------------------
export async function alerts(limit = 30, unreadOnly = false) {
  return await db()
    .prepare(
      `SELECT a.*, o.order_number FROM staff_alerts a LEFT JOIN orders o ON o.id = a.order_id ${unreadOnly ? "WHERE a.is_read = 0" : ""} ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    )
    .all(limit) as { id: number; type: string; message: string; order_id: number | null; order_number: string | null; variant_id: number | null; is_read: number; created_at: string }[];
}
export const unreadAlertCount = async () => (await db().prepare("SELECT COUNT(*) n FROM staff_alerts WHERE is_read = 0").get() as { n: number }).n;
export async function markAlertsRead(ids?: number[]) {
  if (ids?.length) await db().prepare(`UPDATE staff_alerts SET is_read = 1 WHERE id IN (${ids.map(() => "?").join(",")})`).run(...ids);
  else await db().prepare("UPDATE staff_alerts SET is_read = 1").run();
}

export async function listCustomers(q?: string) {
  const like = `%${q ?? ""}%`;
  return await db()
    .prepare(
      `SELECT c.id, c.full_name, c.email, c.mobile, c.region, c.failed_attempts, c.locked_until, c.is_active, c.created_at,
              (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS orders
         FROM customers c WHERE c.full_name ILIKE ? OR c.email ILIKE ? OR c.mobile ILIKE ? ORDER BY c.created_at DESC LIMIT 200`,
    )
    .all(like, like, like) as { id: number; full_name: string; email: string; mobile: string; region: string; failed_attempts: number; locked_until: string | null; is_active: number; created_at: string; orders: number }[];
}

export async function listStaff() {
  return await db().prepare("SELECT id, full_name, email, role, is_active, failed_attempts, locked_until, last_login_at FROM staff ORDER BY role, full_name").all() as {
    id: number; full_name: string; email: string; role: "ORDER_HANDLER" | "WAREHOUSE" | "ADMIN"; is_active: number; failed_attempts: number; locked_until: string | null; last_login_at: string | null;
  }[];
}

export interface InventoryRow {
  variantId: number; sku: string; productId: number; productName: string; productCode: string; colour: string; sizeLabel: string | null; material: string | null;
  variantStatus: string; productStatus: string; onHand: number; reserved: number; available: number;
}
export async function inventoryList(q?: string, lowOnly = false, threshold = 5): Promise<InventoryRow[]> {
  const like = `%${q ?? ""}%`;
  return await db()
    .prepare(
      `SELECT v.id AS "variantId", v.sku, p.id AS "productId", p.name AS "productName", p.code AS "productCode", v.colour, v.size_label AS "sizeLabel", v.material,
              v.status AS "variantStatus", p.status AS "productStatus", i.stock_on_hand AS "onHand", i.stock_reserved AS reserved, i.stock_on_hand - i.stock_reserved AS available
         FROM product_variants v JOIN products p ON p.id = v.product_id JOIN inventory i ON i.variant_id = v.id
        WHERE (v.sku ILIKE ? OR p.name ILIKE ?) ${lowOnly ? "AND i.stock_on_hand - i.stock_reserved <= ?" : ""}
        ORDER BY ${lowOnly ? "available, " : ""}p.code, v.sku LIMIT 400`,
    )
    .all(...(lowOnly ? [like, like, threshold] : [like, like])) as InventoryRow[];
}

export async function movementHistory(variantId?: number, limit = 200) {
  return await db()
    .prepare(
      `SELECT m.*, v.sku FROM stock_movements m JOIN product_variants v ON v.id = m.variant_id ${variantId ? "WHERE m.variant_id = ?" : ""} ORDER BY m.created_at DESC, m.id DESC LIMIT ?`,
    )
    .all(...(variantId ? [variantId, limit] : [limit])) as {
    id: number; variant_id: number; sku: string; movement_type: string; on_hand_change: number; reserved_change: number; on_hand_after: number; reserved_after: number;
    reason: string; order_number: string | null; actor_label: string; created_at: string;
  }[];
}

export async function findVariantBySku(sku: string) {
  return await db().prepare("SELECT id FROM product_variants WHERE sku = ?").get(sku.trim().toUpperCase()) as { id: number } | undefined;
}
