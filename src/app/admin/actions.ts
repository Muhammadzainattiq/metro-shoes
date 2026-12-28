"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { BusinessError } from "@/lib/errors";
import { logError } from "@/lib/services/diagnostics";
import { createSession, destroySession, requireStaff, staffActor, type StaffRole, type StaffSession } from "@/lib/auth/session";
import { createStaff, loginStaff, setStaffStatus, unlockAccount } from "@/lib/services/accounts";
import * as orders from "@/lib/services/orders";
import { receiveReturn, completeRefund, rejectReturn, returnItems, type ItemCondition } from "@/lib/services/returns";
import { adjustStock, recordPosSale, recordSupplierDelivery } from "@/lib/services/inventory";
import { fetchLiveRate, setManualRate } from "@/lib/services/exchange";
import { runScheduledJobs } from "@/lib/services/jobs";
import { DEFAULT_SETTINGS, updateSetting, type BusinessSettings } from "@/lib/settings";
import * as admin from "@/lib/services/admin";
import { parseMoneyInput } from "@/lib/money";
import { formInt, formString, passwordSchema, emailSchema } from "@/lib/validation";

type Ctx = { staff: StaffSession; actor: ReturnType<typeof staffActor>; role: StaffRole; fd: FormData };

/**
 * Run a back-office action with role checks, then return to `back` with a flash
 * message (?ok= / ?err=). Unexpected errors are logged with a reference.
 */
async function run(fd: FormData, roles: StaffRole[] | undefined, fn: (c: Ctx) => string | void | Promise<string | void>) {
  const staff = await requireStaff(roles);
  const back = () => formString(fd, "back") || "/admin"; // read late: an action may redirect elsewhere
  let target: string;
  try {
    const msg = (await fn({ staff, actor: staffActor(staff), role: staff.role, fd })) || "Saved.";
    target = withFlash(back(), "ok", msg);
  } catch (e) {
    if (e instanceof BusinessError) target = withFlash(back(), "err", e.message);
    else {
      const ref = await logError(e, "admin.action", { userType: "staff", userId: staff.id });
      target = withFlash(back(), "err", `Unexpected error – logged as ${ref}.`);
    }
  }
  revalidatePath("/", "layout");
  redirect(target);
}

function withFlash(path: string, key: "ok" | "err", msg: string) {
  const safe = path.startsWith("/admin") ? path : "/admin";
  const url = new URL(safe, "http://x");
  url.searchParams.delete("ok");
  url.searchParams.delete("err");
  url.searchParams.set(key, msg.slice(0, 300));
  return url.pathname + url.search;
}

const orderFrom = async (fd: FormData) => {
  const o = await orders.getOrderById(formInt(fd, "orderId"));
  if (!o) throw new BusinessError("Order not found.");
  return o;
};

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
export async function staffLoginAction(_prev: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  try {
    const id = await loginStaff(formString(fd, "email"), formString(fd, "password"));
    await createSession("staff", id);
  } catch (e) {
    if (e instanceof BusinessError) return { error: e.message };
    return { error: `Unexpected error – logged as ${await logError(e, "admin.login")}.` };
  }
  redirect("/admin");
}

export async function staffLogoutAction() {
  await destroySession("staff");
  redirect("/admin/login");
}

// ---------------------------------------------------------------------------
// Orders (A10, A11)
// ---------------------------------------------------------------------------
export async function contactAttemptAction(fd: FormData) {
  await run(fd, ["ORDER_HANDLER"], async ({ staff, actor, role }) => {
    const o = await orderFrom(fd);
    const outcome = formString(fd, "outcome") as orders.ContactOutcome;
    let amendment: orders.Amendment | undefined;
    if (outcome === "AMENDED") {
      amendment = {
        quantities: (await orders.orderItems(o.id)).map((i) => ({ orderItemId: i.id, quantity: formInt(fd, `qty-${i.id}`) })).filter((q) => Number.isFinite(q.quantity)),
        addressId: Number.isFinite(formInt(fd, "addressId")) ? formInt(fd, "addressId") : null,
      };
    }
    await orders.recordContactAttempt({ orderId: o.id, staffId: staff.id, role, actor, method: formString(fd, "method") as orders.ContactMethod, outcome, notes: formString(fd, "notes"), amendment });
    return { CONFIRMED: "Order confirmed and stock deducted.", AMENDED: "Order amended, re-priced and confirmed.", CANCELLED_BY_CUSTOMER: "Order cancelled at the customer's request.", NO_RESPONSE: "Contact attempt recorded." }[outcome];
  });
}

