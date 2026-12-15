import { formatMoney } from "@/lib/money";
import type { Quote } from "@/lib/pricing";

const TIER: Record<string, string> = { BRONZE: "Bronze", SILVER: "Silver", GOLD: "Gold" };

/** Order summary showing every pricing step (A6–A8) so totals can be checked by hand. */
export function QuoteSummary({ quote, estimate = false }: { quote: Quote; estimate?: boolean }) {
  const m = (v: number) => formatMoney(v, quote.currency);
  const saleSaving = quote.lines.filter((l) => l.isSale).reduce((t, l) => t + (l.regularUnitPrice - l.unitPrice) * l.quantity, 0);
  const row = (label: React.ReactNode, value: React.ReactNode, cls = "") => (
    <div className={`flex justify-between gap-6 py-1.5 ${cls}`}><dt>{label}</dt><dd className="text-right">{value}</dd></div>
  );
  return (
    <dl className="text-[0.97rem]">
      {quote.saleTotal > 0 && row("Full-price items", m(quote.fullPriceTotal))}
      {quote.saleTotal > 0 && row(<>Sale items <span className="text-sm text-rose">(saving {m(saleSaving)})</span></>, m(quote.saleTotal))}
      {row("Subtotal", m(quote.merchandiseTotal))}
      {quote.bundleDiscount > 0 && row("Shoes + handbag bundle", `− ${m(quote.bundleDiscount)}`, "text-sage")}
      {quote.loyaltyDiscount > 0 && row(`${TIER[quote.loyaltyTier]} loyalty (${quote.loyaltyBp / 100}%)`, `− ${m(quote.loyaltyDiscount)}`, "text-sage")}
      {quote.promoDiscount > 0 && row(`Promotion ${quote.promoCode}`, `− ${m(quote.promoDiscount)}`, "text-sage")}
      {quote.discountCapApplied && <p className="py-1 text-xs text-cocoa">Discounts are limited to 30% of the full-price total ({m(quote.discountCap)}).</p>}
      {row("Goods total", m(quote.goodsTotal), "border-t hairline mt-2 pt-3")}
      {row(estimate ? "Delivery (estimate)" : "Delivery", quote.deliveryFee === 0 ? "Complimentary" : m(quote.deliveryFee))}
      {quote.codFee > 0 && row("Cash on delivery fee", m(quote.codFee))}
      {row(<span className="text-lg">{estimate ? "Estimated total" : "Total"}</span>, <span className="text-lg">{m(quote.orderTotal)}</span>, "border-t hairline mt-2 pt-3")}
      <p className="pt-1 text-sm text-cocoa">Includes {quote.taxLabel} of {m(quote.taxIncluded)} ({quote.taxRateBp / 100}%)</p>
    </dl>
  );
}
