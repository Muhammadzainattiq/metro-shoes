/**
 * Add catalogue products that are missing from an existing database, without
 * touching orders, customers or anything else.
 *
 *   npm run db:add-products
 */
async function main() {
  const { db, tx } = await import("@/lib/db");
  const { EXTRA_PRODUCTS, insertProducts, seededRandom } = await import("./catalogue");

  const cats = await db().prepare("SELECT c.id, c.slug, p.slug AS parent FROM categories c LEFT JOIN categories p ON p.id = c.parent_id").all() as { id: number; slug: string; parent: string | null }[];
  const catIds = Object.fromEntries(cats.map((c) => [c.parent ? `${c.parent}/${c.slug}` : c.slug, c.id]));
  const have = new Set((await db().prepare("SELECT code FROM products").all() as { code: string }[]).map((r) => r.code));
  const missing = EXTRA_PRODUCTS.filter((p) => !have.has(p.code));
  if (missing.length === 0) {
    console.log("All catalogue products are already present.");
    return;
  }
  await tx(() => insertProducts(missing, catIds, seededRandom(20261221)));
  console.log(`Added ${missing.length} products: ${missing.map((p) => p.code).join(", ")}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => (await import("@/lib/db")).closeDatabase());
