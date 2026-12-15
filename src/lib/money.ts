/**
 * Money helpers.
 *
 * Amounts are integers in minor units (paisa / pence). Every calculated
 * amount is rounded to 2 decimal places, half up, at each step (Annexe A4),
 * which in minor units means rounding to the nearest integer, half up.
 */

export type Currency = "PKR" | "GBP";
export type Region = "PK" | "UK";

export const currencyForRegion = (r: Region): Currency => (r === "UK" ? "GBP" : "PKR");
export const regionForCurrency = (c: Currency): Region => (c === "GBP" ? "UK" : "PK");

/** Integer division rounded half up (for non-negative operands). */
export function roundDiv(numerator: number, denominator: number): number {
  if (denominator <= 0) throw new Error("roundDiv: denominator must be positive");
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
    throw new Error("roundDiv: operands must be safe integers");
  }
  if (numerator < 0) return -roundDiv(-numerator, denominator);
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/** amount × bp / 10,000, rounded half up. 1% = 100 bp. */
export const percentOf = (amountMinor: number, bp: number) => roundDiv(amountMinor * bp, 10_000);

/**
 * GBP price = (PKR price ÷ exchange rate) × margin  (Annexe A4)
 *   pkrMinor : paisa
 *   rate4    : PKR per £1 × 10,000  (375.00 → 3,750,000)
 *   marginBp : 10,200 for × 1.02
 * returns pence:  pkrMinor × marginBp / rate4   (units cancel exactly)
 */
export function pkrToGbpPrice(pkrMinor: number, rate4: number, marginBp: number): number {
  return roundDiv(pkrMinor * marginBp, rate4);
}

/** Plain conversion of a PKR amount to GBP with no margin (used for fixed promo values / thresholds). */
export function pkrToGbpPlain(pkrMinor: number, rate4: number): number {
  return roundDiv(pkrMinor * 10_000, rate4);
}

/** GBP pence back to PKR paisa at a given rate (loyalty spend, A6). */
export function gbpToPkr(gbpMinor: number, rate4: number): number {
  return roundDiv(gbpMinor * rate4, 10_000);
}

/** Inclusive tax: tax = total × rate ÷ (100 + rate)  (Annexe A8). */
export function includedTax(totalMinor: number, rateBp: number): number {
  return roundDiv(totalMinor * rateBp, 10_000 + rateBp);
}

const SYMBOL: Record<Currency, string> = { PKR: "Rs", GBP: "£" };

/** Rs 12,000.00 / £24.48 – always two decimals with the correct symbol. */
export function formatMoney(minor: number, currency: Currency): string {
  const negative = minor < 0;
  const abs = Math.abs(minor);
  const units = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  const grouped = units.toLocaleString("en-GB");
  const body = currency === "PKR" ? `Rs ${grouped}.${cents}` : `£${grouped}.${cents}`;
  return negative ? `−${body}` : body;
}

export const currencySymbol = (c: Currency) => SYMBOL[c];

/** Parse "12,000.50" / "12000.5" into minor units, or null when invalid. */
export function parseMoneyInput(input: string): number | null {
  const cleaned = input.replace(/[,\s]/g, "").replace(/^(rs|£)/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** rate4 → "375.0000" style display. */
export const formatRate = (rate4: number) => (rate4 / 10_000).toFixed(4);
