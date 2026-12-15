import { db, nowIso } from "@/lib/db";

/**
 * Business settings. Every rate or threshold Annexe A marks "for assessment
 * purposes" lives here and can be changed by an Administrator at
 * /admin/settings – nothing below is used directly by the business logic
 * except as the initial seed value.
 */
export interface DeliveryBand {
  /** goods total (after discounts) strictly below this amount … */
  belowMinor: number;
  /** … pays this delivery fee */
  feeMinor: number;
}

export interface BusinessSettings {
  // A4 currency
  gbpMarginBp: number;
  rateRefreshHours: number;
  rateMaxAgeHours: number;
  rateLockMinutes: number;
  demoRateEnabled: boolean;
  demoRate4: number;
  // A5 limits
  minOrderPkr: number;
  maxOrderPkr: number;
  minOrderGbp: number;
  maxOrderGbp: number;
  maxQtyPerVariant: number;
  // A6 discounts
  bundleBp: number;
  discountCapBp: number;
  loyaltySilverPkr: number;
  loyaltyGoldPkr: number;
  loyaltySilverBp: number;
  loyaltyGoldBp: number;
  // A7 delivery
  deliveryBandsPk: DeliveryBand[];
  deliveryBandsUk: DeliveryBand[];
  codFeePkr: number;
  // A8 tax
  taxRatePkBp: number;
  taxRateUkBp: number;
  // A9 payment
  codMaxOrderPkr: number;
  bankTransferHours: number;
  // A10 confirmation
  confirmHoursStandard: number;
  confirmHoursBankTransfer: number;
  maxContactAttempts: number;
  // A11 delivery attempts
  maxFurtherDeliveryAttempts: number;
  // A2 accounts
  maxFailedLogins: number;
  lockoutMinutes: number;
  resetLinkMinutes: number;
  verifyLinkHours: number;
  maxAddresses: number;
  // A3 cart
  loggedInCartDays: number;
  // A12 stock
  lowStockThreshold: number;
  // A13 returns
  returnWindowDays: number;
  // Store
  storeName: string;
  bankAccountDetails: string;
  demoMailboxEnabled: boolean;
  announcement: string;
}

export const DEFAULT_SETTINGS: BusinessSettings = {
  gbpMarginBp: 10_200,
  rateRefreshHours: 24,
  rateMaxAgeHours: 72,
  rateLockMinutes: 30,
  demoRateEnabled: true,
  demoRate4: 3_750_000,
  minOrderPkr: 150_000,
  maxOrderPkr: 50_000_000,
  minOrderGbp: 1_000,
  maxOrderGbp: 200_000,
  maxQtyPerVariant: 5,
  bundleBp: 1_000,
  discountCapBp: 3_000,
  loyaltySilverPkr: 5_000_000,
  loyaltyGoldPkr: 15_000_000,
  loyaltySilverBp: 500,
  loyaltyGoldBp: 1_000,
  deliveryBandsPk: [
    { belowMinor: 500_000, feeMinor: 25_000 },
    { belowMinor: 1_000_000, feeMinor: 15_000 },
  ],
  deliveryBandsUk: [
    { belowMinor: 5_000, feeMinor: 499 },
    { belowMinor: 10_000, feeMinor: 299 },
  ],
  codFeePkr: 10_000,
  taxRatePkBp: 1_800,
  taxRateUkBp: 2_000,
  codMaxOrderPkr: 5_000_000,
  bankTransferHours: 48,
  confirmHoursStandard: 24,
  confirmHoursBankTransfer: 48,
  maxContactAttempts: 3,
  maxFurtherDeliveryAttempts: 2,
  maxFailedLogins: 5,
  lockoutMinutes: 15,
  resetLinkMinutes: 30,
  verifyLinkHours: 48,
  maxAddresses: 5,
  loggedInCartDays: 30,
  lowStockThreshold: 5,
  returnWindowDays: 14,
  storeName: "Metro Shoes",
  bankAccountDetails: "Metro Shoes (Pvt) Ltd · Demo Bank Ltd · IBAN PK00 DEMO 0000 0000 0000 0000 (demonstration account)",
  demoMailboxEnabled: true,
  announcement: "Complimentary delivery on orders over Rs 10,000 in Pakistan and £100 in the United Kingdom",
};

