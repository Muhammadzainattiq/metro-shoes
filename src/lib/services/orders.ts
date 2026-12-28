import { db, nowIso, tx } from "@/lib/db";
import { BusinessError, type Actor } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { applyMovement } from "@/lib/services/inventory";
import { notifyCustomer, staffAlert } from "@/lib/services/notifications";
import { recordPayment, refundCard } from "@/lib/services/payments";
import { priceOrder, type PaymentMethod, type PricingLineInput, type LoyaltyTier } from "@/lib/pricing";
import { formatMoney, gbpToPkr, type Currency } from "@/lib/money";
import type { StaffRole } from "@/lib/auth/session";
import { getAddress } from "@/lib/services/accounts";

/**
 * Order confirmation (A10) and processing stages (A11).
 * Staff can only move an order to the next VALID stage, every change is
 * logged with the staff member, date and time, and the customer is notified
 * by email and SMS at every change of status.
 */

export type OrderStatus =
  | "AWAITING_CONFIRMATION"
  | "CONFIRMED"
  | "PICKING_PACKING"
  | "DISPATCHED"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "NOT_DELIVERED"
  | "RETURNED_TO_SENDER"
  | "CANCELLED"
  | "RETURN_REQUESTED"
  | "RETURN_RECEIVED"
  | "REFUNDED";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  AWAITING_CONFIRMATION: "Awaiting confirmation",
  CONFIRMED: "Confirmed",
  PICKING_PACKING: "Picking & packing",
  DISPATCHED: "Dispatched",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  NOT_DELIVERED: "Not delivered",
  RETURNED_TO_SENDER: "Returned to sender",
  CANCELLED: "Cancelled",
  RETURN_REQUESTED: "Return requested",
  RETURN_RECEIVED: "Return received",
  REFUNDED: "Refunded",
};

/** What the customer sees at each stage (A11 table). */
export const CUSTOMER_MESSAGE: Record<OrderStatus, string> = {
  AWAITING_CONFIRMATION: "Order received – we will contact you to confirm",
  CONFIRMED: "Order confirmed",
  PICKING_PACKING: "Being prepared",
  DISPATCHED: "Dispatched",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  NOT_DELIVERED: "Delivery attempt failed",
  RETURNED_TO_SENDER: "Returned to sender",
  CANCELLED: "Cancelled",
  RETURN_REQUESTED: "Return requested",
  RETURN_RECEIVED: "Return received",
  REFUNDED: "Refunded",
};

/** Valid transitions and the staff roles allowed to perform them (ADMIN may do all). */
export const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, StaffRole[]>>> = {
  AWAITING_CONFIRMATION: { CONFIRMED: ["ORDER_HANDLER"], CANCELLED: ["ORDER_HANDLER"] },
  CONFIRMED: { PICKING_PACKING: ["WAREHOUSE"], CANCELLED: ["ORDER_HANDLER"] },
  PICKING_PACKING: { DISPATCHED: ["WAREHOUSE"], CANCELLED: ["ORDER_HANDLER"] },
  DISPATCHED: { OUT_FOR_DELIVERY: ["WAREHOUSE"] },
  OUT_FOR_DELIVERY: { DELIVERED: ["WAREHOUSE"], NOT_DELIVERED: ["WAREHOUSE"] },
  NOT_DELIVERED: { OUT_FOR_DELIVERY: ["WAREHOUSE"], RETURNED_TO_SENDER: ["WAREHOUSE"] },
  DELIVERED: { RETURN_REQUESTED: [] },
  RETURN_REQUESTED: { RETURN_RECEIVED: ["WAREHOUSE"], DELIVERED: ["ORDER_HANDLER"] },
  RETURN_RECEIVED: { REFUNDED: ["ORDER_HANDLER"] },
  RETURNED_TO_SENDER: {},
  CANCELLED: {},
  REFUNDED: {},
};

export const PROGRESS: OrderStatus[] = ["AWAITING_CONFIRMATION", "CONFIRMED", "PICKING_PACKING", "DISPATCHED", "OUT_FOR_DELIVERY", "DELIVERED"];

