import { addDays, db, nowIso, tx } from "@/lib/db";
import { BusinessError, type Actor } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { applyMovement } from "@/lib/services/inventory";
import { notifyCustomer, staffAlert } from "@/lib/services/notifications";
import { recordPayment, refundCard } from "@/lib/services/payments";
import { assertTransition, getOrderById, orderItems, STATUS_LABEL, type OrderStatus } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";
import type { StaffRole } from "@/lib/auth/session";

/**
 * Cancellations and returns – Annexe A13.
 *  • returns within 14 days of delivery, unworn, in original packaging, with a reason;
 *  • full-price items → refund to the original payment method;
 *    sale items → exchange or store credit only;
 *  • delivery refunded only when the item is faulty or incorrect;
 *  • earrings / pierced jewellery cannot be returned (hygiene);
 *  • staff record the condition on arrival – only resellable items are restocked.
 */

export type ReturnReason = "CHANGED_MIND" | "WRONG_SIZE" | "NOT_AS_DESCRIBED" | "FAULTY" | "INCORRECT_ITEM";
export type ItemCondition = "RESELLABLE" | "DAMAGED" | "WORN" | "FAULTY";

export const REASON_LABEL: Record<ReturnReason, string> = {
  CHANGED_MIND: "Changed my mind",
  WRONG_SIZE: "Wrong size or fit",
  NOT_AS_DESCRIBED: "Not as described",
  FAULTY: "Faulty or damaged on arrival",
  INCORRECT_ITEM: "Incorrect item sent",
};

export const CONDITION_LABEL: Record<ItemCondition, string> = {
  RESELLABLE: "Resellable – restock",
  FAULTY: "Faulty (manufacturing) – do not restock",
  DAMAGED: "Damaged by customer – no refund",
  WORN: "Worn / no original packaging – no refund",
};

export interface ReturnRow {
  id: number;
  order_id: number;
  customer_id: number;
  status: "REQUESTED" | "REJECTED" | "RECEIVED" | "REFUNDED";
  reason_code: ReturnReason;
  reason_text: string;
  sale_item_preference: "EXCHANGE" | "STORE_CREDIT" | null;
  requested_at: string;
  received_at: string | null;
  received_by: string | null;
  refund_original: number;
  refund_store_credit: number;
  refund_delivery: number;
  refunded_at: string | null;
  staff_notes: string | null;
}

export const returnsForOrder = async (orderId: number) => await db().prepare("SELECT * FROM returns WHERE order_id = ? ORDER BY id").all(orderId) as ReturnRow[];
export const returnItems = async (returnId: number) =>
  await db()
    .prepare("SELECT ri.*, oi.product_name, oi.sku, oi.colour, oi.size_label, oi.is_sale, oi.unit_price, oi.quantity AS ordered_qty, oi.line_discount, oi.variant_id, oi.image FROM return_items ri JOIN order_items oi ON oi.id = ri.order_item_id WHERE ri.return_id = ?")
    .all(returnId) as {
    id: number;
    order_item_id: number;
    quantity: number;
    condition: ItemCondition | null;
    restocked: number;
    product_name: string;
    sku: string;
    colour: string;
    size_label: string | null;
    is_sale: number;
    unit_price: number;
    ordered_qty: number;
    line_discount: number;
    variant_id: number;
    image: string | null;
  }[];

export async function returnWindowEnds(deliveredAt: string) {
  return addDays(new Date(deliveredAt), (await getSettings()).returnWindowDays);
}

export async function returnEligibility(orderId: number, customerId: number): Promise<{ ok: true } | { ok: false; reason: string }> {
  const order = await getOrderById(orderId);
  if (!order || order.customer_id !== customerId) return { ok: false, reason: "Order not found." };
  if (order.status !== "DELIVERED") return { ok: false, reason: `Returns can be requested for delivered orders only (this order is ${STATUS_LABEL[order.status].toLowerCase()}).` };
  if (!order.delivered_at || await returnWindowEnds(order.delivered_at) < new Date())
    return { ok: false, reason: `The ${(await getSettings()).returnWindowDays}-day return window for this order has closed.` };
  const returnable = (await orderItems(orderId)).filter((i) => i.is_returnable && i.quantity - i.returned_qty > 0);
  if (returnable.length === 0) return { ok: false, reason: "No items in this order can be returned." };
  return { ok: true };
}

