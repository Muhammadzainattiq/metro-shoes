import { db, nowIso } from "@/lib/db";
import { productsByIds, type ProductView } from "@/lib/services/catalogue";

/** Wishlist (A2) – one row per customer/product. */
export async function wishlistIds(customerId: number | null | undefined): Promise<number[]> {
  if (!customerId) return [];
  return (await db().prepare("SELECT product_id FROM wishlist_items WHERE customer_id = ? ORDER BY added_at DESC").all(customerId) as { product_id: number }[]).map((r) => r.product_id);
}

export async function toggleWishlist(customerId: number, productId: number): Promise<boolean> {
  const exists = await db().prepare("SELECT 1 FROM wishlist_items WHERE customer_id = ? AND product_id = ?").get(customerId, productId);
  if (exists) {
    await db().prepare("DELETE FROM wishlist_items WHERE customer_id = ? AND product_id = ?").run(customerId, productId);
    return false;
  }
  await db().prepare("INSERT INTO wishlist_items (customer_id, product_id, added_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").run(customerId, productId, nowIso());
  return true;
}

export async function wishlistProducts(customerId: number): Promise<ProductView[]> {
  const ids = await wishlistIds(customerId);
  const byId = new Map((await productsByIds(ids)).map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is ProductView => !!p);
}