export interface OrderRow {
  id: number;
  order_number: string;
  customer_id: number;
  status: OrderStatus;
  country: "PK" | "UK";
  currency: Currency;
  exchange_rate4: number | null;
  exchange_rate_id: number | null;
  margin_bp: number | null;
  recipient_name: string;
  mobile: string;
  line1: string;
  line2: string | null;
  city: string;
  province: string | null;
  postcode: string | null;
  payment_method: PaymentMethod;
  payment_status: "PENDING" | "PAID" | "REFUNDED" | "PARTIALLY_REFUNDED" | "FAILED" | "VOID";
  full_price_total: number;
  sale_total: number;
  bundle_discount: number;
  loyalty_tier: LoyaltyTier;
  loyalty_bp: number;
  loyalty_discount: number;
  promo_code_id: number | null;
  promo_code: string | null;
  promo_discount: number;
  discount_cap_applied: number;
  goods_total: number;
  delivery_fee: number;
  cod_fee: number;
  order_total: number;
  tax_label: string;
  tax_rate_bp: number;
  tax_included: number;
  goods_total_pkr_equiv: number;
  refunded_total: number;
  confirmation_deadline: string;
  payment_deadline: string | null;
  contact_attempts: number;
  courier: string | null;
  tracking_number: string | null;
  failed_deliveries: number;
  delivered_at: string | null;
  cash_collected: number | null;
  cancel_reason: string | null;
  customer_note: string | null;
  placed_at: string;
  confirmed_at: string | null;
  status_changed_at: string;
}

export interface OrderItemRow {
  id: number;
  order_id: number;
  variant_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  colour: string;
  size_label: string | null;
  category_slug: "shoes" | "handbags" | "accessories";
  image: string | null;
  quantity: number;
  unit_price: number;
  unit_price_pkr: number;
  regular_price_pkr: number;
  is_sale: number;
  line_total: number;
  line_discount: number;
  picked: number;
  returned_qty: number;
  is_returnable: number;
}

export const getOrderById = async (id: number) => await db().prepare("SELECT * FROM orders WHERE id = ?").get(id) as OrderRow | undefined;
export const getOrderByNumber = async (n: string) => await db().prepare("SELECT * FROM orders WHERE order_number = ?").get(n) as OrderRow | undefined;
export const orderItems = async (orderId: number) => await db().prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id").all(orderId) as OrderItemRow[];
export const statusHistory = async (orderId: number) =>
  await db().prepare("SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at, id").all(orderId) as {
    id: number;
    from_status: OrderStatus | null;
    to_status: OrderStatus;
    actor_type: string;
    actor_label: string;
    note: string | null;
    created_at: string;
  }[];
export const contactAttempts = async (orderId: number) =>
  await db()
    .prepare("SELECT ca.*, s.full_name AS staff_name FROM contact_attempts ca JOIN staff s ON s.id = ca.staff_id WHERE order_id = ? ORDER BY contacted_at, ca.id")
    .all(orderId) as { id: number; method: string; outcome: string; notes: string | null; contacted_at: string; staff_name: string }[];
export const orderPayments = async (orderId: number) =>
  await db().prepare("SELECT * FROM payments WHERE order_id = ? ORDER BY created_at, id").all(orderId) as {
    id: number;
    kind: string;
    method: string;
    gateway: string | null;
    card_brand: string | null;
    card_last4: string | null;
    amount: number;
    currency: Currency;
    status: string;
    is_simulated: number;
    reference: string | null;
    recorded_by: string | null;
    created_at: string;
  }[];

/** MS-YYYYMMDD-NNNN, using the trading date in Pakistan. */
export async function nextOrderNumber(now = new Date()): Promise<string> {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const date = `${get("year")}${get("month")}${get("day")}`;
  await db().prepare("INSERT INTO order_number_sequence (order_date, last_value) VALUES (?, 1) ON CONFLICT(order_date) DO UPDATE SET last_value = order_number_sequence.last_value + 1").run(date);
  const { last_value } = await db().prepare("SELECT last_value FROM order_number_sequence WHERE order_date = ?").get(date) as { last_value: number };
  if (last_value > 9999) throw new Error("Daily order number sequence exhausted");
  return `MS-${date}-${String(last_value).padStart(4, "0")}`;
}