export async function cancelOrderStaffAction(fd: FormData) {
  await run(fd, ["ORDER_HANDLER"], async ({ actor, role }) => {
    const reason = formString(fd, "reason").trim();
    if (reason.length < 3) throw new BusinessError("Enter a reason for the cancellation.");
    await orders.cancelOrder((await orderFrom(fd)).id, actor, reason, role);
    return "Order cancelled; stock and payment handled.";
  });
}

export async function bankPaidAction(fd: FormData) {
  await run(fd, ["ORDER_HANDLER"], async ({ actor }) => {
    const ref = formString(fd, "reference").trim();
    if (!ref) throw new BusinessError("Enter the bank transfer reference.");
    await orders.markBankTransferReceived((await orderFrom(fd)).id, actor, ref);
    return "Bank transfer recorded as received.";
  });
}

export async function startPickingAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor, role }) => { await orders.startPicking((await orderFrom(fd)).id, actor, role); return "Picking & packing started."; });
}
export async function pickItemAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ role }) => { await orders.setItemPicked((await orderFrom(fd)).id, formInt(fd, "itemId"), formString(fd, "picked") === "1", role); return "Picking list updated."; });
}
export async function dispatchAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor, role }) => { await orders.dispatchOrder((await orderFrom(fd)).id, formString(fd, "courier"), formString(fd, "tracking"), actor, role); return "Order dispatched; customer notified."; });
}
export async function outForDeliveryAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor, role }) => { await orders.markOutForDelivery((await orderFrom(fd)).id, actor, role); return "Marked out for delivery."; });
}
export async function deliveredAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor, role }) => {
    const o = await orderFrom(fd);
    const cash = o.payment_method === "COD" ? parseMoneyInput(formString(fd, "cash")) : null;
    if (o.payment_method === "COD" && cash == null) throw new BusinessError("Enter the cash amount collected.");
    await orders.markDelivered(o.id, actor, role, cash);
    return "Marked as delivered.";
  });
}
export async function notDeliveredAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor, role }) => { await orders.markNotDelivered((await orderFrom(fd)).id, formString(fd, "reason") || "Customer not available", actor, role); return "Failed delivery recorded."; });
}
export async function returnToSenderAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor, role }) => { await orders.returnToSender((await orderFrom(fd)).id, actor, role); return "Returned to sender; stock restored."; });
}

// ---------------------------------------------------------------------------
// Returns (A13)
// ---------------------------------------------------------------------------
export async function receiveReturnAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor, role }) => {
    const id = formInt(fd, "returnId");
    const conds: Record<number, ItemCondition> = {};
    for (const it of await returnItems(id)) {
      const c = formString(fd, `cond-${it.id}`) as ItemCondition;
      if (!c) throw new BusinessError(`Record the condition of ${it.product_name}.`);
      conds[it.id] = c;
    }
    await receiveReturn(id, conds, actor, role, formString(fd, "notes"));
    return "Return received; resellable items restocked.";
  });
}
export async function refundReturnAction(fd: FormData) {
  await run(fd, ["ORDER_HANDLER"], async ({ actor, role }) => { await completeRefund(formInt(fd, "returnId"), actor, role); return "Refund completed; customer notified."; });
}
export async function rejectReturnAction(fd: FormData) {
  await run(fd, ["ORDER_HANDLER", "WAREHOUSE"], async ({ actor, role }) => {
    const reason = formString(fd, "reason").trim();
    if (reason.length < 5) throw new BusinessError("Explain why the return is not accepted.");
    await rejectReturn(formInt(fd, "returnId"), reason, actor, role);
    return "Return rejected; customer notified.";
  });
}

// ---------------------------------------------------------------------------
// Inventory (A12)
// ---------------------------------------------------------------------------
async function parseLines(text: string) {
  const items: { variantId: number; quantity: number }[] = [];
  for (const raw of text.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const [sku, qty] = raw.split(/[\s,]+/);
    const v = await admin.findVariantBySku(sku ?? "");
    if (!v) throw new BusinessError(`Unknown SKU: ${sku}`);
    const q = Number.parseInt(qty ?? "", 10);
    if (!Number.isInteger(q) || q <= 0) throw new BusinessError(`Enter a positive quantity for ${sku}.`);
    items.push({ variantId: v.id, quantity: q });
  }
  return items;
}

