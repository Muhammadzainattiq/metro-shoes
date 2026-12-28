import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { getCustomer, GUEST_CART_COOKIE, REGION_COOKIE, newToken } from "@/lib/auth/session";
import { getActiveRate, type ActiveRate } from "@/lib/services/exchange";
import { getSettings } from "@/lib/settings";
import { formatMoney, pkrToGbpPrice, type Currency, type Region } from "@/lib/money";
import type { CartIdentity } from "@/lib/services/cart";

/** Per-request storefront context: region, display currency, exchange rate. */
export interface ShopContext {
  region: Region;
  currency: Currency;
  rate: ActiveRate | null;
  /** UK shoppers see PKR when no valid rate exists, and UK checkout is disabled. */
  ukUnavailable: boolean;
  toDisplay: (pkr: number) => number;
  price: (pkr: number) => string;
}

export const getShopContext = cache(async (): Promise<ShopContext> => {
  const jar = await cookies();
  const customer = await getCustomer();
  const cookieRegion = jar.get(REGION_COOKIE)?.value;
  const region: Region = cookieRegion === "UK" || cookieRegion === "PK" ? cookieRegion : (customer?.region ?? "PK");
  if (region === "PK") {
    return { region, currency: "PKR", rate: null, ukUnavailable: false, toDisplay: (p) => p, price: (p) => formatMoney(p, "PKR") };
  }
  const rate = await getActiveRate({ allowFetch: true });
  if (!rate) {
    return { region, currency: "PKR", rate: null, ukUnavailable: true, toDisplay: (p) => p, price: (p) => formatMoney(p, "PKR") };
  }
  const margin = (await getSettings()).gbpMarginBp;
  const toDisplay = (p: number) => pkrToGbpPrice(p, rate.rate4, margin);
  return { region, currency: "GBP", rate, ukUnavailable: false, toDisplay, price: (p) => formatMoney(toDisplay(p), "GBP") };
});

/** Cart identity for reads (never creates a cookie). */
export async function readCartIdentity(): Promise<CartIdentity> {
  const customer = await getCustomer();
  if (customer) return { customerId: customer.id };
  const guest = (await cookies()).get(GUEST_CART_COOKIE)?.value;
  return { guestToken: guest ?? null };
}

/** Cart identity for writes – creates the guest session cookie when needed (server actions only). */
export async function writeCartIdentity(): Promise<CartIdentity> {
  const customer = await getCustomer();
  if (customer) return { customerId: customer.id };
  const jar = await cookies();
  let guest = jar.get(GUEST_CART_COOKIE)?.value;
  if (!guest) {
    guest = newToken();
    // session cookie (no expiry) – guest carts last for the browser session (A3)
    jar.set(GUEST_CART_COOKIE, guest, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1" });
  }
  return { guestToken: guest };
}

export const safeNext = (next: string | null | undefined, fallback = "/account") =>
  next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/admin") ? next : fallback;