async function writeHistory(order: OrderRow, to: OrderStatus, actor: Actor, note?: string | null) {
  const at = nowIso();
  await db()
    .prepare("INSERT INTO order_status_history (order_id, from_status, to_status, actor_type, actor_id, actor_label, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(order.id, order.status, to, actor.type, actor.id, actor.label, note ?? null, at);
  await db().prepare("UPDATE orders SET status = ?, status_changed_at = ? WHERE id = ?").run(to, at, order.id);
}

async function notifyStatus(order: OrderRow, to: OrderStatus, extra = "") {
  const base = CUSTOMER_MESSAGE[to];
  const tracking = to === "DISPATCHED" && order.tracking_number ? ` Courier: ${order.courier}, tracking number ${order.tracking_number}.` : "";
  await notifyCustomer({
    customerId: order.customer_id,
    orderId: order.id,
    subject: `Order ${order.order_number}: ${base}`,
    email: `${base}.${tracking}${extra ? ` ${extra}` : ""}\n\nYou can follow your order at any time in My Account › Orders.`,
    sms: `Order ${order.order_number}: ${base}.${tracking}${extra ? ` ${extra}` : ""}`,
  });
}

/** Validate a transition for the given actor. */
export function assertTransition(order: OrderRow, to: OrderStatus, actor: Actor, role?: StaffRole) {
  const allowed = TRANSITIONS[order.status]?.[to];
  if (!allowed) {
    throw new BusinessError(`An order that is "${STATUS_LABEL[order.status]}" cannot move to "${STATUS_LABEL[to]}".`, "INVALID_TRANSITION");
  }
  if (actor.type === "STAFF" && role && role !== "ADMIN" && !allowed.includes(role)) {
    throw new BusinessError("Your role does not allow this step.", "FORBIDDEN");
  }
}

async function transition(order: OrderRow, to: OrderStatus, actor: Actor, role: StaffRole | undefined, note?: string | null, notifyExtra = "") {
  if (actor.type !== "SYSTEM") assertTransition(order, to, actor, role);
  await writeHistory(order, to, actor, note);
  await notifyStatus({ ...order, ...(await getOrderById(order.id) as OrderRow) }, to, notifyExtra);
}

// ---------------------------------------------------------------------------
// A10 – confirmation
// ---------------------------------------------------------------------------

export type ContactMethod = "PHONE" | "EMAIL" | "SMS";
export type ContactOutcome = "CONFIRMED" | "AMENDED" | "CANCELLED_BY_CUSTOMER" | "NO_RESPONSE";

export interface Amendment {
  quantities: { orderItemId: number; quantity: number }[];
  addressId?: number | null;
}

export async function recordContactAttempt(input: {
  orderId: number;
  staffId: number;
  role: StaffRole;
  actor: Actor;
  method: ContactMethod;
  outcome: ContactOutcome;
  notes?: string;
  amendment?: Amendment;
}) {
  return await tx(async () => {
    const order = await getOrderById(input.orderId);
    if (!order) throw new BusinessError("Order not found.");
    if (order.status !== "AWAITING_CONFIRMATION") throw new BusinessError("Only orders awaiting confirmation can be confirmed.");
    if (input.role !== "ADMIN" && input.role !== "ORDER_HANDLER") throw new BusinessError("Only Order Handlers can record confirmation outcomes.", "FORBIDDEN");
    const s = await getSettings();
    if (order.payment_method !== "CARD" && input.method !== "PHONE")
      throw new BusinessError("Cash-on-delivery and bank-transfer orders must be confirmed by phone.", "PHONE_REQUIRED");
    if (order.contact_attempts >= s.maxContactAttempts)
      throw new BusinessError(`The maximum of ${s.maxContactAttempts} contact attempts has been reached. The order will be cancelled automatically at its deadline, or you may cancel it now.`);

    await db()
      .prepare("INSERT INTO contact_attempts (order_id, staff_id, method, outcome, notes, contacted_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(order.id, input.staffId, input.method, input.outcome, input.notes?.trim() || null, nowIso());
    await db().prepare("UPDATE orders SET contact_attempts = contact_attempts + 1 WHERE id = ?").run(order.id);

    switch (input.outcome) {
      case "NO_RESPONSE":
        return { status: order.status };
      case "CANCELLED_BY_CUSTOMER":
        await cancelInsideTx(order, input.actor, input.role, `Cancelled by the customer during confirmation call${input.notes ? `: ${input.notes}` : ""}`);
        return { status: "CANCELLED" };
      case "AMENDED":
        if (!input.amendment) throw new BusinessError("Record the amendment (quantities or address).");
        await amendInsideTx(order, input.amendment, input.actor);
        await confirmInsideTx((await getOrderById(order.id))!, input.actor, input.role, "Confirmed with amendments");
        return { status: "CONFIRMED" };
      case "CONFIRMED":
        await confirmInsideTx(order, input.actor, input.role, input.notes);
        return { status: "CONFIRMED" };
    }
  });
}

async function confirmInsideTx(order: OrderRow, actor: Actor, role: StaffRole, note?: string | null) {
  assertTransition(order, "CONFIRMED", actor, role);
  for (const it of (await orderItems(order.id)).filter((i) => i.quantity > 0)) {
    await applyMovement({
      variantId: it.variant_id,
      type: "ORDER_CONFIRMED",
      onHandChange: -it.quantity,
      reservedChange: -it.quantity,
      reason: "Order confirmed – stock deducted permanently",
      orderId: order.id,
      orderNumber: order.order_number,
      actor,
    });
  }
  await db().prepare("UPDATE orders SET confirmed_at = ? WHERE id = ?").run(nowIso(), order.id);
  await transition(order, "CONFIRMED", actor, role, note ?? "Confirmed with the customer");
}

/** Reduce quantities / remove items / change address, then re-price everything (A10). */
async function amendInsideTx(order: OrderRow, amendment: Amendment, actor: Actor) {
  const items = await orderItems(order.id);
  let changed = false;
  for (const change of amendment.quantities) {
    const item = items.find((i) => i.id === change.orderItemId);
    if (!item) throw new BusinessError("Unknown order line in amendment.");
    if (!Number.isInteger(change.quantity) || change.quantity < 0) throw new BusinessError("Quantities must be whole numbers.");
    if (change.quantity > item.quantity) throw new BusinessError("During confirmation quantities can only be reduced, not increased.");
    if (change.quantity === item.quantity) continue;
    const released = item.quantity - change.quantity;
    await applyMovement({
      variantId: item.variant_id,
      type: "ORDER_AMENDED",
      onHandChange: 0,
      reservedChange: -released,
      reason: `Order amended during confirmation (−${released})`,
      orderId: order.id,
      orderNumber: order.order_number,
      actor,
    });
    await db().prepare("UPDATE order_items SET quantity = ? WHERE id = ?").run(change.quantity, item.id);
    changed = true;
  }
  if (amendment.addressId) {
    const addr = await getAddress(order.customer_id, amendment.addressId);
    if (!addr) throw new BusinessError("Choose one of the customer's saved addresses.");
    if (addr.country !== order.country) throw new BusinessError("The new delivery address must be in the same country, because the order currency is fixed.");
    await db()
      .prepare("UPDATE orders SET recipient_name=?, mobile=?, line1=?, line2=?, city=?, province=?, postcode=? WHERE id = ?")
      .run(addr.recipient_name, addr.mobile, addr.line1, addr.line2, addr.city, addr.province, addr.postcode, order.id);
    changed = true;
  }
  if (!changed) throw new BusinessError("No amendment was made – record the outcome as Confirmed instead.");
  const remaining = (await orderItems(order.id)).filter((i) => i.quantity > 0);
  if (remaining.length === 0) throw new BusinessError("Every item was removed – record the outcome as Cancelled by customer instead.");
  await repriceOrder(order, actor);
}

async function repriceOrder(order: OrderRow, actor: Actor) {
  const s = await getSettings();
  const items = await orderItems(order.id);
  const live = items.filter((i) => i.quantity > 0);
  const lines: PricingLineInput[] = live.map((i) => ({
    key: i.id,
    categorySlug: i.category_slug,
    pricePkr: i.regular_price_pkr,
    salePricePkr: i.is_sale ? i.unit_price_pkr : null,
    quantity: i.quantity,
  }));
  let promo = null as null | { code: string; type: "PERCENT" | "FIXED"; value: number; minSpendPkr: number | null };
  if (order.promo_code_id) {
    const p = await db().prepare("SELECT code, discount_type, value, min_spend_pkr_minor FROM promo_codes WHERE id = ?").get(order.promo_code_id) as
      | { code: string; discount_type: "PERCENT" | "FIXED"; value: number; min_spend_pkr_minor: number | null }
      | undefined;
    if (p) promo = { code: p.code, type: p.discount_type, value: p.value, minSpendPkr: p.min_spend_pkr_minor };
  }
  const q = priceOrder(lines, {
    currency: order.currency,
    rate4: order.exchange_rate4,
    loyaltyTier: order.loyalty_tier,
    loyaltyBp: order.loyalty_bp,
    promo,
    paymentMethod: order.payment_method,
    settings: { ...s, gbpMarginBp: order.margin_bp ?? s.gbpMarginBp },
  });
  for (const l of q.lines) await db().prepare("UPDATE order_items SET line_total = ?, line_discount = ? WHERE id = ?").run(l.lineTotal, l.lineDiscount, l.key);
  for (const i of items.filter((x) => x.quantity === 0)) await db().prepare("UPDATE order_items SET line_total = 0, line_discount = 0 WHERE id = ?").run(i.id);

  const pkrEquiv = order.currency === "GBP" && order.exchange_rate4 ? gbpToPkr(q.goodsTotal, order.exchange_rate4) : q.goodsTotal;
  await db()
    .prepare(
      `UPDATE orders SET full_price_total=?, sale_total=?, bundle_discount=?, loyalty_discount=?, promo_discount=?, discount_cap_applied=?,
              goods_total=?, delivery_fee=?, cod_fee=?, order_total=?, tax_included=?, goods_total_pkr_equiv=? WHERE id = ?`,
    )
    .run(q.fullPriceTotal, q.saleTotal, q.bundleDiscount, q.loyaltyDiscount, q.promoDiscount, q.discountCapApplied ? 1 : 0, q.goodsTotal, q.deliveryFee, q.codFee, q.orderTotal, q.taxIncluded, pkrEquiv, order.id);

  const difference = order.order_total - q.orderTotal;
  if (difference > 0 && order.payment_method === "CARD" && order.payment_status === "PAID") {
    await refundCard(order.id, difference, order.currency, actor.label);
    await db().prepare("UPDATE orders SET payment_status = 'PARTIALLY_REFUNDED' WHERE id = ?").run(order.id);
  }
  await db()
    .prepare("INSERT INTO order_status_history (order_id, from_status, to_status, actor_type, actor_id, actor_label, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(order.id, order.status, order.status, actor.type, actor.id, actor.label, `Order amended and re-priced: total ${formatMoney(order.order_total, order.currency)} → ${formatMoney(q.orderTotal, order.currency)}${q.promoMessage ? ` (${q.promoMessage})` : ""}`, nowIso());
  await notifyCustomer({
    customerId: order.customer_id,
    orderId: order.id,
    subject: `Order ${order.order_number} has been amended`,
    email: `As agreed with you, your order has been amended. The new order total is ${formatMoney(q.orderTotal, order.currency)} (including ${q.taxLabel} of ${formatMoney(q.taxIncluded, order.currency)}).${difference > 0 && order.payment_method === "CARD" ? ` A refund of ${formatMoney(difference, order.currency)} has been issued to your card.` : ""}`,
    sms: `Order ${order.order_number} amended. New total ${formatMoney(q.orderTotal, order.currency)}.`,
  });
}

// ---------------------------------------------------------------------------
// Cancellation (customer, staff or system)
// ---------------------------------------------------------------------------

async function cancelInsideTx(order: OrderRow, actor: Actor, role: StaffRole | undefined, reason: string) {
  if (actor.type === "STAFF") assertTransition(order, "CANCELLED", actor, role);
  if (actor.type === "CUSTOMER" && !["AWAITING_CONFIRMATION", "CONFIRMED"].includes(order.status))
    throw new BusinessError("This order is already being prepared, so it can no longer be cancelled online. Please contact Metro Shoes customer care.", "TOO_LATE");
  if (!TRANSITIONS[order.status].CANCELLED) throw new BusinessError(`An order that is "${STATUS_LABEL[order.status]}" cannot be cancelled.`);

  const confirmed = order.status !== "AWAITING_CONFIRMATION";
  for (const it of (await orderItems(order.id)).filter((i) => i.quantity > 0)) {
    await applyMovement(
      confirmed
        ? {
            variantId: it.variant_id,
            type: "CANCELLED_AFTER_CONFIRMATION",
            onHandChange: it.quantity,
            reservedChange: 0,
            reason: `Order cancelled after confirmation: ${reason}`,
            orderId: order.id,
            orderNumber: order.order_number,
            actor,
          }
        : {
            variantId: it.variant_id,
            type: "CANCELLED_BEFORE_CONFIRMATION",
            onHandChange: 0,
            reservedChange: -it.quantity,
            reason: `Reservation released: ${reason}`,
            orderId: order.id,
            orderNumber: order.order_number,
            actor,
          },
    );
  }
  let refundNote = "";
  if (order.payment_status === "PAID" || order.payment_status === "PARTIALLY_REFUNDED") {
    const paid = await netPaid(order.id);
    if (paid > 0) {
      if (order.payment_method === "CARD") await refundCard(order.id, paid, order.currency, actor.label);
      else await recordPayment({ orderId: order.id, kind: "REFUND", method: order.payment_method, amount: paid, currency: order.currency, recordedBy: actor.label });
      refundNote = ` A full refund of ${formatMoney(paid, order.currency)} has been issued to your original payment method.`;
    }
    await db().prepare("UPDATE orders SET payment_status = 'REFUNDED' WHERE id = ?").run(order.id);
  } else {
    await db().prepare("UPDATE orders SET payment_status = 'VOID' WHERE id = ?").run(order.id);
  }
  await db().prepare("UPDATE orders SET cancel_reason = ? WHERE id = ?").run(reason, order.id);
  await db().prepare("UPDATE promo_redemptions SET voided_at = ? WHERE order_id = ? AND voided_at IS NULL").run(nowIso(), order.id);
  await transition(order, "CANCELLED", actor, role, reason, refundNote.trim());
}

export async function netPaid(orderId: number): Promise<number> {
  const rows = await db().prepare("SELECT kind, amount FROM payments WHERE order_id = ? AND status = 'SUCCEEDED'").all(orderId) as { kind: string; amount: number }[];
  return rows.reduce((s, r) => (["CHARGE", "COD_COLLECTION", "BANK_TRANSFER_RECEIVED"].includes(r.kind) ? s + r.amount : r.kind === "REFUND" ? s - r.amount : s), 0);
}

export async function cancelOrder(orderId: number, actor: Actor, reason: string, role?: StaffRole) {
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order) throw new BusinessError("Order not found.");
    if (actor.type === "CUSTOMER" && order.customer_id !== actor.id) throw new BusinessError("Order not found.");
    await cancelInsideTx(order, actor, role, reason);
  });
}