export async function adjustStockAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor }) => {
    const v = await admin.findVariantBySku(formString(fd, "sku"));
    if (!v) throw new BusinessError("Unknown SKU.");
    await adjustStock({ variantId: v.id, change: formInt(fd, "change"), reason: formString(fd, "reason"), actor });
    return "Stock adjusted and logged.";
  });
}
export async function supplierDeliveryAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor }) => {
    await recordSupplierDelivery({ supplierId: formInt(fd, "supplierId"), reference: formString(fd, "reference"), notes: formString(fd, "notes"), items: await parseLines(formString(fd, "lines")), actor });
    return "Supplier delivery booked in.";
  });
}
export async function posSaleAction(fd: FormData) {
  await run(fd, ["WAREHOUSE"], async ({ actor }) => {
    await recordPosSale(await parseLines(formString(fd, "lines")), formString(fd, "store") || "Faisalabad Flagship", actor);
    return "In-store sale recorded; stock reduced.";
  });
}

// ---------------------------------------------------------------------------
// Catalogue (A1)
// ---------------------------------------------------------------------------
export async function saveProductAction(fd: FormData) {
  const editing = Number.isFinite(formInt(fd, "productId"));
  await run(fd, ["ADMIN"], async ({ actor }) => {
    const price = parseMoneyInput(formString(fd, "price"));
    const sale = formString(fd, "salePrice").trim() ? parseMoneyInput(formString(fd, "salePrice")) : null;
    if (price == null) throw new BusinessError("Enter a valid regular price.");
    const id = await admin.saveProduct(
      {
        code: formString(fd, "code").trim().toUpperCase(), name: formString(fd, "name"), subcategoryId: formInt(fd, "subcategoryId"), description: formString(fd, "description"),
        details: formString(fd, "details"), colourFamily: formString(fd, "colourFamily"), pricePkr: price, salePricePkr: sale,
        status: formString(fd, "status") as "ACTIVE", sizeType: formString(fd, "sizeType") as "SHOE", isNew: fd.get("isNew") === "on", isFeatured: fd.get("isFeatured") === "on",
        collection: formString(fd, "collection"), isPierced: fd.get("isPierced") === "on",
      },
      actor,
      editing ? formInt(fd, "productId") : undefined,
    );
    if (!editing) fd.set("back", `/admin/products/${id}`);
    return editing ? "Product saved." : "Product created – now add its variants.";
  });
}
export async function addVariantAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => {
    await admin.addVariant({ productId: formInt(fd, "productId"), sku: formString(fd, "sku"), colour: formString(fd, "colour"), colourHex: formString(fd, "colourHex"), sizeLabel: formString(fd, "sizeLabel"), material: formString(fd, "material"), openingStock: formInt(fd, "openingStock") || 0, actor });
    return "Variant added.";
  });
}
export async function variantStatusAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => { await admin.setVariantStatus(formInt(fd, "variantId"), formString(fd, "status") === "ACTIVE" ? "ACTIVE" : "DISCONTINUED", actor); return "Variant updated."; });
}
export async function addImageAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => { await admin.addImage(formInt(fd, "productId"), formString(fd, "url"), formString(fd, "alt"), actor); return "Image added."; });
}
export async function removeImageAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => { await admin.removeImage(formInt(fd, "imageId"), actor); return "Image removed."; });
}
export async function saveCategoryAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => {
    const id = formInt(fd, "categoryId");
    const parent = formInt(fd, "parentId");
    await admin.saveCategory({ id: Number.isFinite(id) ? id : undefined, parentId: Number.isFinite(parent) ? parent : null, name: formString(fd, "name"), description: formString(fd, "description"), isActive: fd.get("isActive") === "on", sortOrder: formInt(fd, "sortOrder") || 0 }, actor);
    return "Category saved.";
  });
}

