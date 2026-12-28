import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { gbpToPkr } from "@/lib/money";
import { loyaltyTierFor, type LoyaltyTier } from "@/lib/pricing";

/**
 * Loyalty – Annexe A6. Spend = goods value of COMPLETED (delivered), non-returned
 * orders placed in the previous 12 months. GBP orders count at the exchange
 * rate on the order date (stored on the order as goods_total_pkr_equiv);
 * refunded value is deducted at the same rate.
 */
export async function twelveMonthSpendPkr(customerId: number, now = new Date()): Promise<number> {
  const since = new Date(now);
  since.setFullYear(since.getFullYear() - 1);
  const rows = await db()
    .prepare(
      `SELECT goods_total_pkr_equiv, refunded_total, currency, exchange_rate4, order_total
         FROM orders
        WHERE customer_id = ? AND placed_at >= ? AND placed_at <= ?
          AND status IN ('DELIVERED','RETURN_REQUESTED','RETURN_RECEIVED','REFUNDED')`,
    )
    .all(customerId, since.toISOString(), now.toISOString()) as {
    goods_total_pkr_equiv: number;
    refunded_total: number;
    currency: "PKR" | "GBP";
    exchange_rate4: number | null;
  }[];
  let total = 0;
  for (const r of rows) {
    const refundedPkr = r.currency === "GBP" && r.exchange_rate4 ? gbpToPkr(r.refunded_total, r.exchange_rate4) : r.refunded_total;
    total += Math.max(0, r.goods_total_pkr_equiv - refundedPkr);
  }
  return total;
}

export async function customerLoyalty(customerId: number | null | undefined): Promise<{ tier: LoyaltyTier; bp: number; spendPkr: number; nextTier: { tier: LoyaltyTier; needPkr: number } | null }> {
  if (!customerId) return { tier: "BRONZE", bp: 0, spendPkr: 0, nextTier: null };
  const s = await getSettings();
  const spendPkr = await twelveMonthSpendPkr(customerId);
  const { tier, bp } = loyaltyTierFor(spendPkr, s);
  const nextTier =
    tier === "BRONZE"
      ? { tier: "SILVER" as const, needPkr: s.loyaltySilverPkr - spendPkr }
      : tier === "SILVER"
        ? { tier: "GOLD" as const, needPkr: s.loyaltyGoldPkr - spendPkr }
        : null;
  return { tier, bp, spendPkr, nextTier };
}
