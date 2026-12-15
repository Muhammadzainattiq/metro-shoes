import { describe, expect, it } from "vitest";
import { priceOrder, loyaltyTierFor, deliveryFeeFor, type PricingContext } from "@/lib/pricing";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { formatMoney, includedTax, pkrToGbpPrice, roundDiv } from "@/lib/money";

const base = (over: Partial<PricingContext>): PricingContext => ({
  currency: "PKR",
  rate4: null,
  loyaltyTier: "BRONZE",
  loyaltyBp: 0,
  promo: null,
  paymentMethod: "CARD",
  settings: DEFAULT_SETTINGS,
  ...over,
});

describe("Annexe A16 worked examples", () => {
  it("Example 1 – Pakistan, Silver tier, card payment", () => {
    const q = priceOrder(
      [
        { key: "heels", categorySlug: "shoes", pricePkr: 850_000, salePricePkr: null, quantity: 1 },
        { key: "tote", categorySlug: "handbags", pricePkr: 1_200_000, salePricePkr: null, quantity: 1 },
        { key: "scarf", categorySlug: "accessories", pricePkr: 200_000, salePricePkr: 120_000, quantity: 1 },
      ],
      base({ loyaltyTier: "SILVER", loyaltyBp: 500 }),
    );
    expect(q.lines.map((l) => formatMoney(l.lineTotal, "PKR"))).toEqual(["Rs 8,500.00", "Rs 12,000.00", "Rs 1,200.00"]);
    expect(q.bundleDiscount).toBe(120_000); // −1,200.00
    expect(q.bundleLineKey).toBe("tote");
    expect(q.loyaltyDiscount).toBe(96_500); // −965.00
    expect(q.goodsTotal).toBe(1_953_500); // 19,535.00
    expect(q.deliveryFee).toBe(0);
    expect(q.orderTotal).toBe(1_953_500);
    expect(q.taxIncluded).toBe(297_992); // 2,979.92
    expect(q.totalDiscount).toBe(216_500); // 2,165.00
    expect(q.discountCap).toBe(615_000); // 6,150.00
    expect(q.discountCapApplied).toBe(false);
    expect(formatMoney(q.taxIncluded, "PKR")).toBe("Rs 2,979.92");
  });

  it("Example 2 – UK, Bronze tier, card payment, £1 = Rs 375.00", () => {
    const q = priceOrder(
      [
        { key: "boots", categorySlug: "shoes", pricePkr: 1_500_000, salePricePkr: null, quantity: 1 },
        { key: "clutch", categorySlug: "handbags", pricePkr: 900_000, salePricePkr: null, quantity: 1 },
      ],
      base({ currency: "GBP", rate4: 3_750_000 }),
    );
    expect(q.lines[0].unitPrice).toBe(4_080); // £40.80
    expect(q.lines[1].unitPrice).toBe(2_448); // £24.48
    expect(q.bundleDiscount).toBe(245); // 2.448 → £2.45 half up
    expect(q.goodsTotal).toBe(6_283); // £62.83
    expect(q.deliveryFee).toBe(299); // £2.99
    expect(q.orderTotal).toBe(6_582); // £65.82
    expect(q.taxIncluded).toBe(1_097); // £10.97
    expect(formatMoney(q.orderTotal, "GBP")).toBe("£65.82");
  });
});

describe("Rounding and money", () => {
  it("rounds half up", () => {
    expect(roundDiv(2448, 10)).toBe(245);
    expect(roundDiv(5, 2)).toBe(3);
    expect(roundDiv(4, 3)).toBe(1);
    expect(includedTax(1_953_500, 1_800)).toBe(297_992);
  });
  it("converts PKR to GBP with the 2% margin", () => {
    expect(pkrToGbpPrice(900_000, 3_750_000, 10_200)).toBe(2_448);
  });
  it("formats with symbol and two decimals", () => {
    expect(formatMoney(1_200_000, "PKR")).toBe("Rs 12,000.00");
    expect(formatMoney(2_448, "GBP")).toBe("£24.48");
  });
});

