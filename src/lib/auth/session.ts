import crypto from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { addDays, addHours, db, nowIso } from "@/lib/db";

/**
 * Server-side sessions. The browser only holds a random 256-bit token in an
 * HttpOnly, SameSite=Lax cookie; the database stores its SHA-256 hash, so a
 * leaked database cannot be used to hijack sessions. Customer and staff
 * sessions use separate cookies so the back office stays independent.
 */

export const CUSTOMER_COOKIE = "ms_session";
export const STAFF_COOKIE = "ms_staff_session";
export const GUEST_CART_COOKIE = "ms_cart";
export const REGION_COOKIE = "ms_region";

export type StaffRole = "ORDER_HANDLER" | "WAREHOUSE" | "ADMIN";

export interface CustomerSession {
  id: number;
  full_name: string;
  email: string;
  mobile: string;
  region: "PK" | "UK";
}

export interface StaffSession {
  id: number;
  full_name: string;
  email: string;
  role: StaffRole;
}

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
export const newToken = () => crypto.randomBytes(32).toString("base64url");

const secure = process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";

export async function createSession(userType: "customer" | "staff", userId: number) {
  const token = newToken();
  const now = new Date();
  const expires = userType === "customer" ? addDays(now, 30) : addHours(now, 12);
  const ua = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  await db()
    .prepare("INSERT INTO sessions (token_hash, user_type, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)")
    .run(hashToken(token), userType, userId, nowIso(now), nowIso(expires), ua);
  (await cookies()).set(userType === "customer" ? CUSTOMER_COOKIE : STAFF_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
}

export async function destroySession(userType: "customer" | "staff") {
  const jar = await cookies();
  const name = userType === "customer" ? CUSTOMER_COOKIE : STAFF_COOKIE;
  const token = jar.get(name)?.value;
  if (token) await db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  jar.delete(name);
}

async function sessionUserId(token: string | undefined, userType: "customer" | "staff"): Promise<number | null> {
  if (!token) return null;
  const row = await db()
    .prepare("SELECT user_id FROM sessions WHERE token_hash = ? AND user_type = ? AND expires_at > ?")
    .get(hashToken(token), userType, nowIso()) as { user_id: number } | undefined;
  return row?.user_id ?? null;
}

export const getCustomer = cache(async (): Promise<CustomerSession | null> => {
  const id = await sessionUserId((await cookies()).get(CUSTOMER_COOKIE)?.value, "customer");
  if (!id) return null;
  return (
    (await db()
      .prepare("SELECT id, full_name, email, mobile, region FROM customers WHERE id = ? AND is_active = 1")
      .get(id) as CustomerSession | undefined) ?? null
  );
});

export const getStaff = cache(async (): Promise<StaffSession | null> => {
  const id = await sessionUserId((await cookies()).get(STAFF_COOKIE)?.value, "staff");
  if (!id) return null;
  return (await db().prepare("SELECT id, full_name, email, role FROM staff WHERE id = ? AND is_active = 1").get(id) as StaffSession | undefined) ?? null;
});

export async function requireCustomer(next = "/account"): Promise<CustomerSession> {
  const c = await getCustomer();
  if (!c) redirect(`/login?next=${encodeURIComponent(next)}`);
  return c;
}

/** Role-based access control for the back office (A14). Administrators may do everything. */
export async function requireStaff(roles?: StaffRole[]): Promise<StaffSession> {
  const s = await getStaff();
  if (!s) redirect("/admin/login");
  if (roles && s.role !== "ADMIN" && !roles.includes(s.role)) redirect("/admin?denied=1");
  return s;
}

export function staffCan(staff: Pick<StaffSession, "role">, roles: StaffRole[]) {
  return staff.role === "ADMIN" || roles.includes(staff.role);
}

export const staffActor = (s: StaffSession) => ({ type: "STAFF" as const, id: s.id, label: `${s.full_name} (${roleLabel(s.role)})` });
export const customerActor = (c: Pick<CustomerSession, "id" | "full_name">) => ({ type: "CUSTOMER" as const, id: c.id, label: `${c.full_name} (customer)` });

export function roleLabel(role: StaffRole) {
  return role === "ORDER_HANDLER" ? "Order Handler" : role === "WAREHOUSE" ? "Warehouse / Dispatch" : "Administrator";
}