// ---------------------------------------------------------------------------
// A11 – processing stages
// ---------------------------------------------------------------------------

export async function markBankTransferReceived(orderId: number, actor: Actor, reference: string) {
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order || order.payment_method !== "BANK_TRANSFER") throw new BusinessError("Not a bank-transfer order.");
    if (order.payment_status === "PAID") throw new BusinessError("Payment has already been recorded.");
    if (order.status === "CANCELLED") throw new BusinessError("This order has been cancelled.");
    await recordPayment({ orderId, kind: "BANK_TRANSFER_RECEIVED", method: "BANK_TRANSFER", amount: order.order_total, currency: order.currency, reference: reference || null, recordedBy: actor.label, simulated: false });
    await db().prepare("UPDATE orders SET payment_status = 'PAID' WHERE id = ?").run(orderId);
    await notifyCustomer({
      customerId: order.customer_id,
      orderId,
      subject: `Payment received for ${order.order_number}`,
      email: `Thank you – we have received your bank transfer of ${formatMoney(order.order_total, order.currency)}.`,
      sms: `Payment received for order ${order.order_number}. Thank you.`,
    });
  });
}

export async function startPicking(orderId: number, actor: Actor, role: StaffRole) {
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order) throw new BusinessError("Order not found.");
    if (order.payment_method === "BANK_TRANSFER" && order.payment_status !== "PAID")
      throw new BusinessError("Bank-transfer orders cannot be picked until payment has been received.");
    await transition(order, "PICKING_PACKING", actor, role, "Pick list started; invoice and packing slip to be printed");
  });
}

