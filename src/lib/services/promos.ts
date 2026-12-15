import { db, nowIso } from "@/lib/db";
import type { PromoInput } from "@/lib/pricing";

/**
 * Promo codes – Annexe A6. One code per order; percentage or fixed (PKR,
 * converted for GBP orders); start/end dates; optional minimum spend; total
 * and per-customer usage limits; never valid on sale items. Every rejection
 * gives the specific reason. (Minimum spend is checked by the pricing engine
 * because it depends on the basket.)
 */

export interface PromoRow {
  id: number;
  code: string;
  description: string | null;
  discount_type: "PERCENT" | "FIXED";
  value: number;
  starts_at: string;
  ends_at: string;
  min_spend_pkr_minor: number | null;
  total_usage_limit: number | null;
  per_customer_limit: number | null;
  is_active: number;
  created_at: string;
}

export type PromoCheck = { ok: true; promo: PromoRow; input: PromoInput } | { ok: false; reason: string };

export function usageCount(promoId: number, customerId?: number) {
  const sql = customerId
    ? "SELECT COUNT(*) n FROM promo_redemptions WHERE promo_id = ? AND customer_id = ? AND voided_at IS NULL"
    : "SELECT COUNT(*) n FROM promo_redemptions WHERE promo_id = ? AND voided_at IS NULL";
  return (db().prepare(sql).get(...(customerId ? [promoId, customerId] : [promoId])) as { n: number }).n;
}

export function checkPromo(rawCode: string, customerId: number | null, now = new Date()): PromoCheck {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, reason: "Enter a promo code." };
  const promo = db().prepare("SELECT * FROM promo_codes WHERE code = ?").get(code) as PromoRow | undefined;
  if (!promo || !promo.is_active) return { ok: false, reason: `We don't recognise the code "${code}". Please check and try again.` };
  const t = nowIso(now);
  if (t < promo.starts_at) return { ok: false, reason: `The code ${code} is not valid yet – it starts on ${new Date(promo.starts_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` };
  if (t > promo.ends_at) return { ok: false, reason: `The code ${code} expired on ${new Date(promo.ends_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` };
  if (promo.total_usage_limit != null && usageCount(promo.id) >= promo.total_usage_limit) return { ok: false, reason: `The code ${code} has been used the maximum number of times and is no longer available.` };
  if (customerId && promo.per_customer_limit != null && usageCount(promo.id, customerId) >= promo.per_customer_limit)
    return { ok: false, reason: `You have already used the code ${code} the maximum number of times allowed (${promo.per_customer_limit}).` };
  return {
    ok: true,
    promo,
    input: { code: promo.code, type: promo.discount_type, value: promo.value, minSpendPkr: promo.min_spend_pkr_minor },
  };
}

export const listPromos = () => db().prepare("SELECT * FROM promo_codes ORDER BY created_at DESC").all() as PromoRow[];
