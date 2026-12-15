import { addHours, addMinutes, db, nowIso, tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { hashPassword, hashPasswordSync, verifyPassword } from "@/lib/auth/password";
import { hashToken, newToken, type StaffRole } from "@/lib/auth/session";
import { notifyCustomer } from "@/lib/services/notifications";
import { addressSchema, normaliseMobile, normalisePostcode, type AddressInput } from "@/lib/validation";

/** Customer & staff accounts – Annexe A2 and A14. */

let dummy: string | null = null;
const dummyHash = () => (dummy ??= hashPasswordSync("timing-equaliser"));

interface LockableRow {
  id: number;
  password_hash: string;
  failed_attempts: number;
  locked_until: string | null;
  is_active: number;
}

/**
 * Shared login rule: 5 failed attempts lock the account for 15 minutes.
 * Returns the user id on success, throws BusinessError otherwise.
 */
async function checkLogin(table: "customers" | "staff", email: string, password: string): Promise<number> {
  const s = getSettings();
  const row = db()
    .prepare(`SELECT id, password_hash, failed_attempts, locked_until, is_active FROM ${table} WHERE email = ?`)
    .get(email.trim().toLowerCase()) as LockableRow | undefined;
  const generic = new BusinessError("The email address or password is incorrect.", "BAD_CREDENTIALS");
  if (!row) {
    await verifyPassword(password, dummyHash()); // equalise timing so emails cannot be enumerated
    throw generic;
  }
  if (!row.is_active) throw new BusinessError("This account has been deactivated. Please contact Metro Shoes.", "INACTIVE");
  const now = new Date();
  if (row.locked_until && new Date(row.locked_until) > now) {
    const mins = Math.ceil((new Date(row.locked_until).getTime() - now.getTime()) / 60_000);
    throw new BusinessError(
      `This account is locked after ${s.maxFailedLogins} unsuccessful sign-in attempts. Please try again in ${mins} minute${mins === 1 ? "" : "s"}.`,
      "LOCKED",
    );
  }
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) {
    const attempts = row.failed_attempts + 1;
    if (attempts >= s.maxFailedLogins) {
      db().prepare(`UPDATE ${table} SET failed_attempts = 0, locked_until = ? WHERE id = ?`).run(nowIso(addMinutes(now, s.lockoutMinutes)), row.id);
      throw new BusinessError(
        `Too many unsuccessful attempts. For your security this account is locked for ${s.lockoutMinutes} minutes.`,
        "LOCKED",
      );
    }
    db().prepare(`UPDATE ${table} SET failed_attempts = ?, locked_until = NULL WHERE id = ?`).run(attempts, row.id);
    const left = s.maxFailedLogins - attempts;
    throw new BusinessError(
      `The email address or password is incorrect. ${left} attempt${left === 1 ? "" : "s"} remaining before the account is locked.`,
      "BAD_CREDENTIALS",
    );
  }
  db().prepare(`UPDATE ${table} SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?`).run(nowIso(now), row.id);
  return row.id;
}

export const loginCustomer = (email: string, password: string) => checkLogin("customers", email, password);
export const loginStaff = (email: string, password: string) => checkLogin("staff", email, password);

// ---------------------------------------------------------------------------
// Registration and email verification
// ---------------------------------------------------------------------------