export async function setItemPicked(orderId: number, orderItemId: number, picked: boolean, role: StaffRole) {
  if (role !== "ADMIN" && role !== "WAREHOUSE") throw new BusinessError("Only warehouse staff can tick items on the pick list.", "FORBIDDEN");
  const order = await getOrderById(orderId);
  if (!order || order.status !== "PICKING_PACKING") throw new BusinessError("Items can only be ticked while the order is being picked and packed.");
  await db().prepare("UPDATE order_items SET picked = ? WHERE id = ? AND order_id = ?").run(picked ? 1 : 0, orderItemId, orderId);
}

export async function dispatchOrder(orderId: number, courier: string, trackingNumber: string, actor: Actor, role: StaffRole) {
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order) throw new BusinessError("Order not found.");
    if (courier.trim().length < 2 || trackingNumber.trim().length < 4) throw new BusinessError("Record the courier name and tracking number.");
    const unpicked = (await orderItems(orderId)).filter((i) => i.quantity > 0 && !i.picked);
    if (order.status === "PICKING_PACKING" && unpicked.length) throw new BusinessError(`Tick every item on the pick list first (${unpicked.length} not yet picked).`);
    assertTransition(order, "DISPATCHED", actor, role);
    await db().prepare("UPDATE orders SET courier = ?, tracking_number = ? WHERE id = ?").run(courier.trim(), trackingNumber.trim(), orderId);
    await transition((await getOrderById(orderId))!, "DISPATCHED", actor, role, `${courier.trim()} – ${trackingNumber.trim()}`);
  });
}

