/**
 * Pricing engine – Annexe A4 (currency), A5 (limits), A6 (discounts),
 * A7 (delivery) and A8 (tax).
 *
 * This module is deliberately PURE: it takes plain data and returns a quote,
 * with no database or clock access. The same function prices the cart, the
 * checkout, the placed order and an order amended during confirmation, so
 * all four always agree. The two worked examples of Annexe A16 are
 * reproduced exactly by tests/pricing.test.ts.
 *
 * Order of operations (A6):
 *   1. sale price replaces normal price – sale lines get no further discount
 *   2. bundle: ≥1 full-price shoe line and ≥1 full-price handbag line →
 *      10% off ONE unit of the cheapest qualifying handbag (one per order)
 *   3. loyalty: tier % of the remaining full-price goods
 *   4. promo code: % of remaining full-price goods, or a fixed amount
 *   cap: steps 2–4 together ≤ 30% of the full-price goods total
 * Every amount is rounded half-up to the minor unit at each step (A4).
 */
import {
  type Currency,
  formatMoney,
  includedTax,
  percentOf,
  pkrToGbpPlain,
  pkrToGbpPrice,
} from "@/lib/money";
import type { BusinessSettings, DeliveryBand } from "@/lib/settings";

export type CategorySlug = "shoes" | "handbags" | "accessories";
export type PaymentMethod = "CARD" | "COD" | "BANK_TRANSFER";
export type LoyaltyTier = "BRONZE" | "SILVER" | "GOLD";

export interface PricingLineInput {
  key: string | number;
  categorySlug: CategorySlug;
  pricePkr: number; // regular price, paisa
  salePricePkr: number | null; // optional sale price, paisa
  quantity: number;
}

export interface PromoInput {
  code: string;
  type: "PERCENT" | "FIXED";
  value: number; // bp for PERCENT, paisa for FIXED
  minSpendPkr: number | null;
}

export interface PricingContext {
  currency: Currency;
  rate4: number | null; // required for GBP
  loyaltyTier: LoyaltyTier;
  loyaltyBp: number;
  promo: PromoInput | null;
  paymentMethod: PaymentMethod | null;
  settings: Pick<
    BusinessSettings,
    | "gbpMarginBp"
    | "bundleBp"
    | "discountCapBp"
    | "deliveryBandsPk"
    | "deliveryBandsUk"
    | "codFeePkr"
    | "taxRatePkBp"
    | "taxRateUkBp"
    | "minOrderPkr"
    | "maxOrderPkr"
    | "minOrderGbp"
    | "maxOrderGbp"
  >;
}

export interface PricedLine {
  key: string | number;
  categorySlug: CategorySlug;
  quantity: number;
  isSale: boolean;
  unitPrice: number; // order currency
  unitPricePkr: number; // base currency price actually used
  regularUnitPrice: number; // order currency, before sale
  lineTotal: number;
  lineDiscount: number; // allocated share of bundle + loyalty + promo
}

export interface Quote {
  currency: Currency;
  lines: PricedLine[];
  fullPriceTotal: number;
  saleTotal: number;
  merchandiseTotal: number;
  bundleDiscount: number;
  bundleLineKey: string | number | null;
  loyaltyTier: LoyaltyTier;
  loyaltyBp: number;
  loyaltyDiscount: number;
  promoCode: string | null;
  promoDiscount: number;
  promoMessage: string | null; // reason a promo gave nothing
  discountCap: number;
  discountCapApplied: boolean;
  totalDiscount: number;
  goodsTotal: number;
  deliveryFee: number;
  codFee: number;
  orderTotal: number;
  taxLabel: string;
  taxRateBp: number;
  taxIncluded: number;
  limitError: string | null;
}

export function unitPriceInCurrency(pkrMinor: number, ctx: Pick<PricingContext, "currency" | "rate4" | "settings">): number {
  if (ctx.currency === "PKR") return pkrMinor;
  if (!ctx.rate4) throw new Error("A GBP price needs an exchange rate");
  return pkrToGbpPrice(pkrMinor, ctx.rate4, ctx.settings.gbpMarginBp);
}

