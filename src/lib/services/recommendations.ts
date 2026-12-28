import { db, sqlDaysAgo } from "@/lib/db";
import { storefrontProducts, type ProductView } from "@/lib/services/catalogue";

/**
 * Product recommendations – Annexe A15 (optional extension, implemented).
 * Up to 4 products that: come from a complementary category; are in stock;
 * are not already in the cart; are priced within ±30% of the viewed product;
 * match the same colour family first; ordered by units sold in the last 30 days.
 */
const COMPLEMENTS: Record<string, string[]> = {
  shoes: ["handbags", "accessories"],
  handbags: ["shoes", "accessories"],
  accessories: ["shoes", "handbags"],
};

export async function recommendFor(product: Pick<ProductView, "id" | "categorySlug" | "effectivePricePkr" | "colourFamily">, excludeProductIds: number[] = [], limit = 4): Promise<ProductView[]> {
  const sold30 = new Map(
    (
      await db()
        .prepare(
          `SELECT oi.product_id, SUM(oi.quantity) units FROM order_items oi JOIN orders o ON o.id = oi.order_id
            WHERE o.status <> 'CANCELLED' AND o.placed_at >= ${sqlDaysAgo(30)} GROUP BY oi.product_id`,
        )
        .all() as { product_id: number; units: number }[]
    ).map((r) => [r.product_id, r.units]),
  );
  const low = Math.ceil(product.effectivePricePkr * 0.7);
  const high = Math.floor(product.effectivePricePkr * 1.3);
  const exclude = new Set([product.id, ...excludeProductIds]);
  const candidates = (await storefrontProducts()).filter(
    (p) =>
      COMPLEMENTS[product.categorySlug]?.includes(p.categorySlug) &&
      !exclude.has(p.id) &&
      p.totalAvailable > 0 &&
      p.effectivePricePkr >= low &&
      p.effectivePricePkr <= high,
  );
  return candidates
    .sort((a, b) => {
      const ca = Number(!!product.colourFamily && a.colourFamily === product.colourFamily);
      const cb = Number(!!product.colourFamily && b.colourFamily === product.colourFamily);
      return cb - ca || (sold30.get(b.id) ?? 0) - (sold30.get(a.id) ?? 0) || a.id - b.id;
    })
    .slice(0, limit);
}
