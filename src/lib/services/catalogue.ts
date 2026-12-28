import { cache } from "react";
import { db, sqlDaysAgo } from "@/lib/db";
import { getStockMap } from "@/lib/services/inventory";

/** Catalogue queries – Annexe A1 (categories, products, variants, filters, sorting). */

export interface CategoryRow {
  id: number;
  parent_id: number | null;
  slug: string;
  name: string;
  description: string | null;
  image: string | null;
  sort_order: number;
  is_active: number;
}

export interface CategoryNode extends CategoryRow {
  children: CategoryRow[];
}

export async function categoryTree(includeInactive = false): Promise<CategoryNode[]> {
  const rows = await db()
    .prepare(`SELECT * FROM categories ${includeInactive ? "" : "WHERE is_active = 1"} ORDER BY sort_order, name`)
    .all() as CategoryRow[];
  return rows
    .filter((r) => r.parent_id == null)
    .map((top) => ({ ...top, children: rows.filter((r) => r.parent_id === top.id) }));
}

export async function findCategory(slug: string, subSlug?: string) {
  const top = await db().prepare("SELECT * FROM categories WHERE parent_id IS NULL AND slug = ? AND is_active = 1").get(slug) as CategoryRow | undefined;
  if (!top) return null;
  const sub = subSlug
    ? (await db().prepare("SELECT * FROM categories WHERE parent_id = ? AND slug = ? AND is_active = 1").get(top.id, subSlug) as CategoryRow | undefined)
    : undefined;
  if (subSlug && !sub) return null;
  return { top, sub: sub ?? null };
}

export interface VariantView {
  id: number;
  sku: string;
  colour: string;
  colourHex: string | null;
  sizeLabel: string | null;
  ukSize: number | null;
  material: string | null;
  available: number;
}

export interface ProductView {
  id: number;
  code: string;
  slug: string;
  name: string;
  description: string;
  details: string[];
  categoryId: number;
  categorySlug: "shoes" | "handbags" | "accessories";
  categoryName: string;
  subcategorySlug: string;
  subcategoryName: string;
  pricePkr: number;
  salePricePkr: number | null;
  effectivePricePkr: number;
  status: "ACTIVE" | "HIDDEN" | "DISCONTINUED";
  sizeType: "SHOE" | "BELT" | "NONE";
  colourFamily: string | null;
  collection: string | null;
  isNew: boolean;
  isFeatured: boolean;
  isPiercedJewellery: boolean;
  createdAt: string;
  images: { url: string; alt: string }[];
  variants: VariantView[];
  totalAvailable: number;
  sold: number;
}

interface ProductRow {
  id: number;
  code: string;
  slug: string;
  name: string;
  description: string;
  details: string | null;
  category_id: number;
  cat_slug: string;
  cat_name: string;
  sub_slug: string;
  sub_name: string;
  price_pkr_minor: number;
  sale_price_pkr_minor: number | null;
  status: ProductView["status"];
  size_type: ProductView["sizeType"];
  colour_family: string | null;
  collection: string | null;
  is_new_arrival: number;
  is_featured: number;
  is_pierced_jewellery: number;
  created_at: string;
}