describe("Discount rules (A6)", () => {
  it("gives no bundle when the shoe is on sale", () => {
    const q = priceOrder(
      [
        { key: "s", categorySlug: "shoes", pricePkr: 800_000, salePricePkr: 600_000, quantity: 1 },
        { key: "b", categorySlug: "handbags", pricePkr: 1_000_000, salePricePkr: null, quantity: 1 },
      ],
      base({}),
    );
    expect(q.bundleDiscount).toBe(0);
  });

  it("applies bundle to one unit of the cheapest qualifying handbag only", () => {
    const q = priceOrder(
      [
        { key: "s", categorySlug: "shoes", pricePkr: 800_000, salePricePkr: null, quantity: 1 },
        { key: "b1", categorySlug: "handbags", pricePkr: 1_000_000, salePricePkr: null, quantity: 2 },
        { key: "b2", categorySlug: "handbags", pricePkr: 700_000, salePricePkr: null, quantity: 1 },
      ],
      base({}),
    );
    expect(q.bundleLineKey).toBe("b2");
    expect(q.bundleDiscount).toBe(70_000);
  });

  it("never discounts sale items with a promo code", () => {
    const q = priceOrder(
      [{ key: "x", categorySlug: "accessories", pricePkr: 500_000, salePricePkr: 300_000, quantity: 1 }],
      base({ promo: { code: "TEN", type: "PERCENT", value: 1000, minSpendPkr: null } }),
    );
    expect(q.promoDiscount).toBe(0);
    expect(q.promoMessage).toMatch(/sale items/);
  });

  it("enforces the promo minimum spend on full-price goods", () => {
    const q = priceOrder(
      [{ key: "x", categorySlug: "shoes", pricePkr: 400_000, salePricePkr: null, quantity: 1 }],
      base({ promo: { code: "MIN", type: "FIXED", value: 50_000, minSpendPkr: 500_000 } }),
    );
    expect(q.promoDiscount).toBe(0);
    expect(q.promoMessage).toMatch(/minimum spend of Rs 5,000.00/);
  });

  it("caps bundle + loyalty + promo at 30% of full-price goods", () => {
    const q = priceOrder(
      [
        { key: "s", categorySlug: "shoes", pricePkr: 1_000_000, salePricePkr: null, quantity: 1 },
        { key: "b", categorySlug: "handbags", pricePkr: 1_000_000, salePricePkr: null, quantity: 1 },
      ],
      base({ loyaltyTier: "GOLD", loyaltyBp: 1000, promo: { code: "BIG", type: "PERCENT", value: 2500, minSpendPkr: null } }),
    );
    expect(q.discountCap).toBe(600_000);
    expect(q.totalDiscount).toBe(600_000);
    expect(q.discountCapApplied).toBe(true);
    expect(q.bundleDiscount).toBe(100_000); // bundle kept
    expect(q.loyaltyDiscount).toBe(190_000); // loyalty kept
    expect(q.promoDiscount).toBe(310_000); // promo reduced first
  });

  it("converts fixed promo amounts for GBP orders", () => {
    const q = priceOrder(
      [{ key: "s", categorySlug: "shoes", pricePkr: 3_750_000, salePricePkr: null, quantity: 1 }],
      base({ currency: "GBP", rate4: 3_750_000, promo: { code: "F", type: "FIXED", value: 375_000, minSpendPkr: null } }),
    );
    expect(q.promoDiscount).toBe(1_000); // Rs 3,750 → £10.00
  });

  it("allocates discounts across lines without losing a paisa", () => {
    const q = priceOrder(
      [
        { key: "a", categorySlug: "shoes", pricePkr: 333_333, salePricePkr: null, quantity: 1 },
        { key: "b", categorySlug: "accessories", pricePkr: 111_111, salePricePkr: null, quantity: 3 },
      ],
      base({ loyaltyTier: "SILVER", loyaltyBp: 500 }),
    );
    expect(q.lines.reduce((s, l) => s + l.lineDiscount, 0)).toBe(q.totalDiscount);
  });
});

describe("Loyalty tiers (A6)", () => {
  it("assigns tiers on 12-month spend", () => {
    expect(loyaltyTierFor(4_999_999, DEFAULT_SETTINGS).tier).toBe("BRONZE");
    expect(loyaltyTierFor(5_000_000, DEFAULT_SETTINGS)).toEqual({ tier: "SILVER", bp: 500 });
    expect(loyaltyTierFor(14_999_999, DEFAULT_SETTINGS).tier).toBe("SILVER");
    expect(loyaltyTierFor(15_000_000, DEFAULT_SETTINGS)).toEqual({ tier: "GOLD", bp: 1000 });
  });
});

describe("Delivery and limits (A5, A7)", () => {
  it("uses the Pakistan bands", () => {
    expect(deliveryFeeFor(499_999, DEFAULT_SETTINGS.deliveryBandsPk)).toBe(25_000);
    expect(deliveryFeeFor(500_000, DEFAULT_SETTINGS.deliveryBandsPk)).toBe(15_000);
    expect(deliveryFeeFor(999_999, DEFAULT_SETTINGS.deliveryBandsPk)).toBe(15_000);
    expect(deliveryFeeFor(1_000_000, DEFAULT_SETTINGS.deliveryBandsPk)).toBe(0);
  });
  it("uses the UK bands", () => {
    expect(deliveryFeeFor(4_999, DEFAULT_SETTINGS.deliveryBandsUk)).toBe(499);
    expect(deliveryFeeFor(5_000, DEFAULT_SETTINGS.deliveryBandsUk)).toBe(299);
    expect(deliveryFeeFor(10_000, DEFAULT_SETTINGS.deliveryBandsUk)).toBe(0);
  });
  it("adds the cash-on-delivery fee and includes it in tax", () => {
    const q = priceOrder(
      [{ key: "s", categorySlug: "shoes", pricePkr: 400_000, salePricePkr: null, quantity: 1 }],
      base({ paymentMethod: "COD" }),
    );
    expect(q.deliveryFee).toBe(25_000);
    expect(q.codFee).toBe(10_000);
    expect(q.orderTotal).toBe(435_000);
    expect(q.taxIncluded).toBe(includedTax(435_000, 1_800));
  });
  it("rejects orders below the minimum", () => {
    const q = priceOrder([{ key: "s", categorySlug: "accessories", pricePkr: 100_000, salePricePkr: null, quantity: 1 }], base({}));
    expect(q.limitError).toMatch(/minimum order is Rs 1,500.00/);
  });
});