export async function requestReturn(input: {
  orderId: number;
  customerId: number;
  actor: Actor;
  items: { orderItemId: number; quantity: number }[];
  reasonCode: ReturnReason;
  reasonText: string;
  salePreference?: "EXCHANGE" | "STORE_CREDIT" | null;
  confirmedCondition: boolean;
}) {
  const elig = await returnEligibility(input.orderId, input.customerId);
  if (!elig.ok) throw new BusinessError(elig.reason);
  if (!REASON_LABEL[input.reasonCode]) throw new BusinessError("Choose a reason for the return.");
  if (input.reasonText.trim().length < 5) throw new BusinessError("Please tell us a little more about the reason for your return.");
  if (!input.confirmedCondition) throw new BusinessError("Please confirm the items are unworn and in their original packaging.");
  const chosen = input.items.filter((i) => i.quantity > 0);
  if (chosen.length === 0) throw new BusinessError("Choose at least one item to return.");
  const items = await orderItems(input.orderId);
  let hasSale = false;
  for (const c of chosen) {
    const it = items.find((i) => i.id === c.orderItemId);
    if (!it) throw new BusinessError("Unknown item.");
    if (!it.is_returnable) throw new BusinessError(`${it.product_name} cannot be returned: earrings and other pierced jewellery are non-returnable for hygiene reasons.`, "HYGIENE");
    if (!Number.isInteger(c.quantity) || c.quantity > it.quantity - it.returned_qty) throw new BusinessError(`You can return at most ${it.quantity - it.returned_qty} of ${it.product_name}.`);
    if (it.is_sale) hasSale = true;
  }
  if (hasSale && !input.salePreference) throw new BusinessError("Sale items can be exchanged or refunded as store credit only – please choose one.");

  return await tx(async () => {
    const order = (await getOrderById(input.orderId))!;
    assertTransition(order, "RETURN_REQUESTED", input.actor);
    const id = Number(
      (await db()
        .prepare("INSERT INTO returns (order_id, customer_id, status, reason_code, reason_text, sale_item_preference, requested_at) VALUES (?, ?, 'REQUESTED', ?, ?, ?, ?)")
        .run(input.orderId, input.customerId, input.reasonCode, input.reasonText.trim(), hasSale ? input.salePreference : null, nowIso())).lastInsertRowid,
    );
    for (const c of chosen) await db().prepare("INSERT INTO return_items (return_id, order_item_id, quantity) VALUES (?, ?, ?)").run(id, c.orderItemId, c.quantity);
    await setStatus(order, "RETURN_REQUESTED", input.actor, `Return requested: ${REASON_LABEL[input.reasonCode]} – ${input.reasonText.trim()}`);
    await staffAlert("RETURN", `Return requested for ${order.order_number}: ${REASON_LABEL[input.reasonCode]}.`, { orderId: order.id });
    await notifyCustomer({
      customerId: input.customerId,
      orderId: order.id,
      subject: `Return requested for ${order.order_number}`,
      email: `We have received your return request. Please send the unworn items in their original packaging to Metro Shoes Returns, quoting ${order.order_number}. We will email you as soon as they arrive.`,
      sms: `Return request received for ${order.order_number}.`,
    });
    return id;
  });
}

