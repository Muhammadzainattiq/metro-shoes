import { db, nowIso } from "@/lib/db";
import { productsByIds, type ProductView } from "@/lib/services/catalogue";

/** Wishlist (A2) – one row per customer/product. */
export function wishlistIds(customerId: number | null | undefined): number[] {
  if (!customerId) return [];
  return (db().prepare("SELECT product_id FROM wishlist_items WHERE customer_id = ? ORDER BY added_at DESC").all(customerId) as { product_id: number }[]).map((r) => r.product_id);
}

export function toggleWishlist(customerId: number, productId: number): boolean {
  const exists = db().prepare("SELECT 1 FROM wishlist_items WHERE customer_id = ? AND product_id = ?").get(customerId, productId);
  if (exists) {
    db().prepare("DELETE FROM wishlist_items WHERE customer_id = ? AND product_id = ?").run(customerId, productId);
    return false;
  }
  db().prepare("INSERT INTO wishlist_items (customer_id, product_id, added_at) VALUES (?, ?, ?)").run(customerId, productId, nowIso());
  return true;
}

export function wishlistProducts(customerId: number): ProductView[] {
  const ids = wishlistIds(customerId);
  const byId = new Map(productsByIds(ids).map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is ProductView => !!p);
}