async function hydrate(rows: ProductRow[]): Promise<ProductView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const ph = ids.map(() => "?").join(",");
  const imagesQuery = db().prepare(`SELECT product_id, url, alt FROM product_images WHERE product_id IN (${ph}) ORDER BY sort_order, id`).all(...ids) as Promise<{
    product_id: number;
    url: string;
    alt: string;
  }[]>;
  const variantsQuery = db()
    .prepare(
      `SELECT id, product_id, sku, colour, colour_hex, size_label, uk_size, material FROM product_variants
        WHERE product_id IN (${ph}) AND status = 'ACTIVE' ORDER BY colour, uk_size, size_label`,
    )
    .all(...ids) as Promise<{ id: number; product_id: number; sku: string; colour: string; colour_hex: string | null; size_label: string | null; uk_size: number | null; material: string | null }[]>;
  const soldQuery = db()
    .prepare(
      `SELECT oi.product_id, SUM(oi.quantity) AS units FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.status NOT IN ('CANCELLED') AND oi.product_id IN (${ph}) AND o.placed_at >= ${sqlDaysAgo(90)}
        GROUP BY oi.product_id`,
    )
    .all(...ids) as Promise<{ product_id: number; units: number }[]>;
  const [images, variants, sold] = await Promise.all([imagesQuery, variantsQuery, soldQuery]);
  const stock = await getStockMap(variants.map((v) => v.id));
  const soldMap = new Map(sold.map((s) => [s.product_id, s.units]));

  return rows.map((r) => {
    const vs: VariantView[] = variants
      .filter((v) => v.product_id === r.id)
      .map((v) => ({
        id: v.id,
        sku: v.sku,
        colour: v.colour,
        colourHex: v.colour_hex,
        sizeLabel: v.size_label,
        ukSize: v.uk_size,
        material: v.material,
        available: Math.max(0, stock.get(v.id)?.available ?? 0),
      }));
    return {
      id: r.id,
      code: r.code,
      slug: r.slug,
      name: r.name,
      description: r.description,
      details: (r.details ?? "").split("\n").map((d) => d.trim()).filter(Boolean),
      categoryId: r.category_id,
      categorySlug: r.cat_slug as ProductView["categorySlug"],
      categoryName: r.cat_name,
      subcategorySlug: r.sub_slug,
      subcategoryName: r.sub_name,
      pricePkr: r.price_pkr_minor,
      salePricePkr: r.sale_price_pkr_minor,
      effectivePricePkr: r.sale_price_pkr_minor ?? r.price_pkr_minor,
      status: r.status,
      sizeType: r.size_type,
      colourFamily: r.colour_family,
      collection: r.collection,
      isNew: !!r.is_new_arrival,
      isFeatured: !!r.is_featured,
      isPiercedJewellery: !!r.is_pierced_jewellery,
      createdAt: r.created_at,
      images: images.filter((i) => i.product_id === r.id).map((i) => ({ url: i.url, alt: i.alt })),
      variants: vs,
      totalAvailable: vs.reduce((s, v) => s + v.available, 0),
      sold: soldMap.get(r.id) ?? 0,
    };
  });
}

const BASE_SELECT = `
  SELECT p.*, c.slug AS cat_slug, c.name AS cat_name, s.slug AS sub_slug, s.name AS sub_name
    FROM products p
    JOIN categories c ON c.id = p.category_id
    JOIN categories s ON s.id = p.subcategory_id`;

/** All products visible in the storefront (ACTIVE only; hidden/discontinued never show). */
export const storefrontProducts = cache(async (): Promise<ProductView[]> => {
  return await hydrate(await db().prepare(`${BASE_SELECT} WHERE p.status = 'ACTIVE' AND c.is_active = 1 AND s.is_active = 1`).all() as ProductRow[]);
});

export async function productBySlug(slug: string, includeHidden = false): Promise<ProductView | null> {
  const rows = await db()
    .prepare(`${BASE_SELECT} WHERE p.slug = ? ${includeHidden ? "" : "AND p.status = 'ACTIVE'"}`)
    .all(slug) as ProductRow[];
  return (await hydrate(rows))[0] ?? null;
}

export async function productsByIds(ids: number[]): Promise<ProductView[]> {
  if (ids.length === 0) return [];
  return await hydrate(await db().prepare(`${BASE_SELECT} WHERE p.id IN (${ids.map(() => "?").join(",")})`).all(...ids) as ProductRow[]);
}

export async function allProductsForAdmin(): Promise<ProductView[]> {
  return await hydrate(await db().prepare(`${BASE_SELECT} ORDER BY p.created_at DESC`).all() as ProductRow[]);
}

// ---------------------------------------------------------------------------
// Listing with filters & sorting
// ---------------------------------------------------------------------------

export type SortKey = "newest" | "price-asc" | "price-desc" | "best-selling";

export interface ListingFilters {
  category?: string;
  sub?: string[];
  sizes?: string[];
  colours?: string[];
  minPrice?: number | null; // display-currency minor units
  maxPrice?: number | null;
  inStock?: boolean;
  sale?: boolean;
  newArrivals?: boolean;
  q?: string;
  sort?: SortKey;
}

export interface Facets {
  subcategories: { slug: string; name: string; count: number }[];
  sizes: string[];
  colours: { name: string; hex: string | null }[];
  priceRange: [number, number];
}