// ---------------------------------------------------------------------------
// Promotions, rates, customers, staff, settings, jobs
// ---------------------------------------------------------------------------
export async function createPromoAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => {
    const type = formString(fd, "type") === "FIXED" ? "FIXED" : "PERCENT";
    const raw = formString(fd, "value");
    const value = type === "PERCENT" ? Math.round(Number.parseFloat(raw) * 100) : parseMoneyInput(raw) ?? NaN;
    const int = (k: string) => (formString(fd, k).trim() ? formInt(fd, k) : null);
    await admin.createPromo({
      code: formString(fd, "code"), description: formString(fd, "description"), type, value,
      startsAt: formString(fd, "startsAt") ? new Date(formString(fd, "startsAt")).toISOString() : "", endsAt: formString(fd, "endsAt") ? new Date(formString(fd, "endsAt")).toISOString() : "",
      minSpend: formString(fd, "minSpend").trim() ? parseMoneyInput(formString(fd, "minSpend")) : null, totalLimit: int("totalLimit"), perCustomer: int("perCustomer"),
    }, actor);
    return "Promotional code created.";
  });
}
export async function promoActiveAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => { await admin.setPromoActive(formInt(fd, "promoId"), formString(fd, "active") === "1", actor); return "Promotion updated."; });
}
export async function fetchRateAction(fd: FormData) {
  await run(fd, ["ADMIN"], async () => {
    const r = await fetchLiveRate();
    if (!r) throw new BusinessError("The live rate source could not be reached. The last stored rate remains in use while it is under the age limit.");
    return `Live rate fetched: £1 = Rs ${(r.rate4 / 10000).toFixed(4)}.`;
  });
}
export async function manualRateAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => {
    const rate = Number.parseFloat(formString(fd, "rate"));
    await setManualRate(rate, actor.label);
    await admin.audit(actor.label, "SET_RATE", "exchange_rate", null, { rate });
    return `Manual rate saved: £1 = Rs ${rate.toFixed(4)}.`;
  });
}
export async function unlockCustomerAction(fd: FormData) {
  await run(fd, ["ORDER_HANDLER"], async ({ actor }) => { await unlockAccount("customers", formInt(fd, "customerId")); await admin.audit(actor.label, "UNLOCK", "customer", formInt(fd, "customerId")); return "Customer account unlocked."; });
}
export async function createStaffAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => {
    const pw = passwordSchema.safeParse(formString(fd, "password"));
    if (!pw.success) throw new BusinessError(pw.error.issues[0].message);
    const email = emailSchema.safeParse(formString(fd, "email"));
    if (!email.success) throw new BusinessError("Enter a valid email address.");
    if (formString(fd, "fullName").trim().length < 2) throw new BusinessError("Enter the staff member's name.");
    await createStaff({ fullName: formString(fd, "fullName"), email: email.data, role: formString(fd, "role") as StaffRole, password: pw.data });
    await admin.audit(actor.label, "CREATE", "staff", email.data, { role: formString(fd, "role") });
    return "Staff account created.";
  });
}
export async function staffStatusAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ staff, actor }) => {
    const id = formInt(fd, "staffId");
    const active = formString(fd, "active") !== "0";
    if (id === staff.id && !active) throw new BusinessError("You cannot deactivate your own account.");
    const role = formString(fd, "role") as StaffRole | "";
    await setStaffStatus(id, active, role || undefined);
    if (formString(fd, "unlock") === "1") await unlockAccount("staff", id);
    await admin.audit(actor.label, "UPDATE", "staff", id, { active, role: role || undefined });
    return "Staff account updated.";
  });
}
export async function saveSettingAction(fd: FormData) {
  await run(fd, ["ADMIN"], async ({ actor }) => {
    const key = formString(fd, "key") as keyof BusinessSettings;
    if (!(key in DEFAULT_SETTINGS)) throw new BusinessError("Unknown setting.");
    const def = DEFAULT_SETTINGS[key];
    const raw = formString(fd, "value");
    let value: unknown;
    if (typeof def === "boolean") value = fd.get("value") === "on";
    else if (typeof def === "number") {
      value = Number(raw.replace(/,/g, ""));
      if (!Number.isFinite(value) || (value as number) < 0) throw new BusinessError("Enter a number of zero or more.");
    } else if (typeof def === "string") value = raw;
    else {
      try {
        value = JSON.parse(raw);
      } catch {
        throw new BusinessError("Enter valid JSON.");
      }
      if (!Array.isArray(value) || !(value as { belowMinor?: unknown; feeMinor?: unknown }[]).every((b) => Number.isInteger(b.belowMinor) && Number.isInteger(b.feeMinor)))
        throw new BusinessError("Delivery bands must be a list of {\"belowMinor\": …, \"feeMinor\": …} whole numbers.");
    }
    await updateSetting(key, value as never, actor.label);
    await admin.audit(actor.label, "UPDATE_SETTING", "setting", key, { value });
    return `Setting "${key}" saved.`;
  });
}
export async function runJobsAction(fd: FormData) {
  await run(fd, undefined, async () => {
    const r = await runScheduledJobs();
    return `Jobs run: ${r.autoCancelled.length} unconfirmed and ${r.unpaidCancelled.length} unpaid orders cancelled; rate ${r.rate}.`;
  });
}
export async function markAlertsReadAction(fd: FormData) {
  await run(fd, undefined, async () => { await admin.markAlertsRead(); return "Alerts marked as read."; });
}