export async function markOutForDelivery(orderId: number, actor: Actor, role: StaffRole) {
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order) throw new BusinessError("Order not found.");
    if (order.status === "NOT_DELIVERED" && order.failed_deliveries > (await getSettings()).maxFurtherDeliveryAttempts)
      throw new BusinessError("All further delivery attempts have been used. Mark the parcel as Returned to sender.");
    await transition(order, "OUT_FOR_DELIVERY", actor, role, order.status === "NOT_DELIVERED" ? `Re-attempt ${order.failed_deliveries + 1}` : null);
  });
}

export async function markDelivered(orderId: number, actor: Actor, role: StaffRole, cashCollected?: number | null) {
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order) throw new BusinessError("Order not found.");
    assertTransition(order, "DELIVERED", actor, role);
    if (order.payment_method === "COD") {
      if (cashCollected == null || !Number.isInteger(cashCollected)) throw new BusinessError("Record the cash collected on delivery.");
      if (cashCollected !== order.order_total) throw new BusinessError(`Cash collected must equal the order total of ${formatMoney(order.order_total, order.currency)}.`);
      await recordPayment({ orderId, kind: "COD_COLLECTION", method: "COD", amount: cashCollected, currency: order.currency, recordedBy: actor.label, simulated: false });
      await db().prepare("UPDATE orders SET cash_collected = ?, payment_status = 'PAID' WHERE id = ?").run(cashCollected, orderId);
    }
    await db().prepare("UPDATE orders SET delivered_at = ? WHERE id = ?").run(nowIso(), orderId);
    await transition((await getOrderById(orderId))!, "DELIVERED", actor, role, cashCollected != null ? `Cash collected ${formatMoney(cashCollected, order.currency)}` : null, `Your ${(await getSettings()).returnWindowDays}-day return window starts today.`);
  });
}