export const SETTING_DESCRIPTIONS: Partial<Record<keyof BusinessSettings, string>> = {
  gbpMarginBp: "Currency-conversion margin applied to GBP prices (basis points, 10,200 = ×1.02) – A4",
  rateRefreshHours: "Refresh the live exchange rate at least this often (hours) – A4",
  rateMaxAgeHours: "If no live rate can be fetched, a stored rate younger than this may be used (hours) – A4",
  rateLockMinutes: "Exchange rate is locked for this long once checkout starts (minutes) – A4",
  demoRateEnabled: "Allow a clearly labelled DEMONSTRATION rate when no live or recent rate exists",
  demoRate4: "Demonstration rate, PKR per £1 × 10,000 (3,750,000 = Rs 375.00)",
  minOrderPkr: "Minimum order, goods after discounts, paisa – A5",
  maxOrderPkr: "Maximum order, goods after discounts, paisa – A5",
  minOrderGbp: "Minimum order, goods after discounts, pence – A5",
  maxOrderGbp: "Maximum order, goods after discounts, pence – A5",
  maxQtyPerVariant: "Maximum quantity of one variant per order – A5",
  bundleBp: "Bundle offer discount on the cheapest qualifying handbag (bp) – A6",
  discountCapBp: "Bundle + loyalty + promo may not exceed this share of full-price goods (bp) – A6",
  loyaltySilverPkr: "Silver tier threshold, 12-month spend in paisa – A6",
  loyaltyGoldPkr: "Gold tier threshold, 12-month spend in paisa – A6",
  loyaltySilverBp: "Silver tier discount (bp) – A6",
  loyaltyGoldBp: "Gold tier discount (bp) – A6",
  deliveryBandsPk: "Pakistan delivery bands (JSON list of {belowMinor, feeMinor}) – A7",
  deliveryBandsUk: "United Kingdom delivery bands (JSON list of {belowMinor, feeMinor}) – A7",
  codFeePkr: "Cash-on-delivery fee, paisa – A7/A9",
  taxRatePkBp: "Pakistan sales tax (bp) – A8",
  taxRateUkBp: "United Kingdom VAT (bp) – A8",
  codMaxOrderPkr: "Cash on delivery is offered for order totals up to this amount (paisa) – A9",
  bankTransferHours: "Bank transfer payment window (hours) – A9",
  confirmHoursStandard: "Automatic cancellation if unconfirmed after this many hours – A10",
  confirmHoursBankTransfer: "Automatic cancellation window for bank-transfer orders (hours) – A10",
  maxContactAttempts: "Maximum customer contact attempts – A10",
  maxFurtherDeliveryAttempts: "Further delivery attempts after a failed delivery – A11",
  maxFailedLogins: "Failed logins before an account is locked – A2/A14",
  lockoutMinutes: "Account lockout duration (minutes) – A2",
  resetLinkMinutes: "Password-reset link lifetime (minutes) – A2",
  verifyLinkHours: "Email verification link lifetime (hours)",
  maxAddresses: "Maximum saved delivery addresses – A2",
  loggedInCartDays: "Logged-in carts are kept for this many days – A3",
  lowStockThreshold: "Low-stock alert when available stock falls to this level or below – A12",
  returnWindowDays: "Return window after delivery (days) – A13",
  storeName: "Store name used in notifications",
  bankAccountDetails: "Bank details shown for bank-transfer orders",
  demoMailboxEnabled: "Show the simulated email/SMS outbox to customers for demonstrations",
  announcement: "Announcement bar text",
};

let cache: { at: number; value: BusinessSettings } | null = null;

export function getSettings(): BusinessSettings {
  if (cache && Date.now() - cache.at < 2_000) return cache.value;
  const rows = db().prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in DEFAULT_SETTINGS) {
      try {
        merged[r.key] = JSON.parse(r.value);
      } catch {
        /* keep default */
      }
    }
  }
  const value = merged as unknown as BusinessSettings;
  cache = { at: Date.now(), value };
  return value;
}

export function updateSetting<K extends keyof BusinessSettings>(key: K, value: BusinessSettings[K], actor: string) {
  db()
    .prepare(
      `INSERT INTO settings (key, value, description, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .run(key, JSON.stringify(value), SETTING_DESCRIPTIONS[key] ?? null, nowIso(), actor);
  cache = null;
}

export function seedDefaultSettings() {
  const insert = db().prepare(
    "INSERT OR IGNORE INTO settings (key, value, description, updated_at, updated_by) VALUES (?, ?, ?, ?, 'seed')",
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insert.run(k, JSON.stringify(v), SETTING_DESCRIPTIONS[k as keyof BusinessSettings] ?? null, nowIso());
  }
  cache = null;
}

export function invalidateSettingsCache() {
  cache = null;
}
