import Link from "next/link";
import Image from "next/image";
import type { ProductView } from "@/lib/services/catalogue";
import type { ShopContext } from "@/lib/storefront";
import { getSettings } from "@/lib/settings";
import { toggleWishlistAction } from "@/app/(shop)/actions";
import { IconHeart } from "@/components/icons";

export function Price({ product, ctx, className = "" }: { product: Pick<ProductView, "pricePkr" | "salePricePkr">; ctx: ShopContext; className?: string }) {
  if (product.salePricePkr != null) {
    return (
      <span className={className}>
        <span className="text-rose">{ctx.price(product.salePricePkr)}</span>{" "}
        <s className="text-taupe">{ctx.price(product.pricePkr)}</s>
      </span>
    );
  }
  return <span className={className}>{ctx.price(product.pricePkr)}</span>;
}

export async function stockTag(p: ProductView): Promise<string | null> {
  if (p.totalAvailable === 0) return "Out of stock";
  const low = (await getSettings()).lowStockThreshold;
  if (p.variants.length === 1 && p.totalAvailable <= low) return `Only ${p.totalAvailable} left`;
  return null;
}

export async function ProductCard({ product, ctx, wished = false, priority = false, back = "/" }: { product: ProductView; ctx: ShopContext; wished?: boolean; priority?: boolean; back?: string }) {
  const [first, second] = product.images;
  const colours = [...new Map(product.variants.map((v) => [v.colour, v.colourHex])).entries()];
  const tag = await stockTag(product);
  const off = product.salePricePkr != null ? Math.round((1 - product.salePricePkr / product.pricePkr) * 100) : 0;
  return (
    <article className="group relative">
      <Link href={`/product/${product.slug}`} className="block">
        <div className="img-zoom relative aspect-[4/5] bg-porcelain">
          {first && (
            <Image src={first.url} alt={first.alt} fill priority={priority} sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw" className={`object-cover ${second ? "group-hover:opacity-0" : ""} ${product.totalAvailable === 0 ? "opacity-60" : ""}`} />
          )}
          {second && <Image src={second.url} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover opacity-0 group-hover:opacity-100" />}
          <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
            {product.isNew && <span className="tag">New</span>}
            {off > 0 && <span className="tag !bg-rose !text-ivory">−{off}%</span>}
            {tag && <span className={`tag ${product.totalAvailable === 0 ? "!bg-noir !text-ivory" : "!text-gold"}`}>{tag}</span>}
          </div>
          <span className="absolute inset-x-3 bottom-3 translate-y-2 bg-ivory/92 py-2.5 text-center text-[0.65rem] uppercase tracking-[0.26em] opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100">
            {product.totalAvailable === 0 ? "View details" : "Quick view"}
          </span>
        </div>
        <div className="mt-4 space-y-1.5">
          <p className="text-[0.64rem] uppercase tracking-[0.24em] text-cocoa">{product.subcategoryName}</p>
          <h3 className="text-[1.05rem] leading-snug">{product.name}</h3>
          <Price product={product} ctx={ctx} className="block text-[0.95rem]" />
        </div>
      </Link>
      {colours.length > 1 && (
        <div className="mt-2 flex gap-1.5" aria-label={`${colours.length} colours`}>
          {colours.slice(0, 5).map(([name, hex]) => (
            <span key={name} title={name} className="size-3 rounded-full border border-sand" style={{ background: hex ?? "#ccc" }} />
          ))}
        </div>
      )}
      <form action={toggleWishlistAction} className="absolute right-3 top-3">
        <input type="hidden" name="productId" value={product.id} />
        <input type="hidden" name="back" value={back} />
        <button className="grid size-9 cursor-pointer place-items-center bg-ivory/80 text-espresso transition hover:bg-ivory" aria-label={wished ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`} aria-pressed={wished}>
          <IconHeart className="size-[1.1rem]" filled={wished} />
        </button>
      </form>
    </article>
  );
}
