import Image from "next/image";
import { listProducts, type ListingFilters, type SortKey } from "@/lib/services/catalogue";
import { getShopContext } from "@/lib/storefront";
import { getCustomer } from "@/lib/auth/session";
import { wishlistIds } from "@/lib/services/wishlist";
import { currencySymbol } from "@/lib/money";
import { ProductCard } from "./ProductCard";
import { Filters } from "./Filters";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const arr = (v: string | string[] | undefined) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const SORTS: SortKey[] = ["newest", "price-asc", "price-desc", "best-selling"];

export async function Listing({
  base,
  searchParams,
  eyebrow,
  title,
  intro,
  banner,
  path,
}: {
  base: ListingFilters;
  searchParams: Record<string, string | string[] | undefined>;
  eyebrow: string;
  title: string;
  intro?: string | null;
  banner?: string | null;
  path: string;
}) {
  const [ctx, customer] = await Promise.all([getShopContext(), getCustomer()]);
  const wished = new Set(await wishlistIds(customer?.id));
  const sp = searchParams;
  const toMinor = (s: string) => {
    const n = Number.parseFloat(s.replace(/[^0-9.]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  };
  const sort = (SORTS as string[]).includes(one(sp.sort)) ? (one(sp.sort) as SortKey) : "newest";
  const category = one(sp.category);
  const filters: ListingFilters = {
    ...base,
    category: base.category ?? (["shoes", "handbags", "accessories"].includes(category) ? category : undefined),
    sub: base.sub ?? arr(sp.sub),
    sizes: arr(sp.size),
    colours: arr(sp.colour),
    minPrice: toMinor(one(sp.min)),
    maxPrice: toMinor(one(sp.max)),
    inStock: one(sp.instock) === "1",
    sort,
  };
  const { products, facets, total } = await listProducts(filters, ctx.toDisplay);

  return (
    <>
      {banner ? (
        <section className="relative h-[38vh] min-h-[280px] overflow-hidden bg-noir">
          <Image src={banner} alt="" fill priority sizes="100vw" className="animate-fade-in object-cover opacity-70" />
          <div className="absolute inset-0 bg-gradient-to-t from-noir/60 to-transparent" />
          <div className="container-lux relative flex h-full flex-col justify-end pb-10 text-ivory">
            <p className="eyebrow animate-fade-up !text-champagne">{eyebrow}</p>
            <h1 className="display mt-3 animate-fade-up">{title}</h1>
            {intro && <p className="mt-3 max-w-xl animate-fade-up text-ivory/80">{intro}</p>}
          </div>
        </section>
      ) : (
        <section className="container-lux pb-4 pt-14 text-center">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="display mt-3">{title}</h1>
          {intro && <p className="mx-auto mt-4 max-w-xl text-cocoa">{intro}</p>}
        </section>
      )}
      <section className="container-lux pt-10">
        <Filters
          facets={facets}
          total={total}
          currencySymbol={currencySymbol(ctx.currency)}
          showSubs={!base.sub}
          values={{ sub: arr(sp.sub), size: arr(sp.size), colour: arr(sp.colour), min: one(sp.min), max: one(sp.max), instock: one(sp.instock) === "1", sort, q: base.q, category: base.category ? undefined : category || undefined }}
        />
        {products.length === 0 ? (
          <div className="py-24 text-center">
            <p className="text-2xl">Nothing matches those filters</p>
            <p className="note mt-3">Try removing a filter, or explore our new arrivals.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-12 md:grid-cols-3 md:gap-x-7 lg:grid-cols-4">
            {products.map((p, i) => (
              <div key={p.id} className="reveal" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
                <ProductCard product={p} ctx={ctx} wished={wished.has(p.id)} priority={i < 4} back={path} />
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