export async function markNotDelivered(orderId: number, reason: string, actor: Actor, role: StaffRole) {
  if (reason.trim().length < 3) throw new BusinessError("Record the reason the delivery failed.");
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order) throw new BusinessError("Order not found.");
    assertTransition(order, "NOT_DELIVERED", actor, role);
    await db().prepare("UPDATE orders SET failed_deliveries = failed_deliveries + 1 WHERE id = ?").run(orderId);
    const left = (await getSettings()).maxFurtherDeliveryAttempts - order.failed_deliveries;
    await transition((await getOrderById(orderId))!, "NOT_DELIVERED", actor, role, reason.trim(), left > 0 ? `Reason: ${reason.trim()}. We will try again.` : `Reason: ${reason.trim()}.`);
  });
}

export async function returnToSender(orderId: number, actor: Actor, role: StaffRole) {
  return await tx(async () => {
    const order = await getOrderById(orderId);
    if (!order) throw new BusinessError("Order not found.");
    assertTransition(order, "RETURNED_TO_SENDER", actor, role);
    for (const it of (await orderItems(orderId)).filter((i) => i.quantity > 0)) {
      await applyMovement({
        variantId: it.variant_id,
        type: "RETURNED_TO_SENDER",
        onHandChange: it.quantity,
        reservedChange: 0,
        reason: "Parcel returned to sender after failed deliveries – stock restored",
        orderId,
        orderNumber: order.order_number,
        actor,
      });
    }
    let note = "";
    const paid = await netPaid(orderId);
    if (paid > 0) {
      if (order.payment_method === "CARD") await refundCard(orderId, paid, order.currency, actor.label);
      else await recordPayment({ orderId, kind: "REFUND", method: order.payment_method, amount: paid, currency: order.currency, recordedBy: actor.label });
      await db().prepare("UPDATE orders SET payment_status = 'REFUNDED' WHERE id = ?").run(orderId);
      note = `A refund of ${formatMoney(paid, order.currency)} has been issued.`;
    } else await db().prepare("UPDATE orders SET payment_status = 'VOID' WHERE id = ?").run(orderId);
    await transition(order, "RETURNED_TO_SENDER", actor, role, "Stock restored", note);
  });
}

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

