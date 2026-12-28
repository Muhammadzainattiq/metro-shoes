import crypto from "node:crypto";
import { db, nowIso } from "@/lib/db";
import { BusinessError } from "@/lib/errors";

/**
 * SIMULATED card gateway (sandbox) – Annexe A9.
 *
 * No real payment provider is configured for this academic build, so card
 * payments go through this in-process sandbox, which behaves like a gateway's
 * test mode: documented test card numbers succeed or decline, the server
 * receives only a token, and the database stores ONLY that token and the last
 * four digits. Card numbers and security codes are never stored or logged.
 *
 * Test cards:  4242 4242 4242 4242 (Visa, approved)
 *              5555 5555 5555 4444 (Mastercard, approved)
 *              4000 0000 0000 0002 (declined)
 *              4000 0000 0000 9995 (declined – insufficient funds)
 */

export const SIMULATED_GATEWAY = "SANDBOX (simulated)";

export interface CardInput {
  number: string;
  expiry: string; // MM/YY
  cvc: string;
  name: string;
}

export interface CardToken {
  token: string;
  last4: string;
  brand: string;
}

function luhn(num: string) {
  let sum = 0;
  let dbl = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export function validateCard(card: CardInput, now = new Date()): Record<string, string> {
  const errors: Record<string, string> = {};
  const num = card.number.replace(/[\s-]/g, "");
  if (!/^\d{13,19}$/.test(num) || !luhn(num)) errors.cardNumber = "Enter a valid card number.";
  const m = card.expiry.trim().match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) errors.cardExpiry = "Enter the expiry date as MM/YY.";
  else {
    const exp = new Date(Date.UTC(2000 + Number(m[2]), Number(m[1]), 1));
    if (exp <= now) errors.cardExpiry = "This card has expired.";
  }
  if (!/^\d{3,4}$/.test(card.cvc.trim())) errors.cardCvc = "Enter the 3 or 4 digit security code.";
  if (card.name.trim().length < 2) errors.cardName = "Enter the name shown on the card.";
  return errors;
}

/** Tokenise and charge. Throws BusinessError when declined. */
export function chargeCard(card: CardInput, amount: number, currency: "PKR" | "GBP"): CardToken & { reference: string } {
  const num = card.number.replace(/[\s-]/g, "");
  if (num === "4000000000000002") throw new BusinessError("Your card was declined by the bank. Please use a different card.", "CARD_DECLINED");
  if (num === "4000000000009995") throw new BusinessError("Your card was declined: insufficient funds.", "CARD_DECLINED");
  if (amount <= 0) throw new BusinessError("Nothing to charge.");
  const brand = num.startsWith("4") ? "Visa" : /^5[1-5]/.test(num) || /^2[2-7]/.test(num) ? "Mastercard" : /^3[47]/.test(num) ? "American Express" : "Card";
  void currency;
  return {
    token: `tok_sim_${crypto.randomBytes(12).toString("hex")}`,
    last4: num.slice(-4),
    brand,
    reference: `ch_sim_${crypto.randomBytes(8).toString("hex")}`,
  };
}

export async function recordPayment(p: {
  orderId: number;
  kind: "CHARGE" | "REFUND" | "COD_COLLECTION" | "BANK_TRANSFER_RECEIVED" | "STORE_CREDIT";
  method: string;
  amount: number;
  currency: "PKR" | "GBP";
  token?: string | null;
  last4?: string | null;
  brand?: string | null;
  reference?: string | null;
  recordedBy?: string | null;
  simulated?: boolean;
}) {
  await db()
    .prepare(
      `INSERT INTO payments (order_id, kind, method, gateway, gateway_token, card_brand, card_last4, amount, currency, status, is_simulated, reference, recorded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUCCEEDED', ?, ?, ?, ?)`,
    )
    .run(
      p.orderId,
      p.kind,
      p.method,
      p.method === "CARD" ? SIMULATED_GATEWAY : null,
      p.token ?? null,
      p.brand ?? null,
      p.last4 ?? null,
      p.amount,
      p.currency,
      p.simulated === false ? 0 : 1,
      p.reference ?? `ref_${crypto.randomBytes(6).toString("hex")}`,
      p.recordedBy ?? null,
      nowIso(),
    );
}

/** Simulated refund to the original card (uses the stored token only). */
export async function refundCard(orderId: number, amount: number, currency: "PKR" | "GBP", by: string) {
  if (amount <= 0) return;
  const charge = await db().prepare("SELECT gateway_token, card_last4, card_brand FROM payments WHERE order_id = ? AND kind = 'CHARGE' ORDER BY id LIMIT 1").get(orderId) as
    | { gateway_token: string; card_last4: string; card_brand: string }
    | undefined;
  await recordPayment({
    orderId,
    kind: "REFUND",
    method: "CARD",
    amount,
    currency,
    token: charge?.gateway_token,
    last4: charge?.card_last4,
    brand: charge?.card_brand,
    reference: `re_sim_${crypto.randomBytes(8).toString("hex")}`,
    recordedBy: by,
  });
}