export function deliveryFeeFor(goodsTotal: number, bands: DeliveryBand[]): number {
  const sorted = [...bands].sort((a, b) => a.belowMinor - b.belowMinor);
  for (const band of sorted) if (goodsTotal < band.belowMinor) return band.feeMinor;
  return 0;
}

/** Split `amount` across lines in proportion to `weights`, remainder to the largest weight. */
function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (amount === 0 || total === 0) return weights.map(() => 0);
  const shares = weights.map((w) => Math.floor((amount * w) / total));
  let remainder = amount - shares.reduce((a, b) => a + b, 0);
  const order = weights.map((w, i) => [w, i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; remainder > 0; k = (k + 1) % order.length, remainder--) shares[order[k][1]] += 1;
  return shares;
}

export function priceOrder(inputLines: PricingLineInput[], ctx: PricingContext): Quote {
  const { settings, currency } = ctx;

  // Step 1 – sale price replaces normal price; convert per unit, then × qty.
  const lines: PricedLine[] = inputLines.map((l) => {
    const isSale = l.salePricePkr != null && l.salePricePkr < l.pricePkr;
    const unitPricePkr = isSale ? (l.salePricePkr as number) : l.pricePkr;
    const unitPrice = unitPriceInCurrency(unitPricePkr, ctx);
    return {
      key: l.key,
      categorySlug: l.categorySlug,
      quantity: l.quantity,
      isSale,
      unitPrice,
      unitPricePkr,
      regularUnitPrice: unitPriceInCurrency(l.pricePkr, ctx),
      lineTotal: unitPrice * l.quantity,
      lineDiscount: 0,
    };
  });

  const fullLines = lines.filter((l) => !l.isSale);
  const fullPriceTotal = fullLines.reduce((s, l) => s + l.lineTotal, 0);
  const saleTotal = lines.filter((l) => l.isSale).reduce((s, l) => s + l.lineTotal, 0);

  // Step 2 – bundle offer.
  let bundleDiscount = 0;
  let bundleLineKey: string | number | null = null;
  const hasFullShoe = fullLines.some((l) => l.categorySlug === "shoes");
  const fullBags = fullLines.filter((l) => l.categorySlug === "handbags");
  if (hasFullShoe && fullBags.length > 0) {
    const cheapest = fullBags.reduce((a, b) => (b.unitPrice < a.unitPrice ? b : a));
    bundleDiscount = percentOf(cheapest.unitPrice, settings.bundleBp);
    bundleLineKey = cheapest.key;
  }

  // Step 3 – loyalty on remaining full-price goods.
  const afterBundle = fullPriceTotal - bundleDiscount;
  let loyaltyDiscount = ctx.loyaltyBp > 0 ? percentOf(afterBundle, ctx.loyaltyBp) : 0;

  // Step 4 – promo code (never on sale items).
  let promoDiscount = 0;
  let promoMessage: string | null = null;
  if (ctx.promo) {
    const minSpend =
      ctx.promo.minSpendPkr == null
        ? null
        : currency === "PKR"
          ? ctx.promo.minSpendPkr
          : pkrToGbpPlain(ctx.promo.minSpendPkr, ctx.rate4 as number);
    if (fullPriceTotal === 0) {
      promoMessage = "Promo codes are not valid on sale items, and your bag only contains sale items.";
    } else if (minSpend != null && fullPriceTotal < minSpend) {
      promoMessage = `This code needs a minimum spend of ${formatMoney(minSpend, currency)} on full-price items.`;
    } else {
      const remaining = afterBundle - loyaltyDiscount;
      if (ctx.promo.type === "PERCENT") {
        promoDiscount = percentOf(remaining, ctx.promo.value);
      } else {
        const fixed = currency === "PKR" ? ctx.promo.value : pkrToGbpPlain(ctx.promo.value, ctx.rate4 as number);
        promoDiscount = Math.min(fixed, remaining);
      }
    }
  }

  // Cap – steps 2–4 must not exceed 30% of the full-price goods total.
  const discountCap = percentOf(fullPriceTotal, settings.discountCapBp);
  let discountCapApplied = false;
  let excess = bundleDiscount + loyaltyDiscount + promoDiscount - discountCap;
  if (excess > 0) {
    discountCapApplied = true;
    // reduce in reverse order of application: promo, then loyalty, then bundle
    const cut = (value: number) => {
      const c = Math.min(value, excess);
      excess -= c;
      return value - c;
    };
    promoDiscount = cut(promoDiscount);
    loyaltyDiscount = cut(loyaltyDiscount);
    bundleDiscount = cut(bundleDiscount);
  }
  const totalDiscount = bundleDiscount + loyaltyDiscount + promoDiscount;

  // Allocate discounts to lines (needed for accurate partial refunds).
  if (bundleLineKey != null) {
    const bl = lines.find((l) => l.key === bundleLineKey);
    if (bl) bl.lineDiscount += bundleDiscount;
  }
  const shares = allocate(
    loyaltyDiscount + promoDiscount,
    fullLines.map((l) => l.lineTotal),
  );
  fullLines.forEach((l, i) => (l.lineDiscount += shares[i]));

  const merchandiseTotal = fullPriceTotal + saleTotal;
  const goodsTotal = merchandiseTotal - totalDiscount;

  // A7 – delivery on goods total after discounts; COD fee (Pakistan only).
  const deliveryFee =
    lines.length === 0 ? 0 : deliveryFeeFor(goodsTotal, currency === "PKR" ? settings.deliveryBandsPk : settings.deliveryBandsUk);
  const codFee = ctx.paymentMethod === "COD" && currency === "PKR" ? settings.codFeePkr : 0;
  const orderTotal = goodsTotal + deliveryFee + codFee;

  // A8 – tax included in prices, on goods and delivery.
  const taxRateBp = currency === "PKR" ? settings.taxRatePkBp : settings.taxRateUkBp;
  const taxIncluded = includedTax(orderTotal, taxRateBp);
  const taxLabel = currency === "PKR" ? "Sales tax" : "VAT";

  // A5 – order limits on goods after discounts.
  let limitError: string | null = null;
  if (lines.length > 0) {
    const [min, max] = currency === "PKR" ? [settings.minOrderPkr, settings.maxOrderPkr] : [settings.minOrderGbp, settings.maxOrderGbp];
    const fmt = (v: number) => formatMoney(v, currency);
    if (goodsTotal < min) limitError = `The minimum order is ${fmt(min)} of goods after discounts.`;
    else if (goodsTotal > max) limitError = `The maximum order is ${fmt(max)} of goods after discounts.`;
  }

  return {
    currency,
    lines,
    fullPriceTotal,
    saleTotal,
    merchandiseTotal,
    bundleDiscount,
    bundleLineKey: bundleDiscount > 0 ? bundleLineKey : null,
    loyaltyTier: ctx.loyaltyTier,
    loyaltyBp: ctx.loyaltyBp,
    loyaltyDiscount,
    promoCode: ctx.promo?.code ?? null,
    promoDiscount,
    promoMessage,
    discountCap,
    discountCapApplied,
    totalDiscount,
    goodsTotal,
    deliveryFee,
    codFee,
    orderTotal,
    taxLabel,
    taxRateBp,
    taxIncluded,
    limitError,
  };
}

export function loyaltyTierFor(spendPkr: number, s: Pick<BusinessSettings, "loyaltySilverPkr" | "loyaltyGoldPkr" | "loyaltySilverBp" | "loyaltyGoldBp">): {
  tier: LoyaltyTier;
  bp: number;
} {
  if (spendPkr >= s.loyaltyGoldPkr) return { tier: "GOLD", bp: s.loyaltyGoldBp };
  if (spendPkr >= s.loyaltySilverPkr) return { tier: "SILVER", bp: s.loyaltySilverBp };
  return { tier: "BRONZE", bp: 0 };
}
