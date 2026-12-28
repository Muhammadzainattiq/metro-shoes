import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { productBySlug, sizeGuide, storefrontProducts, formatUk } from "@/lib/services/catalogue";
import { recommendFor } from "@/lib/services/recommendations";
import { cartLines } from "@/lib/services/cart";
import { getShopContext, readCartIdentity } from "@/lib/storefront";
import { getCustomer } from "@/lib/auth/session";
import { wishlistIds } from "@/lib/services/wishlist";
import { getSettings } from "@/lib/settings";
import { Gallery } from "@/components/shop/Gallery";
import { PurchasePanel } from "@/components/shop/PurchasePanel";
import { SizeGuideButton } from "@/components/shop/SizeGuide";
import { Price, ProductCard } from "@/components/shop/ProductCard";
import { toggleWishlistAction } from "@/app/(shop)/actions";
import { IconHeart } from "@/components/icons";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const p = await productBySlug((await params).slug);
  return p ? { title: p.name, description: p.description } : { title: "Not found" };
}

export default async function ProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const product = await productBySlug(slug);
  if (!product) notFound();
  const [ctx, customer, identity] = await Promise.all([getShopContext(), getCustomer(), readCartIdentity()]);
  const s = await getSettings();
  const wished = new Set(await wishlistIds(customer?.id));
  const inCart = (await cartLines(identity)).map((l) => l.productId);
  const recommended = await recommendFor(product, [product.id, ...inCart], 4);
  const related = (await storefrontProducts())
    .filter((p) => p.subcategorySlug === product.subcategorySlug && p.id !== product.id && p.totalAvailable > 0 && !recommended.some((r) => r.id === p.id))
    .slice(0, 4);
  const guide = (await sizeGuide()).map((r) => ({ uk: formatUk(r.uk_size), eu: r.eu_size }));
  const isSale = product.salePricePkr != null;

  return (
    <>
      <nav aria-label="Breadcrumb" className="container-lux pt-8 text-[0.68rem] uppercase tracking-[0.22em] text-cocoa">
        <Link href="/" className="link-u">Home</Link> <span className="mx-2 text-taupe">/</span>
        <Link href={`/${product.categorySlug}`} className="link-u">{product.categoryName}</Link> <span className="mx-2 text-taupe">/</span>
        <Link href={`/${product.categorySlug}/${product.subcategorySlug}`} className="link-u">{product.subcategoryName}</Link>
      </nav>

      <section className="container-lux grid gap-12 py-10 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
        <div className="animate-fade-in"><Gallery images={product.images} name={product.name} /></div>
        <div className="animate-fade-up lg:sticky lg:top-40 lg:self-start">
          <p className="eyebrow">{product.collection ?? product.subcategoryName}</p>
          <div className="mt-3 flex items-start justify-between gap-6">
            <h1 className="title">{product.name}</h1>
            <form action={toggleWishlistAction}>
              <input type="hidden" name="productId" value={product.id} />
              <input type="hidden" name="back" value={`/product/${product.slug}`} />
              <button className="cursor-pointer p-1" aria-label={wished.has(product.id) ? "Remove from wishlist" : "Add to wishlist"} aria-pressed={wished.has(product.id)}>
                <IconHeart className="size-6" filled={wished.has(product.id)} />
              </button>
            </form>
          </div>
          <p className="mt-4 text-xl"><Price product={product} ctx={ctx} /></p>
          <p className="note mt-1">{ctx.currency === "GBP" ? "Includes UK VAT" : "Includes sales tax"} · Delivery calculated at checkout</p>
          {isSale && <p className="mt-3 text-sm text-rose">Sale item — returnable for exchange or store credit only.</p>}
          {product.isPiercedJewellery && <p className="mt-3 text-sm text-cocoa">For hygiene reasons, pierced jewellery cannot be returned unless faulty.</p>}
          <hr className="rule my-8" />

          {product.totalAvailable === 0 && <p className="notice notice-error mb-6">This style is currently out of stock in every size and colour.</p>}
          <PurchasePanel
            variants={product.variants.map((v) => ({ id: v.id, sku: v.sku, colour: v.colour, colourHex: v.colourHex, size: v.sizeLabel, material: v.material, available: v.available }))}
            maxQty={s.maxQtyPerVariant}
            lowThreshold={s.lowStockThreshold}
            sizeType={product.sizeType}
            sizeGuide={product.sizeType === "NONE" ? null : <SizeGuideButton rows={guide} beltNote={product.sizeType === "BELT"} />}
          />

          <div className="mt-10 divide-y divide-sand border-y hairline">
            <details className="group py-5" open>
              <summary className="flex cursor-pointer list-none items-center justify-between text-[0.72rem] uppercase tracking-[0.24em]">Description <span className="transition-transform group-open:rotate-45">+</span></summary>
              <p className="mt-4 leading-relaxed text-cocoa">{product.description}</p>
            </details>
            <details className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[0.72rem] uppercase tracking-[0.24em]">Details &amp; care <span className="transition-transform group-open:rotate-45">+</span></summary>
              <ul className="mt-4 list-inside list-disc space-y-1 text-cocoa marker:text-champagne">
                {product.details.map((d) => <li key={d}>{d}</li>)}
                <li>Product code {product.code}</li>
              </ul>
            </details>
            <details className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[0.72rem] uppercase tracking-[0.24em]">Delivery &amp; returns <span className="transition-transform group-open:rotate-45">+</span></summary>
              <div className="mt-4 space-y-2 text-cocoa">
                <p>Pakistan: delivered by courier in 2–5 working days. United Kingdom: tracked delivery in 5–8 working days.</p>
                <p>Returns accepted within {s.returnWindowDays} days of delivery for unworn items in their original packaging. <Link href="/delivery-returns" className="underline underline-offset-4">Full policy</Link></p>
              </div>
            </details>
          </div>
        </div>
      </section>

      {recommended.length > 0 && (
        <section className="container-lux py-16">
          <p className="eyebrow mb-3">Complete the Look</p>
          <h2 className="title mb-10">Styled With</h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-4 md:gap-x-7">
            {recommended.map((p) => <div key={p.id} className="reveal"><ProductCard product={p} ctx={ctx} wished={wished.has(p.id)} back={`/product/${product.slug}`} /></div>)}
          </div>
        </section>
      )}
      {related.length > 0 && (
        <section className="container-lux py-16">
          <p className="eyebrow mb-3">You May Also Like</p>
          <h2 className="title mb-10">More {product.subcategoryName}</h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-4 md:gap-x-7">
            {related.map((p) => <div key={p.id} className="reveal"><ProductCard product={p} ctx={ctx} wished={wished.has(p.id)} back={`/product/${product.slug}`} /></div>)}
          </div>
        </section>
      )}
    </>
  );
}
