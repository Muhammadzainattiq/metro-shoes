"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { guard, type FormState } from "@/lib/actions";
import { requireCustomer, customerActor } from "@/lib/auth/session";
import { changePassword, deleteAddress, saveAddress, updateProfile } from "@/lib/services/accounts";
import { cancelOrder, getOrderByNumber, orderItems } from "@/lib/services/orders";
import { requestReturn, type ReturnReason } from "@/lib/services/returns";
import { addressSchema, fieldErrors, formInt, formString, mobileMessage, passwordSchema, validMobile } from "@/lib/validation";
import { safeNext } from "@/lib/storefront";
import { BusinessError } from "@/lib/errors";

export async function profileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await requireCustomer();
  const fullName = formString(formData, "fullName").trim();
  const mobile = formString(formData, "mobile");
  const region = formString(formData, "region") === "UK" ? "UK" : "PK";
  const fields: Record<string, string> = {};
  if (fullName.length < 2) fields.fullName = "Enter your full name.";
  if (!validMobile(mobile, region)) fields.mobile = mobileMessage(region);
  if (Object.keys(fields).length) return { ok: false, fields };
  return guard("account.profile", async () => {
    await updateProfile(c.id, fullName, mobile, region);
    refresh();
    return { ok: true, message: "Your details have been saved." };
  }, { userType: "customer", userId: c.id });
}

export async function passwordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await requireCustomer();
  const next = formString(formData, "newPassword");
  const parsed = passwordSchema.safeParse(next);
  if (!parsed.success) return { ok: false, fields: { newPassword: parsed.error.issues[0].message } };
  if (next !== formString(formData, "confirmPassword")) return { ok: false, fields: { confirmPassword: "Passwords do not match." } };
  return guard("account.password", async () => {
    await changePassword(c.id, formString(formData, "currentPassword"), next);
    return { ok: true, message: "Your password has been changed." };
  }, { userType: "customer", userId: c.id });
}

export async function addressAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await requireCustomer("/account/addresses");
  const raw = {
    label: formString(formData, "label"),
    recipientName: formString(formData, "recipientName"),
    mobile: formString(formData, "mobile"),
    line1: formString(formData, "line1"),
    line2: formString(formData, "line2"),
    city: formString(formData, "city"),
    province: formString(formData, "province"),
    postcode: formString(formData, "postcode"),
    country: formString(formData, "country") === "UK" ? "UK" : "PK",
  } as const;
  const parsed = addressSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted fields.", fields: fieldErrors(parsed.error), values: raw };
  const id = formInt(formData, "addressId");
  const next = formString(formData, "next");
  const result = await guard("account.address", async () => {
    await saveAddress(c.id, parsed.data, Number.isFinite(id) ? id : undefined, formData.get("makeDefault") === "on");
    return { ok: true };
  }, { userType: "customer", userId: c.id });
  if (!result.ok) return { ...result, values: raw };
  redirect(next ? safeNext(next, "/account/addresses") : "/account/addresses?saved=1");
}

export async function deleteAddressAction(formData: FormData) {
  const c = await requireCustomer("/account/addresses");
  await guard("account.deleteAddress", async () => { await deleteAddress(c.id, formInt(formData, "addressId")); return { ok: true }; });
  refresh();
}

export async function defaultAddressAction(formData: FormData) {
  const c = await requireCustomer("/account/addresses");
  const { listAddresses } = await import("@/lib/services/accounts");
  const a = (await listAddresses(c.id)).find((x) => x.id === formInt(formData, "addressId"));
  if (a) {
    await saveAddress(c.id, { label: a.label, recipientName: a.recipient_name, mobile: a.mobile, line1: a.line1, line2: a.line2 ?? "", city: a.city, province: a.province ?? "", postcode: a.postcode ?? "", country: a.country }, a.id, true);
  }
  refresh();
}

export async function cancelOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await requireCustomer("/account/orders");
  return guard("account.cancelOrder", async () => {
    const order = await getOrderByNumber(formString(formData, "orderNumber"));
    if (!order || order.customer_id !== c.id) throw new BusinessError("Order not found.");
    await cancelOrder(order.id, customerActor(c), formString(formData, "reason") || "Cancelled by customer");
    refresh();
    return { ok: true, message: "Your order has been cancelled. Any payment taken will be refunded to the original payment method." };
  }, { userType: "customer", userId: c.id });
}

export async function returnAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const c = await requireCustomer("/account/orders");
  return guard("account.requestReturn", async () => {
    const order = await getOrderByNumber(formString(formData, "orderNumber"));
    if (!order || order.customer_id !== c.id) throw new BusinessError("Order not found.");
    const items = (await orderItems(order.id)).map((i) => ({ orderItemId: i.id, quantity: formInt(formData, `qty-${i.id}`) || 0 }));
    const pref = formString(formData, "salePreference");
    await requestReturn({
      orderId: order.id,
      customerId: c.id,
      actor: customerActor(c),
      items,
      reasonCode: formString(formData, "reason") as ReturnReason,
      reasonText: formString(formData, "details"),
      salePreference: pref === "EXCHANGE" || pref === "STORE_CREDIT" ? pref : null,
      confirmedCondition: formData.get("confirm") === "on",
    });
    refresh();
    return { ok: true, message: "Your return request has been received. We have emailed you the return instructions." };
  }, { userType: "customer", userId: c.id });
}
