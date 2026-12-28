import Link from "next/link";
import Image from "next/image";
import { bestSellers, storefrontProducts, type ProductView } from "@/lib/services/catalogue";
import { getShopContext, type ShopContext } from "@/lib/storefront";
import { getCustomer } from "@/lib/auth/session";
import { wishlistIds } from "@/lib/services/wishlist";
import { ProductCard } from "@/components/shop/ProductCard";
import { NewsletterForm } from "@/components/shop/NewsletterForm";
import { IconArrow, IconGift, IconReturn, IconShield, IconTruck } from "@/components/icons";
import { formatMoney } from "@/lib/money";
import { getSettings } from "@/lib/settings";

function SectionHead({ eyebrow, title, href, cta = "View all" }: { eyebrow: string; title: string; href?: string; cta?: string }) {
  return (
    <div className="reveal mb-10 flex items-end justify-between gap-6">
      <div>
        <p className="eyebrow mb-3">{eyebrow}</p>
        <h2 className="title">{title}</h2>
      </div>
      {href && (
        <Link href={href} className="link-u hidden shrink-0 items-center gap-2 text-[0.7rem] uppercase tracking-[0.26em] sm:inline-flex">
          {cta} <IconArrow className="size-4" />
        </Link>
      )}
    </div>
  );
}

function Rail({ products, ctx, wished }: { products: ProductView[]; ctx: ShopContext; wished: Set<number> }) {
  return (
    <div className="no-scrollbar -mx-[clamp(1.1rem,4vw,3.5rem)] flex snap-x gap-5 overflow-x-auto px-[clamp(1.1rem,4vw,3.5rem)] md:mx-0 md:grid md:grid-cols-4 md:gap-7 md:overflow-visible md:px-0">
      {products.map((p, i) => (
        <div key={p.id} className="reveal w-[68%] shrink-0 snap-start sm:w-[42%] md:w-auto" style={{ transitionDelay: `${i * 80}ms` }}>
          <ProductCard product={p} ctx={ctx} wished={wished.has(p.id)} />
        </div>
      ))}
    </div>
  );
}