export async function listProducts(filters: ListingFilters, toDisplay: (pkr: number) => number): Promise<{ products: ProductView[]; facets: Facets; total: number }> {
  let products = await storefrontProducts();

  if (filters.category) products = products.filter((p) => p.categorySlug === filters.category);
  if (filters.sale) products = products.filter((p) => p.salePricePkr != null);
  if (filters.newArrivals) products = products.filter((p) => p.isNew);
  if (filters.q) {
    // singularise simple plurals so "heels" finds "heel" and "loafers" finds "loafer"
    const stem = (t: string) => (t.length > 3 && t.endsWith("es") && /(sh|ch|x|ss)es$/.test(t) ? t.slice(0, -2) : t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t);
    const terms = filters.q.toLowerCase().split(/[^a-z0-9-]+/).filter((t) => t.length > 1).map(stem);
    const scored = products.map((p) => {
      const hay = `${p.name} ${p.code} ${p.description} ${p.subcategoryName} ${p.categoryName} ${p.variants.map((v) => v.colour).join(" ")} ${p.collection ?? ""}`.toLowerCase();
      return { p, hits: terms.filter((t) => hay.includes(t)).length };
    });
    const all = scored.filter((s) => s.hits === terms.length);
    // nothing matches every word: show the closest matches (most words matched first)
    products = (all.length ? all : scored.filter((s) => s.hits > 0).sort((a, b) => b.hits - a.hits)).map((s) => s.p);
  }

  // facets are computed before the narrowing filters so customers can widen again
  const facetBase = products;
  const subMap = new Map<string, { slug: string; name: string; count: number }>();
  for (const p of facetBase) {
    const e = subMap.get(p.subcategorySlug) ?? { slug: p.subcategorySlug, name: p.subcategoryName, count: 0 };
    e.count++;
    subMap.set(p.subcategorySlug, e);
  }
  const sizeSet = new Map<string, number>();
  const colourSet = new Map<string, string | null>();
  for (const p of facetBase)
    for (const v of p.variants) {
      if (v.sizeLabel) sizeSet.set(v.sizeLabel, v.ukSize ?? ({ S: 1, M: 2, L: 3 } as Record<string, number>)[v.sizeLabel] ?? 99);
      if (!colourSet.has(v.colour)) colourSet.set(v.colour, v.colourHex);
    }
  const prices = facetBase.map((p) => toDisplay(p.effectivePricePkr));
  const facets: Facets = {
    subcategories: [...subMap.values()],
    sizes: [...sizeSet.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([s]) => s),
    colours: [...colourSet.entries()].map(([name, hex]) => ({ name, hex })).sort((a, b) => a.name.localeCompare(b.name)),
    priceRange: prices.length ? [Math.min(...prices), Math.max(...prices)] : [0, 0],
  };

  if (filters.sub?.length) products = products.filter((p) => filters.sub!.includes(p.subcategorySlug));
  if (filters.sizes?.length) products = products.filter((p) => p.variants.some((v) => v.sizeLabel && filters.sizes!.includes(v.sizeLabel) && (!filters.inStock || v.available > 0)));
  if (filters.colours?.length) products = products.filter((p) => p.variants.some((v) => filters.colours!.includes(v.colour) && (!filters.inStock || v.available > 0)));
  if (filters.minPrice != null) products = products.filter((p) => toDisplay(p.effectivePricePkr) >= filters.minPrice!);
  if (filters.maxPrice != null) products = products.filter((p) => toDisplay(p.effectivePricePkr) <= filters.maxPrice!);
  if (filters.inStock) products = products.filter((p) => p.totalAvailable > 0);

  const sort = filters.sort ?? "newest";
  products.sort((a, b) => {
    // A12: products with every variant out of stock go to the end of listings.
    const oos = Number(a.totalAvailable === 0) - Number(b.totalAvailable === 0);
    if (oos !== 0) return oos;
    switch (sort) {
      case "price-asc":
        return a.effectivePricePkr - b.effectivePricePkr;
      case "price-desc":
        return b.effectivePricePkr - a.effectivePricePkr;
      case "best-selling":
        return b.sold - a.sold || b.createdAt.localeCompare(a.createdAt);
      default:
        return b.createdAt.localeCompare(a.createdAt) || b.id - a.id;
    }
  });

  return { products, facets, total: products.length };
}

export async function bestSellers(limit = 8, category?: string): Promise<ProductView[]> {
  return (await storefrontProducts())
    .filter((p) => (!category || p.categorySlug === category) && p.totalAvailable > 0)
    .sort((a, b) => b.sold - a.sold || Number(b.isFeatured) - Number(a.isFeatured))
    .slice(0, limit);
}

export async function sizeGuide(): Promise<{ uk_size: number; eu_size: number }[]> {
  return await db().prepare("SELECT uk_size, eu_size FROM size_guide ORDER BY uk_size").all() as { uk_size: number; eu_size: number }[];
}

export const formatUk = (uk: number) => (Number.isInteger(uk) ? String(uk) : uk.toFixed(1));
