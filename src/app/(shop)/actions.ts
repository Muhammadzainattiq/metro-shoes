"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { guard, type FormState } from "@/lib/actions";
import { readCartIdentity, writeCartIdentity, safeNext } from "@/lib/storefront";
import { addToCart, mergeGuestCart, removeItem, updateQuantity, restoreCartItems } from "@/lib/services/cart";
import { createSession, destroySession, getCustomer, GUEST_CART_COOKIE, REGION_COOKIE } from "@/lib/auth/session";
import { loginCustomer, registerCustomer, requestPasswordReset, resetPassword, sendVerificationEmail } from "@/lib/services/accounts";
import { toggleWishlist } from "@/lib/services/wishlist";
import { db, nowIso } from "@/lib/db";
import { emailSchema, fieldErrors, formInt, formString, passwordSchema, registrationSchema } from "@/lib/validation";
import { BusinessError } from "@/lib/errors";

// ---------------------------------------------------------------------------
// Region / currency
// ---------------------------------------------------------------------------
export async function setRegionAction(formData: FormData) {
  const region = formString(formData, "region") === "UK" ? "UK" : "PK";
  (await cookies()).set(REGION_COOKIE, region, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  refresh();
}

// ---------------------------------------------------------------------------
// Shopping bag (A3)
// ---------------------------------------------------------------------------
export async function addToBagAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const identity = await writeCartIdentity();
  return guard(
    "storefront.addToBag",
    () => {
      const variantId = formInt(formData, "variantId");
      if (!Number.isFinite(variantId)) return { ok: false, error: "Please choose a colour and size." };
      const qty = Math.max(1, formInt(formData, "quantity") || 1);
      const { message } = addToCart(identity, variantId, qty);
      refresh();
      return { ok: true, message };
    },
    { cart: identity, userType: identity.customerId ? "customer" : undefined, userId: identity.customerId },
  );
}

export async function updateBagAction(formData: FormData) {
  const identity = await readCartIdentity();
  await guard("storefront.updateBag", () => {
    updateQuantity(identity, formInt(formData, "itemId"), formInt(formData, "quantity"));
    return { ok: true };
  }, { cart: identity });
  refresh();
}

export async function removeBagAction(formData: FormData) {
  const identity = await readCartIdentity();
  await guard("storefront.removeBag", () => {
    removeItem(identity, formInt(formData, "itemId"));
    return { ok: true };
  }, { cart: identity });
  refresh();
}

/** Restore a bag the browser cached locally after a failure. */
export async function restoreBagAction(items: { variantId: number; quantity: number }[]): Promise<{ restored: number; skipped: number }> {
  const identity = await writeCartIdentity();
  const clean = (Array.isArray(items) ? items : []).slice(0, 50).map((i) => ({ variantId: Number(i.variantId), quantity: Number(i.quantity) })).filter((i) => Number.isInteger(i.variantId) && Number.isInteger(i.quantity) && i.quantity > 0);
  const result = restoreCartItems(identity, clean);
  refresh();
  return result;
}

// ---------------------------------------------------------------------------
// Wishlist
// ---------------------------------------------------------------------------
export async function toggleWishlistAction(formData: FormData) {
  const customer = await getCustomer();
  const productId = formInt(formData, "productId");
  if (!customer) redirect(`/login?next=${encodeURIComponent(safeNext(formString(formData, "back"), "/wishlist"))}`);
  if (Number.isFinite(productId)) toggleWishlist(customer.id, productId);
  refresh();
}

// ---------------------------------------------------------------------------
// Newsletter
// ---------------------------------------------------------------------------
export async function newsletterAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return guard("storefront.newsletter", () => {
    const parsed = emailSchema.safeParse(formString(formData, "email"));
    if (!parsed.success) return { ok: false, error: "Enter a valid email address." };
    db().prepare("INSERT INTO newsletter_subscribers (email, region, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING").run(parsed.data, formString(formData, "region") || null, nowIso());
    return { ok: true, message: "Thank you — you are on the list for new arrivals and private previews." };
  });
}

// ---------------------------------------------------------------------------
// Customer accounts (A2)
// ---------------------------------------------------------------------------
async function startCustomerSession(customerId: number) {
  const jar = await cookies();
  const guest = jar.get(GUEST_CART_COOKIE)?.value;
  await createSession("customer", customerId);
  if (guest) {
    mergeGuestCart(guest, customerId); // A2: guest bag merges into the account bag
    jar.delete(GUEST_CART_COOKIE);
  }
  const region = (db().prepare("SELECT region FROM customers WHERE id = ?").get(customerId) as { region: string }).region;
  jar.set(REGION_COOKIE, region, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = formString(formData, "email");
  const next = safeNext(formString(formData, "next"));
  const result = await guard("storefront.login", async () => {
    const id = loginCustomer(email, formString(formData, "password"));
    await startCustomerSession(await id);
    return { ok: true };
  });
  if (!result.ok) return { ...result, values: { email } };
  redirect(next);
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    fullName: formString(formData, "fullName"),
    email: formString(formData, "email"),
    region: formString(formData, "region"),
    mobile: formString(formData, "mobile"),
  };
  const parsed = registrationSchema.safeParse({ ...values, password: formString(formData, "password"), confirmPassword: formString(formData, "confirmPassword"), marketing: formData.get("marketing") === "on" });
  if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fields: fieldErrors(parsed.error), values };
  const result = await guard("storefront.register", async () => {
    const id = await registerCustomer(parsed.data);
    await startCustomerSession(id);
    return { ok: true };
  });
  if (!result.ok) return { ...result, values };
  redirect("/account?welcome=1");
}

export async function logoutAction() {
  await destroySession("customer");
  redirect("/");
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return guard("storefront.forgotPassword", () => {
    const parsed = emailSchema.safeParse(formString(formData, "email"));
    if (!parsed.success) return { ok: false, error: "Enter a valid email address." };
    requestPasswordReset(parsed.data);
    return { ok: true, message: "If an account exists for that address, we have emailed a reset link. It expires in 30 minutes." };
  });
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const pw = formString(formData, "password");
  const parsed = passwordSchema.safeParse(pw);
  if (!parsed.success) return { ok: false, fields: { password: parsed.error.issues[0].message } };
  if (pw !== formString(formData, "confirmPassword")) return { ok: false, fields: { confirmPassword: "Passwords do not match." } };
  const result = await guard("storefront.resetPassword", async () => {
    await resetPassword(formString(formData, "token"), pw);
    return { ok: true };
  });
  if (!result.ok) return result;
  redirect("/login?reset=1");
}

export async function resendVerificationAction(): Promise<FormState> {
  const customer = await getCustomer();
  if (!customer) redirect("/login");
  return guard("storefront.resendVerification", () => {
    if (customer.email_verified_at) throw new BusinessError("Your email address is already verified.");
    sendVerificationEmail(customer.id);
    return { ok: true, message: `We have sent a new verification link to ${customer.email}.` };
  });
}