export default async function HomePage() {
  const [ctx, customer] = await Promise.all([getShopContext(), getCustomer()]);
  const wished = new Set(await wishlistIds(customer?.id));
  const all = await storefrontProducts();
  const s = await getSettings();
  const inStock = all.filter((p) => p.totalAvailable > 0);
  const newArrivals = inStock.filter((p) => p.isNew && p.categorySlug === "shoes").concat(inStock.filter((p) => p.isNew && p.categorySlug !== "shoes")).slice(0, 4);
  const bestShoes = await bestSellers(4, "shoes");
  const bags = inStock.filter((p) => p.categorySlug === "handbags").sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || b.sold - a.sold).slice(0, 4);
  const accessories = inStock.filter((p) => p.categorySlug === "accessories").sort((a, b) => b.sold - a.sold).slice(0, 4);
  const sale = inStock.filter((p) => p.salePricePkr != null).slice(0, 4);
  const seasonal = inStock.filter((p) => p.collection === "Bridal Atelier").slice(0, 3);
  const freeOver = ctx.currency === "GBP" ? s.deliveryBandsUk : s.deliveryBandsPk;
  const freeThreshold = Math.max(...freeOver.map((b) => b.belowMinor));

  return (
    <>
      {/* Hero */}
      <section className="relative h-[82vh] min-h-[520px] overflow-hidden bg-noir">
        <Image src="/images/catalogue/ed-hero-chair.jpg" alt="A pair of refined heels resting beside a velvet chair" fill priority sizes="100vw" className="animate-fade-in object-cover opacity-85" />
        <div className="absolute inset-0 bg-gradient-to-r from-noir/65 via-noir/25 to-transparent" />
        <div className="container-lux relative flex h-full items-end pb-[12vh] md:items-center md:pb-0">
          <div className="max-w-xl text-ivory">
            <p className="eyebrow animate-fade-up !text-champagne">Autumn · Winter 2026</p>
            <h1 className="display mt-5 animate-fade-up [animation-delay:120ms]">The Art of the<br /><em className="font-normal">Quiet Step</em></h1>
            <p className="mt-6 max-w-md animate-fade-up text-lg leading-relaxed text-ivory/85 [animation-delay:240ms]">
              Hand-finished heels, soft leather flats and sculpted boots — designed in Faisalabad for the woman who moves with intent.
            </p>
            <div className="mt-9 flex animate-fade-up flex-wrap gap-4 [animation-delay:360ms]">
              <Link href="/shoes" className="btn btn-light">Shop footwear</Link>
              <Link href="/new-arrivals" className="btn btn-gold">New arrivals</Link>
            </div>
          </div>
        </div>
      </section>

      {/* Service strip */}
      <section className="border-b hairline bg-porcelain">
        <ul className="container-lux grid grid-cols-2 gap-6 py-6 text-sm md:grid-cols-4">
          <li className="flex items-center gap-3"><IconTruck className="size-6 text-gold" />Complimentary delivery over {formatMoney(freeThreshold, ctx.currency)}</li>
          <li className="flex items-center gap-3"><IconReturn className="size-6 text-gold" />{s.returnWindowDays}-day returns on unworn pieces</li>
          <li className="flex items-center gap-3"><IconShield className="size-6 text-gold" />Secure checkout · {ctx.region === "PK" ? "card, COD or bank transfer" : "card payments"}</li>
          <li className="flex items-center gap-3"><IconGift className="size-6 text-gold" />Loyalty rewards up to {s.loyaltyGoldBp / 100}% off</li>
        </ul>
      </section>

      {/* Shop by category */}
      <section className="container-lux py-24">
        <SectionHead eyebrow="The Collections" title="Shop by Category" />
        <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
          <Link href="/shoes" className="reveal group relative block aspect-[4/5] md:row-span-2 md:aspect-auto">
            <div className="img-zoom absolute inset-0 bg-porcelain"><Image src="/images/catalogue/ed-gold-slingback.jpg" alt="Gold slingback heel reflected on a dark mirror" fill sizes="(min-width:768px) 55vw, 100vw" className="object-cover" /></div>
            <div className="absolute inset-0 bg-gradient-to-t from-noir/55 to-transparent" />
            <div className="absolute bottom-8 left-8 text-ivory">
              <p className="eyebrow !text-champagne">Women&apos;s</p>
              <p className="mt-2 text-4xl">Footwear</p>
              <span className="mt-4 inline-flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.26em]">Heels · Bridal · Flats · Boots <IconArrow className="size-4 transition-transform duration-500 group-hover:translate-x-1" /></span>
            </div>
          </Link>
          {[
            { href: "/handbags", title: "Handbags", sub: "Totes · Clutches · Crossbody", img: "/images/catalogue/ed-bag-carry.jpg" },
            { href: "/accessories", title: "Accessories", sub: "Scarves · Belts · Jewellery", img: "/images/catalogue/ed-flatlay.jpg" },
          ].map((c, i) => (
            <Link key={c.href} href={c.href} className="reveal group relative block aspect-[16/10]" style={{ transitionDelay: `${(i + 1) * 120}ms` }}>
              <div className="img-zoom absolute inset-0 bg-porcelain"><Image src={c.img} alt={c.title} fill sizes="(min-width:768px) 40vw, 100vw" className="object-cover" /></div>
              <div className="absolute inset-0 bg-gradient-to-t from-noir/55 to-transparent" />
              <div className="absolute bottom-6 left-6 text-ivory">
                <p className="text-3xl">{c.title}</p>
                <span className="mt-2 inline-flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.26em]">{c.sub} <IconArrow className="size-4 transition-transform duration-500 group-hover:translate-x-1" /></span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* New arrivals */}
      <section className="container-lux pb-24">
        <SectionHead eyebrow="Just Arrived" title="New Arrivals" href="/new-arrivals" />
        <Rail products={newArrivals} ctx={ctx} wished={wished} />
      </section>

      {/* Editorial campaign */}
      <section className="bg-porcelain">
        <div className="container-lux grid items-center gap-12 py-24 md:grid-cols-2">
          <div className="reveal img-zoom relative aspect-[4/5] bg-sand">
            <Image src="/images/catalogue/ed-ivory-collection.jpg" alt="The ivory collection" fill sizes="(min-width:768px) 45vw, 100vw" className="object-cover" />
          </div>
          <div className="reveal max-w-lg md:pl-8">
            <p className="eyebrow">The Campaign</p>
            <h2 className="title mt-4">Ivory, Champagne &amp; the Light of Late Afternoon</h2>
            <p className="mt-6 text-lg leading-relaxed text-cocoa">
              Our atelier returns to the quiet palette that defines Metro Shoes: buttery nappa, satin finished by hand, and heels balanced so precisely that an evening feels effortless.
            </p>
            <p className="mt-4 leading-relaxed text-cocoa">Every pair is cushioned with a leather footbed and finished in our Faisalabad workshop.</p>
            <Link href="/shoes/heels" className="btn btn-ghost mt-9">Discover the heels</Link>
          </div>
        </div>
      </section>

      {/* Best-selling footwear */}
      <section className="container-lux py-24">
        <SectionHead eyebrow="Most Loved" title="Best-selling Footwear" href="/shoes?sort=best-selling" />
        <Rail products={bestShoes} ctx={ctx} wished={wished} />
      </section>

      {/* Seasonal collection */}
      <section className="relative overflow-hidden bg-espresso text-ivory">
        <div className="container-lux grid gap-12 py-24 lg:grid-cols-[1fr_1.6fr]">
          <div className="reveal self-center">
            <p className="eyebrow !text-champagne">Seasonal Collection</p>
            <h2 className="title mt-4">The Bridal Atelier</h2>
            <p className="mt-6 max-w-md leading-relaxed text-ivory/75">
              Satin courts, crystal sandals and gilded pumps for mehndi, baraat and walima — each finished with a cushioned insole for long celebrations.
            </p>
            <Link href="/shoes/bridal-formal" className="btn btn-light mt-9">Shop bridal &amp; formal</Link>
          </div>
          <div className="grid grid-cols-3 gap-4">
            {seasonal.map((p, i) => (
              <Link key={p.id} href={`/product/${p.slug}`} className="reveal group" style={{ transitionDelay: `${i * 120}ms` }}>
                <div className="img-zoom relative aspect-[3/4] bg-cocoa">
                  {p.images[0] && <Image src={p.images[0].url} alt={p.images[0].alt} fill sizes="(min-width:1024px) 20vw, 33vw" className="object-cover" />}
                </div>
                <p className="mt-3 text-sm md:text-base">{p.name}</p>
                <p className="text-sm text-champagne">{ctx.price(p.effectivePricePkr)}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured handbags */}
      <section className="container-lux py-24">
        <SectionHead eyebrow="Carry Beautifully" title="Featured Handbags" href="/handbags" />
        <Rail products={bags} ctx={ctx} wished={wished} />
        <p className="reveal mt-8 border-l-2 border-champagne pl-4 text-cocoa">
          Pair any full-price handbag with full-price shoes and receive {(await getSettings()).bundleBp / 100}% off the handbag — applied automatically in your bag.
        </p>
      </section>

      {/* Accessories */}
      <section className="container-lux pb-24">
        <SectionHead eyebrow="The Finishing Touch" title="Accessories" href="/accessories" />
        <Rail products={accessories} ctx={ctx} wished={wished} />
      </section>

      {/* Sale */}
      {sale.length > 0 && (
        <section className="border-y hairline bg-porcelain">
          <div className="container-lux py-24">
            <SectionHead eyebrow="Final Pieces" title="The Sale" href="/sale" cta="Shop the sale" />
            <Rail products={sale} ctx={ctx} wished={wished} />
            <p className="mt-8 text-sm text-cocoa">Sale items may be returned for an exchange or store credit only.</p>
          </div>
        </section>
      )}

      {/* Testimonials */}
      <section className="container-lux py-24 text-center">
        <p className="eyebrow reveal">In Their Words</p>
        <p className="mt-2 text-xs text-taupe">Sample testimonials for this demonstration store</p>
        <div className="mt-12 grid gap-12 md:grid-cols-3">
          {[
            { q: "The bridal heels were comfortable through a twelve-hour baraat. Beautifully made and delivered two days early.", n: "Hira A., Faisalabad" },
            { q: "The leather tote has become my everyday bag. The stitching is impeccable and it ages wonderfully.", n: "Emily R., London" },
            { q: "I called about my size before confirming the order and the team were so patient. True luxury service.", n: "Sana M., Karachi" },
          ].map((t, i) => (
            <figure key={t.n} className="reveal" style={{ transitionDelay: `${i * 120}ms` }}>
              <blockquote className="text-xl italic leading-relaxed">&ldquo;{t.q}&rdquo;</blockquote>
              <figcaption className="mt-5 text-[0.7rem] uppercase tracking-[0.26em] text-gold">{t.n}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Newsletter */}
      <section className="relative overflow-hidden bg-noir">
        <Image src="/images/catalogue/ed-night-street.jpg" alt="" fill sizes="100vw" className="object-cover opacity-35" />
        <div className="container-lux relative grid gap-10 py-24 text-ivory md:grid-cols-2 md:items-center">
          <div className="reveal">
            <p className="eyebrow !text-champagne">Private Previews</p>
            <h2 className="title mt-4">Be First to the New Season</h2>
            <p className="mt-4 max-w-md text-ivory/75">Early access to new arrivals, the Bridal Atelier and seasonal sales.</p>
          </div>
          <div className="reveal"><NewsletterForm region={ctx.region} dark /></div>
        </div>
      </section>
    </>
  );
}
