import fs from "node:fs";
import path from "node:path";
import { addDays, db, nowIso, storageDir, tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { getStock, getStockMap } from "@/lib/services/inventory";
import { formatMoney } from "@/lib/money";

/**
 * Shopping cart – Annexe A3.
 *  • a variant (size/colour) must be chosen before adding;
 *  • stock is checked on add, on view and again at checkout – adding does
 *    NOT reserve stock;
 *  • quantities above available stock are reduced (or the line removed)
 *    with an explanation; price changes are shown and explained;
 *  • logged-in carts last 30 days, guest carts last for the browser session
 *    (session cookie; the server copy is purged after 2 days).
 */

export interface CartIdentity {
  customerId?: number | null;
  guestToken?: string | null;
}

interface CartRow {
  id: number;
  customer_id: number | null;
  guest_token: string | null;
  updated_at: string;
  expires_at: string;
}

export interface CartLine {
  itemId: number;
  variantId: number;
  productId: number;
  productName: string;
  productSlug: string;
  productCode: string;
  categorySlug: "shoes" | "handbags" | "accessories";
  subcategoryName: string;
  sku: string;
  colour: string;
  sizeLabel: string | null;
  material: string | null;
  image: string | null;
  quantity: number;
  pricePkr: number;
  salePricePkr: number | null;
  available: number;
  colourFamily: string | null;
}

export interface CartNotice {
  kind: "stock" | "price" | "unavailable" | "info";
  message: string;
}

function findCart(identity: CartIdentity): CartRow | null {
  const now = nowIso();
  if (identity.customerId) {
    return (db().prepare("SELECT * FROM carts WHERE customer_id = ? AND expires_at > ?").get(identity.customerId, now) as CartRow | undefined) ?? null;
  }
  if (identity.guestToken) {
    return (db().prepare("SELECT * FROM carts WHERE guest_token = ? AND customer_id IS NULL AND expires_at > ?").get(identity.guestToken, now) as CartRow | undefined) ?? null;
  }
  return null;
}

function expiryFor(identity: CartIdentity) {
  return nowIso(identity.customerId ? addDays(new Date(), getSettings().loggedInCartDays) : addDays(new Date(), 2));
}

function getOrCreateCart(identity: CartIdentity): CartRow {
  const existing = findCart(identity);
  if (existing) return existing;
  if (!identity.customerId && !identity.guestToken) throw new Error("Cart identity required");
  // remove an expired cart that still holds the unique key
  if (identity.customerId) db().prepare("DELETE FROM carts WHERE customer_id = ?").run(identity.customerId);
  else db().prepare("DELETE FROM carts WHERE guest_token = ?").run(identity.guestToken);
  const id = Number(
    db()
      .prepare("INSERT INTO carts (customer_id, guest_token, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(identity.customerId ?? null, identity.customerId ? null : identity.guestToken, nowIso(), nowIso(), expiryFor(identity)).lastInsertRowid,
  );
  return db().prepare("SELECT * FROM carts WHERE id = ?").get(id) as CartRow;
}

function touch(cartId: number, identity: CartIdentity) {
  db().prepare("UPDATE carts SET updated_at = ?, expires_at = ? WHERE id = ?").run(nowIso(), expiryFor(identity), cartId);
}

interface VariantInfo {
  variant_id: number;
  product_id: number;
  status: string;
  product_status: string;
  price: number;
  sale: number | null;
  sku: string;
}

function variantInfo(variantId: number): VariantInfo | undefined {
  return db()
    .prepare(
      `SELECT v.id AS variant_id, v.product_id, v.status, p.status AS product_status, p.price_pkr_minor AS price, p.sale_price_pkr_minor AS sale, v.sku
         FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?`,
    )
    .get(variantId) as VariantInfo | undefined;
}

export function addToCart(identity: CartIdentity, variantId: number, quantity: number): { message: string } {
  if (!Number.isInteger(variantId) || variantId <= 0) throw new BusinessError("Please choose a colour and size before adding this item to your bag.", "NO_VARIANT");
  if (!Number.isInteger(quantity) || quantity < 1) throw new BusinessError("Choose a quantity of at least 1.");
  const max = getSettings().maxQtyPerVariant;
  const info = variantInfo(variantId);
  if (!info || info.status !== "ACTIVE" || info.product_status !== "ACTIVE") throw new BusinessError("Sorry, this item is no longer available.", "UNAVAILABLE");

  return tx(() => {
    const cart = getOrCreateCart(identity);
    const current = db().prepare("SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ?").get(cart.id, variantId) as
      | { id: number; quantity: number }
      | undefined;
    const wanted = (current?.quantity ?? 0) + quantity;
    const { available } = getStock(variantId);
    if (available <= 0) throw new BusinessError("Sorry, this size and colour is out of stock.", "OUT_OF_STOCK");
    if (wanted > max) throw new BusinessError(`You can order up to ${max} of each item per order${current ? ` – you already have ${current.quantity} in your bag` : ""}.`, "MAX_QTY");
    if (wanted > available)
      throw new BusinessError(
        `Only ${available} available in this size and colour${current ? ` – you already have ${current.quantity} in your bag` : ""}.`,
        "INSUFFICIENT_STOCK",
      );
    const price = info.sale ?? info.price;
    if (current) db().prepare("UPDATE cart_items SET quantity = ?, price_seen_pkr_minor = ? WHERE id = ?").run(wanted, price, current.id);
    else
      db()
        .prepare("INSERT INTO cart_items (cart_id, variant_id, quantity, price_seen_pkr_minor, added_at) VALUES (?, ?, ?, ?, ?)")
        .run(cart.id, variantId, quantity, price, nowIso());
    touch(cart.id, identity);
    return { message: "Added to your bag." };
  });
}

export function updateQuantity(identity: CartIdentity, itemId: number, quantity: number) {
  const cart = findCart(identity);
  if (!cart) throw new BusinessError("Your bag has expired. Please add the item again.");
  const item = db().prepare("SELECT id, variant_id FROM cart_items WHERE id = ? AND cart_id = ?").get(itemId, cart.id) as { id: number; variant_id: number } | undefined;
  if (!item) throw new BusinessError("That item is no longer in your bag.");
  if (quantity <= 0) return removeItem(identity, itemId);
  const max = getSettings().maxQtyPerVariant;
  if (quantity > max) throw new BusinessError(`You can order up to ${max} of each item per order.`, "MAX_QTY");
  const { available } = getStock(item.variant_id);
  if (quantity > available) throw new BusinessError(available > 0 ? `Only ${available} available in this size and colour.` : "This item has just sold out.", "INSUFFICIENT_STOCK");
  db().prepare("UPDATE cart_items SET quantity = ? WHERE id = ?").run(quantity, item.id);
  touch(cart.id, identity);
}

export function removeItem(identity: CartIdentity, itemId: number) {
  const cart = findCart(identity);
  if (!cart) return;
  db().prepare("DELETE FROM cart_items WHERE id = ? AND cart_id = ?").run(itemId, cart.id);
  touch(cart.id, identity);
}

/** Read the cart lines (no side-effects). */
export function cartLines(identity: CartIdentity): CartLine[] {
  const cart = findCart(identity);
  if (!cart) return [];
  const rows = db()
    .prepare(
      `SELECT ci.id AS itemId, v.id AS variantId, p.id AS productId, p.name AS productName, p.slug AS productSlug, p.code AS productCode,
              c.slug AS categorySlug, s.name AS subcategoryName, v.sku, v.colour, v.size_label AS sizeLabel, v.material,
              (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) AS image,
              ci.quantity, p.price_pkr_minor AS pricePkr, p.sale_price_pkr_minor AS salePricePkr, p.colour_family AS colourFamily
         FROM cart_items ci
         JOIN product_variants v ON v.id = ci.variant_id
         JOIN products p ON p.id = v.product_id
         JOIN categories c ON c.id = p.category_id
         JOIN categories s ON s.id = p.subcategory_id
        WHERE ci.cart_id = ?
        ORDER BY ci.added_at, ci.id`,
    )
    .all(cart.id) as Omit<CartLine, "available">[];
  const stock = getStockMap(rows.map((r) => r.variantId));
  return rows.map((r) => ({ ...r, available: Math.max(0, stock.get(r.variantId)?.available ?? 0) }));
}

export function cartCount(identity: CartIdentity): number {
  const cart = findCart(identity);
  if (!cart) return 0;
  return (db().prepare("SELECT COALESCE(SUM(quantity),0) n FROM cart_items WHERE cart_id = ?").get(cart.id) as { n: number }).n;
}

/**
 * Re-check stock, availability and prices (A3). Adjusts the cart and returns
 * customer-facing explanations. Called when the bag is viewed and at checkout.
 */
export function reconcileCart(identity: CartIdentity, currencyFormatter?: (pkr: number) => string): { lines: CartLine[]; notices: CartNotice[] } {
  const cart = findCart(identity);
  if (!cart) return { lines: [], notices: [] };
  const notices: CartNotice[] = [];
  const max = getSettings().maxQtyPerVariant;
  const fmt = currencyFormatter ?? ((p: number) => formatMoney(p, "PKR"));
  tx(() => {
    const items = db()
      .prepare(
        `SELECT ci.id, ci.variant_id, ci.quantity, ci.price_seen_pkr_minor, v.status, p.status AS pstatus, p.name, v.colour, v.size_label,
                p.price_pkr_minor, p.sale_price_pkr_minor
           FROM cart_items ci JOIN product_variants v ON v.id = ci.variant_id JOIN products p ON p.id = v.product_id
          WHERE ci.cart_id = ?`,
      )
      .all(cart.id) as {
      id: number;
      variant_id: number;
      quantity: number;
      price_seen_pkr_minor: number;
      status: string;
      pstatus: string;
      name: string;
      colour: string;
      size_label: string | null;
      price_pkr_minor: number;
      sale_price_pkr_minor: number | null;
    }[];
    for (const it of items) {
      const label = `${it.name} (${it.colour}${it.size_label ? `, ${it.size_label}` : ""})`;
      if (it.status !== "ACTIVE" || it.pstatus !== "ACTIVE") {
        db().prepare("DELETE FROM cart_items WHERE id = ?").run(it.id);
        notices.push({ kind: "unavailable", message: `${label} is no longer available and has been removed from your bag.` });
        continue;
      }
      const { available } = getStock(it.variant_id);
      const allowed = Math.min(available, max);
      if (allowed <= 0) {
        db().prepare("DELETE FROM cart_items WHERE id = ?").run(it.id);
        notices.push({ kind: "stock", message: `${label} has sold out and has been removed from your bag.` });
        continue;
      }
      if (it.quantity > allowed) {
        db().prepare("UPDATE cart_items SET quantity = ? WHERE id = ?").run(allowed, it.id);
        notices.push({
          kind: "stock",
          message: `Only ${allowed} of ${label} ${allowed === 1 ? "is" : "are"} now available, so we have reduced the quantity in your bag from ${it.quantity} to ${allowed}.`,
        });
      }
      const current = it.sale_price_pkr_minor ?? it.price_pkr_minor;
      if (current !== it.price_seen_pkr_minor) {
        db().prepare("UPDATE cart_items SET price_seen_pkr_minor = ? WHERE id = ?").run(current, it.id);
        notices.push({
          kind: "price",
          message: `The price of ${label} has changed from ${fmt(it.price_seen_pkr_minor)} to ${fmt(current)} since you added it. Your bag shows the new price.`,
        });
      }
    }
  });
  return { lines: cartLines(identity), notices };
}

/** After login: merge the guest cart into the account cart (A2). */
export function mergeGuestCart(guestToken: string | null | undefined, customerId: number): CartNotice[] {
  if (!guestToken) return [];
  const guest = findCart({ guestToken });
  if (!guest) return [];
  const notices: CartNotice[] = [];
  const max = getSettings().maxQtyPerVariant;
  tx(() => {
    const target = getOrCreateCart({ customerId });
    const items = db().prepare("SELECT variant_id, quantity, price_seen_pkr_minor FROM cart_items WHERE cart_id = ?").all(guest.id) as {
      variant_id: number;
      quantity: number;
      price_seen_pkr_minor: number;
    }[];
    for (const it of items) {
      const existing = db().prepare("SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ?").get(target.id, it.variant_id) as
        | { id: number; quantity: number }
        | undefined;
      const { available } = getStock(it.variant_id);
      const qty = Math.min((existing?.quantity ?? 0) + it.quantity, max, Math.max(available, 0));
      if (qty <= 0) continue;
      if (qty < (existing?.quantity ?? 0) + it.quantity) notices.push({ kind: "stock", message: "Some quantities were reduced when your bags were combined, because of stock or the 5-per-item limit." });
      if (existing) db().prepare("UPDATE cart_items SET quantity = ? WHERE id = ?").run(qty, existing.id);
      else db().prepare("INSERT INTO cart_items (cart_id, variant_id, quantity, price_seen_pkr_minor, added_at) VALUES (?, ?, ?, ?, ?)").run(target.id, it.variant_id, qty, it.price_seen_pkr_minor, nowIso());
    }
    db().prepare("DELETE FROM carts WHERE id = ?").run(guest.id);
    touch(target.id, { customerId });
  });
  if (notices.length) return [notices[0]];
  return [];
}

export function removeVariantsFromCart(customerId: number, variantIds: number[]) {
  const cart = findCart({ customerId });
  if (!cart || variantIds.length === 0) return;
  db()
    .prepare(`DELETE FROM cart_items WHERE cart_id = ? AND variant_id IN (${variantIds.map(() => "?").join(",")})`)
    .run(cart.id, ...variantIds);
}

// ---------------------------------------------------------------------------
// Failure caching (general requirements): on any system failure the cart is
// cached immediately – to the database if possible, otherwise to disk.
// ---------------------------------------------------------------------------

export function snapshotCart(identity: CartIdentity, reason: string) {
  let payload: string;
  try {
    payload = JSON.stringify(cartLines(identity).map((l) => ({ variantId: l.variantId, sku: l.sku, quantity: l.quantity })));
  } catch {
    payload = "[]";
  }
  const record = { customer_id: identity.customerId ?? null, guest_token: identity.guestToken ?? null, payload, reason, created_at: nowIso() };
  try {
    db()
      .prepare("INSERT INTO cart_snapshots (customer_id, guest_token, payload, reason, created_at) VALUES (@customer_id, @guest_token, @payload, @reason, @created_at)")
      .run(record);
  } catch {
    try {
      fs.appendFileSync(path.join(storageDir("cache"), "cart-snapshots.jsonl"), JSON.stringify(record) + "\n");
    } catch {
      /* nothing more we can do server-side; the browser keeps its own copy */
    }
  }
}

/** Restore items saved in the browser cache after a failure (validated like a normal add). */
export function restoreCartItems(identity: CartIdentity, items: { variantId: number; quantity: number }[]): { restored: number; skipped: number } {
  let restored = 0;
  let skipped = 0;
  const existing = new Map(cartLines(identity).map((l) => [l.variantId, l.quantity]));
  for (const it of items.slice(0, 50)) {
    const missing = it.quantity - (existing.get(it.variantId) ?? 0);
    if (missing <= 0) continue;
    try {
      addToCart(identity, it.variantId, missing);
      restored++;
    } catch {
      skipped++;
    }
  }
  return { restored, skipped };
}
