import Link from "next/link";
import Image from "next/image";
import { reconcileCart } from "@/lib/services/cart";
import { getShopContext, readCartIdentity } from "@/lib/storefront";
import { getCustomer } from "@/lib/auth/session";
import { customerLoyalty } from "@/lib/services/loyalty";
import { priceOrder } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/money";
import { removeBagAction, updateBagAction } from "@/app/(shop)/actions";
import { QuoteSummary } from "@/components/shop/QuoteSummary";
import { BagCache } from "@/components/shop/BagCache";
import { QtySelect } from "@/components/shop/QtySelect";

export const metadata = { title: "Shopping Bag" };

export default async function BagPage() {
  const [ctx, customer, identity] = await Promise.all([getShopContext(), getCustomer(), readCartIdentity()]);
  const s = await getSettings();
  // A3: stock and prices are re-checked every time the bag is viewed.
  const { lines, notices } = await reconcileCart(identity, ctx.price);
  const loyalty = await customerLoyalty(customer?.id);
  const quote =
    lines.length > 0
      ? priceOrder(
          lines.map((l) => ({ key: l.variantId, categorySlug: l.categorySlug, pricePkr: l.pricePkr, salePricePkr: l.salePricePkr, quantity: l.quantity })),
          { currency: ctx.currency, rate4: ctx.rate?.rate4 ?? null, loyaltyTier: loyalty.tier, loyaltyBp: loyalty.bp, promo: null, paymentMethod: null, settings: s },
        )
      : null;
  const priced = new Map(quote?.lines.map((l) => [l.key, l]) ?? []);
  const m = (v: number) => formatMoney(v, ctx.currency);

  return (
    <section className="container-lux py-14">
      <p className="eyebrow">Your Selection</p>
      <h1 className="display mt-3">Shopping Bag</h1>
      <div className="mt-10">
        <BagCache items={lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity }))} />
        {notices.length > 0 && (
          <div className="mb-8 space-y-2" role="status">
            {notices.map((n, i) => <p key={i} className={`notice ${n.kind === "unavailable" || n.kind === "stock" ? "notice-error" : ""}`}>{n.message}</p>)}
          </div>
        )}
      </div>
      {lines.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-2xl">Your bag is empty</p>
          <p className="note mt-3">Discover the season&apos;s new arrivals.</p>
          <Link href="/new-arrivals" className="btn mt-8">Shop new arrivals</Link>
        </div>
      ) : (
        <div className="grid gap-14 lg:grid-cols-[1.6fr_1fr]">
          <ul className="divide-y divide-sand border-y hairline">
            {lines.map((l) => {
              const p = priced.get(l.variantId);
              return (
                <li key={l.itemId} className="grid grid-cols-[96px_1fr] gap-5 py-7 md:grid-cols-[120px_1fr_auto]">
                  <Link href={`/product/${l.productSlug}`} className="relative aspect-[4/5] bg-porcelain">
                    {l.image && <Image src={l.image} alt={l.productName} fill sizes="120px" className="object-cover" />}
                  </Link>
                  <div>
                    <p className="text-[0.64rem] uppercase tracking-[0.24em] text-cocoa">{l.subcategoryName}</p>
                    <Link href={`/product/${l.productSlug}`} className="mt-1 block text-lg">{l.productName}</Link>
                    <p className="note mt-1">{l.colour}{l.sizeLabel ? ` · Size ${l.sizeLabel}` : ""}{l.material ? ` · ${l.material}` : ""}</p>
                    <p className="mt-1 text-xs text-taupe">SKU {l.sku}</p>
                    {l.salePricePkr != null && <p className="mt-1 text-xs text-rose">Sale item · exchange or store credit only</p>}
                    {l.available <= s.lowStockThreshold && <p className="mt-1 text-xs text-gold">Only {l.available} left</p>}
                    <div className="mt-4 flex items-center gap-6">
                      <form action={updateBagAction}>
                        <input type="hidden" name="itemId" value={l.itemId} />
                        <QtySelect value={l.quantity} max={Math.min(s.maxQtyPerVariant, Math.max(l.available, l.quantity))} />
                      </form>
                      <form action={removeBagAction}>
                        <input type="hidden" name="itemId" value={l.itemId} />
                        <button className="cursor-pointer text-[0.68rem] uppercase tracking-[0.22em] underline underline-offset-4">Remove</button>
                      </form>
                    </div>
                  </div>
                  <div className="col-start-2 md:col-start-auto md:text-right">
                    {p && (
                      <>
                        <p>{m(p.lineTotal)}</p>
                        <p className="text-sm text-cocoa">{l.quantity} × {m(p.unitPrice)}</p>
                        {p.isSale && <p className="text-sm text-taupe line-through">{m(p.regularUnitPrice * l.quantity)}</p>}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <aside className="h-fit bg-porcelain p-8 lg:sticky lg:top-40">
            <h2 className="mb-6 text-2xl">Summary</h2>
            {quote && <QuoteSummary quote={quote} estimate />}
            {quote?.limitError && <p className="notice notice-error mt-6">{quote.limitError}</p>}
            {!customer && <p className="note mt-6">Sign in to see your loyalty discount. Promotional codes are entered at checkout.</p>}
            {ctx.ukUnavailable ? (
              <p className="notice notice-error mt-6">UK checkout is unavailable until a current exchange rate can be obtained.</p>
            ) : (
              <Link href="/checkout" className={`btn mt-8 w-full ${quote?.limitError ? "pointer-events-none opacity-40" : ""}`} aria-disabled={!!quote?.limitError}>
                {customer ? "Proceed to checkout" : "Sign in to checkout"}
              </Link>
            )}
            <p className="note mt-5">Stock is confirmed when you place your order — items in your bag are not reserved.{customer ? ` Your bag is saved for ${s.loggedInCartDays} days.` : " Guest bags last for this browser session."}</p>
          </aside>
        </div>
      )}
    </section>
  );
}