async function setStatus(order: { id: number; status: OrderStatus; customer_id: number; order_number: string }, to: OrderStatus, actor: Actor, note: string) {
  await db()
    .prepare("INSERT INTO order_status_history (order_id, from_status, to_status, actor_type, actor_id, actor_label, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(order.id, order.status, to, actor.type, actor.id, actor.label, note, nowIso());
  await db().prepare("UPDATE orders SET status = ?, status_changed_at = ? WHERE id = ?").run(to, nowIso(), order.id);
}

/** Warehouse: record the condition of each returned item; restock resellable items only. */
export async function receiveReturn(returnId: number, conditions: Record<number, ItemCondition>, actor: Actor, role: StaffRole, notes?: string) {
  return await tx(async () => {
    const ret = await db().prepare("SELECT * FROM returns WHERE id = ?").get(returnId) as ReturnRow | undefined;
    if (!ret || ret.status !== "REQUESTED") throw new BusinessError("This return is not awaiting receipt.");
    const order = (await getOrderById(ret.order_id))!;
    assertTransition(order, "RETURN_RECEIVED", actor, role);
    for (const item of await returnItems(returnId)) {
      const condition = conditions[item.id];
      if (!condition || !CONDITION_LABEL[condition]) throw new BusinessError(`Record the condition of ${item.product_name}.`);
      const restock = condition === "RESELLABLE";
      await db().prepare("UPDATE return_items SET condition = ?, restocked = ? WHERE id = ?").run(condition, restock ? 1 : 0, item.id);
      if (restock)
        await applyMovement({
          variantId: item.variant_id,
          type: "RETURN_RESTOCKED",
          onHandChange: item.quantity,
          reservedChange: 0,
          reason: `Customer return received in resellable condition`,
          orderId: order.id,
          orderNumber: order.order_number,
          actor,
        });
    }
    await db().prepare("UPDATE returns SET status = 'RECEIVED', received_at = ?, received_by = ?, staff_notes = ? WHERE id = ?").run(nowIso(), actor.label, notes?.trim() || null, returnId);
    await setStatus(order, "RETURN_RECEIVED", actor, "Return received; conditions recorded");
    await notifyCustomer({
      customerId: order.customer_id,
      orderId: order.id,
      subject: `We have received your return for ${order.order_number}`,
      email: "Your returned items have arrived and have been inspected. Your refund will be processed shortly.",
      sms: `Return received for ${order.order_number}.`,
    });
  });
}

export interface RefundPlan {
  original: number;
  storeCredit: number;
  exchange: number;
  delivery: number;
  lines: { name: string; qty: number; amount: number; route: "ORIGINAL" | "STORE_CREDIT" | "EXCHANGE" | "NONE"; why: string }[];
}

/** Work out the refund for a received return. Amounts are what the customer actually paid (after discounts). */
export async function planRefund(returnId: number): Promise<RefundPlan> {
  const ret = await db().prepare("SELECT * FROM returns WHERE id = ?").get(returnId) as ReturnRow;
  const order = (await getOrderById(ret.order_id))!;
  const plan: RefundPlan = { original: 0, storeCredit: 0, exchange: 0, delivery: 0, lines: [] };
  for (const it of await returnItems(returnId)) {
    const paidPerUnit = it.unit_price - Math.floor(it.line_discount / Math.max(1, it.ordered_qty));
    const amount = paidPerUnit * it.quantity;
    if (it.condition === "DAMAGED" || it.condition === "WORN") {
      plan.lines.push({ name: it.product_name, qty: it.quantity, amount: 0, route: "NONE", why: "Not refundable – item returned worn or damaged" });
      continue;
    }
    if (it.is_sale) {
      const route = ret.sale_item_preference === "EXCHANGE" ? "EXCHANGE" : "STORE_CREDIT";
      if (route === "EXCHANGE") plan.exchange += amount;
      else plan.storeCredit += amount;
      plan.lines.push({ name: it.product_name, qty: it.quantity, amount, route, why: "Sale item – exchange or store credit only" });
    } else {
      plan.original += amount;
      plan.lines.push({ name: it.product_name, qty: it.quantity, amount, route: "ORIGINAL", why: "Full-price item – refund to original payment method" });
    }
  }
  const alreadyRefundedDelivery = (await db().prepare("SELECT COALESCE(SUM(refund_delivery),0) n FROM returns WHERE order_id = ? AND id <> ?").get(order.id, returnId) as { n: number }).n;
  if ((ret.reason_code === "FAULTY" || ret.reason_code === "INCORRECT_ITEM") && alreadyRefundedDelivery === 0 && plan.lines.some((l) => l.route !== "NONE")) {
    plan.delivery = order.delivery_fee;
  }
  return plan;
}

export async function completeRefund(returnId: number, actor: Actor, role: StaffRole) {
  return await tx(async () => {
    const ret = await db().prepare("SELECT * FROM returns WHERE id = ?").get(returnId) as ReturnRow | undefined;
    if (!ret || ret.status !== "RECEIVED") throw new BusinessError("The return must be received and inspected before it is refunded.");
    const order = (await getOrderById(ret.order_id))!;
    assertTransition(order, "REFUNDED", actor, role);
    const plan = await planRefund(returnId);
    const toOriginal = plan.original + plan.delivery;
    if (toOriginal > 0) {
      if (order.payment_method === "CARD") await refundCard(order.id, toOriginal, order.currency, actor.label);
      else await recordPayment({ orderId: order.id, kind: "REFUND", method: order.payment_method, amount: toOriginal, currency: order.currency, recordedBy: actor.label, reference: "Refund by bank transfer to customer" });
    }
    if (plan.storeCredit > 0) {
      await db()
        .prepare("INSERT INTO store_credit_ledger (customer_id, currency, amount, reason, return_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(order.customer_id, order.currency, plan.storeCredit, `Store credit for returned sale items (${order.order_number})`, returnId, nowIso());
      await recordPayment({ orderId: order.id, kind: "STORE_CREDIT", method: "STORE_CREDIT", amount: plan.storeCredit, currency: order.currency, recordedBy: actor.label, simulated: false });
    }
    for (const it of await returnItems(returnId)) await db().prepare("UPDATE order_items SET returned_qty = returned_qty + ? WHERE id = ?").run(it.quantity, it.order_item_id);
    await db()
      .prepare("UPDATE returns SET status = 'REFUNDED', refund_original = ?, refund_store_credit = ?, refund_delivery = ?, refunded_at = ? WHERE id = ?")
      .run(plan.original, plan.storeCredit, plan.delivery, nowIso(), returnId);
    const goodsRefunded = plan.original + plan.storeCredit + plan.exchange;
    await db().prepare("UPDATE orders SET refunded_total = refunded_total + ?, payment_status = CASE WHEN ? > 0 THEN 'PARTIALLY_REFUNDED' ELSE payment_status END WHERE id = ?").run(goodsRefunded, toOriginal, order.id);
    await setStatus(order, "REFUNDED", actor, `Refund: ${formatMoney(toOriginal, order.currency)} to original payment${plan.storeCredit ? `, ${formatMoney(plan.storeCredit, order.currency)} store credit` : ""}${plan.exchange ? `, exchange worth ${formatMoney(plan.exchange, order.currency)}` : ""}`);
    const parts = [
      toOriginal ? `${formatMoney(toOriginal, order.currency)} refunded to your original payment method${plan.delivery ? " (including delivery, as the item was faulty or incorrect)" : ""}` : null,
      plan.storeCredit ? `${formatMoney(plan.storeCredit, order.currency)} added to your account as store credit` : null,
      plan.exchange ? `an exchange worth ${formatMoney(plan.exchange, order.currency)} – our team will contact you to arrange your replacement` : null,
    ].filter(Boolean);
    await notifyCustomer({
      customerId: order.customer_id,
      orderId: order.id,
      subject: `Refund processed for ${order.order_number}`,
      email: parts.length ? `Your return has been processed: ${parts.join("; ")}.` : "Your return has been processed. Unfortunately the items were not eligible for a refund (returned worn or damaged).",
      sms: `Return for ${order.order_number} processed.`,
    });
    return plan;
  });
}

export async function rejectReturn(returnId: number, reason: string, actor: Actor, role: StaffRole) {
  if (reason.trim().length < 5) throw new BusinessError("Give the customer a reason for rejecting the return.");
  return await tx(async () => {
    const ret = await db().prepare("SELECT * FROM returns WHERE id = ?").get(returnId) as ReturnRow | undefined;
    if (!ret || ret.status !== "REQUESTED") throw new BusinessError("Only requested returns can be rejected.");
    const order = (await getOrderById(ret.order_id))!;
    assertTransition(order, "DELIVERED", actor, role);
    await db().prepare("UPDATE returns SET status = 'REJECTED', staff_notes = ? WHERE id = ?").run(reason.trim(), returnId);
    await setStatus(order, "DELIVERED", actor, `Return rejected: ${reason.trim()}`);
    await notifyCustomer({ customerId: order.customer_id, orderId: order.id, subject: `Return update for ${order.order_number}`, email: `We are unable to accept this return: ${reason.trim()}`, sms: `Return for ${order.order_number} not accepted. See email.` });
  });
}

export async function listReturns(status?: string) {
  return await db()
    .prepare(
      `SELECT r.*, o.order_number, o.currency, c.full_name AS customer_name FROM returns r JOIN orders o ON o.id = r.order_id JOIN customers c ON c.id = r.customer_id
       ${status ? "WHERE r.status = ?" : ""} ORDER BY r.requested_at DESC`,
    )
    .all(...(status ? [status] : [])) as (ReturnRow & { order_number: string; currency: "PKR" | "GBP"; customer_name: string })[];
}

export async function storeCreditBalance(customerId: number) {
  return await db().prepare("SELECT currency, SUM(amount) AS amount FROM store_credit_ledger WHERE customer_id = ? GROUP BY currency").all(customerId) as { currency: "PKR" | "GBP"; amount: number }[];
}