export async function registerCustomer(input: {
  fullName: string;
  email: string;
  mobile: string;
  region: "PK" | "UK";
  password: string;
  marketing?: boolean;
}): Promise<number> {
  const email = input.email.trim().toLowerCase();
  const exists = db().prepare("SELECT 1 FROM customers WHERE email = ?").get(email);
  if (exists) throw new BusinessError("An account already exists for this email address. Please sign in or reset your password.", "EMAIL_TAKEN");
  const hash = await hashPassword(input.password);
  const id = Number(
    db()
      .prepare(
        "INSERT INTO customers (full_name, email, mobile, password_hash, region, marketing_opt_in, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(input.fullName.trim(), email, normaliseMobile(input.mobile), hash, input.region, input.marketing ? 1 : 0, nowIso()).lastInsertRowid,
  );
  sendVerificationEmail(id);
  return id;
}

function issueToken(customerId: number, purpose: "VERIFY_EMAIL" | "RESET_PASSWORD", expires: Date): string {
  const token = newToken();
  db().prepare("UPDATE auth_tokens SET used_at = ? WHERE customer_id = ? AND purpose = ? AND used_at IS NULL").run(nowIso(), customerId, purpose);
  db()
    .prepare("INSERT INTO auth_tokens (token_hash, customer_id, purpose, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .run(hashToken(token), customerId, purpose, nowIso(), nowIso(expires));
  return token;
}

const appUrl = () => process.env.APP_URL ?? "http://localhost:3000";

export function sendVerificationEmail(customerId: number) {
  const token = issueToken(customerId, "VERIFY_EMAIL", addHours(new Date(), getSettings().verifyLinkHours));
  notifyCustomer({
    customerId,
    subject: "Please verify your email address",
    email: `Welcome to Metro Shoes. Please verify your email address before placing your first order:\n\n${appUrl()}/verify-email?token=${token}\n\nThis link expires in ${getSettings().verifyLinkHours} hours.`,
  });
}

export function verifyEmail(token: string): number {
  const row = db()
    .prepare("SELECT customer_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND purpose = 'VERIFY_EMAIL'")
    .get(hashToken(token)) as { customer_id: number; expires_at: string; used_at: string | null } | undefined;
  if (!row) throw new BusinessError("This verification link is not valid.");
  if (row.used_at) throw new BusinessError("This verification link has already been used.");
  if (new Date(row.expires_at) < new Date()) throw new BusinessError("This verification link has expired. Please request a new one from your account.");
  tx(() => {
    db().prepare("UPDATE auth_tokens SET used_at = ? WHERE token_hash = ?").run(nowIso(), hashToken(token));
    db().prepare("UPDATE customers SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").run(nowIso(), row.customer_id);
  });
  return row.customer_id;
}

// ---------------------------------------------------------------------------
// Password reset (link valid for 30 minutes)
// ---------------------------------------------------------------------------

export function requestPasswordReset(email: string) {
  const c = db().prepare("SELECT id FROM customers WHERE email = ? AND is_active = 1").get(email.trim().toLowerCase()) as { id: number } | undefined;
  if (!c) return; // never reveal whether an account exists
  const minutes = getSettings().resetLinkMinutes;
  const token = issueToken(c.id, "RESET_PASSWORD", addMinutes(new Date(), minutes));
  notifyCustomer({
    customerId: c.id,
    subject: "Reset your Metro Shoes password",
    email: `We received a request to reset your password. Use this link within ${minutes} minutes:\n\n${appUrl()}/reset-password?token=${token}\n\nIf you did not ask for this, you can ignore this email.`,
    sms: `A password reset was requested for your account. The link we emailed expires in ${minutes} minutes.`,
  });
}

export function checkResetToken(token: string): { customerId: number } {
  const row = db()
    .prepare("SELECT customer_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND purpose = 'RESET_PASSWORD'")
    .get(hashToken(token)) as { customer_id: number; expires_at: string; used_at: string | null } | undefined;
  if (!row || row.used_at) throw new BusinessError("This password-reset link is not valid or has already been used.", "TOKEN_INVALID");
  if (new Date(row.expires_at) < new Date()) throw new BusinessError("This password-reset link has expired (links last 30 minutes). Please request a new one.", "TOKEN_EXPIRED");
  return { customerId: row.customer_id };
}

export async function resetPassword(token: string, password: string) {
  const { customerId } = checkResetToken(token);
  const hash = await hashPassword(password);
  tx(() => {
    db().prepare("UPDATE auth_tokens SET used_at = ? WHERE token_hash = ?").run(nowIso(), hashToken(token));
    db().prepare("UPDATE customers SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?").run(hash, customerId);
    db().prepare("DELETE FROM sessions WHERE user_type = 'customer' AND user_id = ?").run(customerId);
  });
  notifyCustomer({ customerId, subject: "Your password has been changed", email: "Your Metro Shoes password was changed. If this was not you, please contact us immediately." });
}

export async function changePassword(customerId: number, current: string, next: string) {
  const row = db().prepare("SELECT password_hash FROM customers WHERE id = ?").get(customerId) as { password_hash: string };
  if (!(await verifyPassword(current, row.password_hash))) throw new BusinessError("Your current password is incorrect.");
  db().prepare("UPDATE customers SET password_hash = ? WHERE id = ?").run(await hashPassword(next), customerId);
}

export function updateProfile(customerId: number, fullName: string, mobile: string, region: "PK" | "UK") {
  db().prepare("UPDATE customers SET full_name = ?, mobile = ?, region = ? WHERE id = ?").run(fullName.trim(), normaliseMobile(mobile), region, customerId);
}

// ---------------------------------------------------------------------------
// Addresses (max 5; PK needs city + province, UK needs a valid postcode)
// ---------------------------------------------------------------------------

export interface AddressRow {
  id: number;
  customer_id: number;
  label: string;
  recipient_name: string;
  mobile: string;
  line1: string;
  line2: string | null;
  city: string;
  province: string | null;
  postcode: string | null;
  country: "PK" | "UK";
  is_default: number;
}

export const listAddresses = (customerId: number) =>
  db().prepare("SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id").all(customerId) as AddressRow[];

export const getAddress = (customerId: number, id: number) =>
  db().prepare("SELECT * FROM addresses WHERE customer_id = ? AND id = ?").get(customerId, id) as AddressRow | undefined;

export function saveAddress(customerId: number, raw: AddressInput, addressId?: number, makeDefault = false): number {
  const a = addressSchema.parse(raw);
  const values = {
    label: a.label || "Home",
    recipient: a.recipientName,
    mobile: normaliseMobile(a.mobile),
    line1: a.line1,
    line2: a.line2 || null,
    city: a.city,
    province: a.country === "PK" ? a.province : null,
    postcode: a.country === "UK" ? normalisePostcode(a.postcode) : null,
    country: a.country,
  };
  return tx(() => {
    let id = addressId;
    if (id) {
      if (!getAddress(customerId, id)) throw new BusinessError("Address not found.");
      db()
        .prepare(
          "UPDATE addresses SET label=@label, recipient_name=@recipient, mobile=@mobile, line1=@line1, line2=@line2, city=@city, province=@province, postcode=@postcode, country=@country WHERE id=@id",
        )
        .run({ ...values, id });
    } else {
      const count = (db().prepare("SELECT COUNT(*) n FROM addresses WHERE customer_id = ?").get(customerId) as { n: number }).n;
      const max = getSettings().maxAddresses;
      if (count >= max) throw new BusinessError(`You can save up to ${max} delivery addresses. Please remove one before adding another.`, "ADDRESS_LIMIT");
      id = Number(
        db()
          .prepare(
            `INSERT INTO addresses (customer_id, label, recipient_name, mobile, line1, line2, city, province, postcode, country, is_default, created_at)
             VALUES (@customer, @label, @recipient, @mobile, @line1, @line2, @city, @province, @postcode, @country, @isDefault, @now)`,
          )
          .run({ ...values, customer: customerId, isDefault: count === 0 ? 1 : 0, now: nowIso() }).lastInsertRowid,
      );
    }
    if (makeDefault) {
      db().prepare("UPDATE addresses SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE customer_id = ?").run(id, customerId);
    }
    return id as number;
  });
}

export function deleteAddress(customerId: number, id: number) {
  tx(() => {
    const a = getAddress(customerId, id);
    if (!a) throw new BusinessError("Address not found.");
    db().prepare("DELETE FROM addresses WHERE id = ?").run(id);
    if (a.is_default) db().prepare("UPDATE addresses SET is_default = 1 WHERE id = (SELECT id FROM addresses WHERE customer_id = ? ORDER BY id LIMIT 1)").run(customerId);
  });
}

// ---------------------------------------------------------------------------
// Staff management (Administrator)
// ---------------------------------------------------------------------------

export async function createStaff(input: { fullName: string; email: string; role: StaffRole; password: string }) {
  const email = input.email.trim().toLowerCase();
  if (db().prepare("SELECT 1 FROM staff WHERE email = ?").get(email)) throw new BusinessError("A staff account already uses this email address.");
  db()
    .prepare("INSERT INTO staff (full_name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(input.fullName.trim(), email, await hashPassword(input.password), input.role, nowIso());
}

export function setStaffStatus(id: number, active: boolean, role?: StaffRole) {
  db().prepare("UPDATE staff SET is_active = ?, role = COALESCE(?, role) WHERE id = ?").run(active ? 1 : 0, role ?? null, id);
  if (!active) db().prepare("DELETE FROM sessions WHERE user_type = 'staff' AND user_id = ?").run(id);
}

export function unlockAccount(table: "customers" | "staff", id: number) {
  db().prepare(`UPDATE ${table} SET failed_attempts = 0, locked_until = NULL WHERE id = ?`).run(id);
}