export async function listOrders(filters: { status?: string; q?: string; customerId?: number; limit?: number } = {}) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    where.push("o.status = ?");
    params.push(filters.status);
  }
  if (filters.customerId) {
    where.push("o.customer_id = ?");
    params.push(filters.customerId);
  }
  if (filters.q) {
    where.push("(o.order_number ILIKE ? OR c.full_name ILIKE ? OR c.email ILIKE ?)");
    params.push(`%${filters.q}%`, `%${filters.q}%`, `%${filters.q}%`);
  }
  return await db()
    .prepare(
      `SELECT o.*, c.full_name AS customer_name, c.email AS customer_email,
              (SELECT COALESCE(SUM(quantity),0) FROM order_items WHERE order_id = o.id) AS units
         FROM orders o JOIN customers c ON c.id = o.customer_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY o.placed_at DESC LIMIT ?`,
    )
    .all(...params, filters.limit ?? 200) as (OrderRow & { customer_name: string; customer_email: string; units: number })[];
}

export function nextStepsFor(order: OrderRow): OrderStatus[] {
  return Object.keys(TRANSITIONS[order.status] ?? {}) as OrderStatus[];
}

export async function staffAlertNewOrder(order: { id: number; order_number: string; order_total: number; currency: Currency; payment_method: string }) {
  await staffAlert("NEW_ORDER", `New order ${order.order_number} – ${formatMoney(order.order_total, order.currency)} (${order.payment_method.replace("_", " ").toLowerCase()}) awaiting confirmation.`, {
    orderId: order.id,
  });
}
