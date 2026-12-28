import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff, staffCan } from "@/lib/auth/session";
import * as orders from "@/lib/services/orders";
import { listAddresses } from "@/lib/services/accounts";
import { returnsForOrder } from "@/lib/services/returns";
import { getSettings } from "@/lib/settings";
import { db } from "@/lib/db";
import { formatMoney, formatRate } from "@/lib/money";
import * as A from "@/app/admin/actions";
import { Back, Flash, PageHead, StatusBadge, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Order" };

export default async function OrderAdmin({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: SP }) {
  const staff = await requireStaff();
  const { number } = await params;
  const sp = await searchParams;
  const o = await orders.getOrderByNumber(number);
  if (!o) notFound();
  const items = await orders.orderItems(o.id);
  const history = await orders.statusHistory(o.id);
  const attempts = await orders.contactAttempts(o.id);
  const payments = await orders.orderPayments(o.id);
  const rets = await returnsForOrder(o.id);
  const customer = await db().prepare("SELECT id, full_name, email, mobile FROM customers WHERE id = ?").get(o.customer_id) as { id: number; full_name: string; email: string; mobile: string };
  const messages = await db().prepare("SELECT channel, subject, created_at FROM notifications WHERE order_id = ? ORDER BY id DESC").all(o.id) as { channel: string; subject: string; created_at: string }[];
  const s = await getSettings();
  const m = (v: number) => formatMoney(v, o.currency);
  const back = `/admin/orders/${o.order_number}`;
  const handler = staffCan(staff, ["ORDER_HANDLER"]);
  const warehouse = staffCan(staff, ["WAREHOUSE"]);
  const addresses = (await listAddresses(o.customer_id)).filter((a) => a.country === o.country);
  const unpaidTransfer = o.payment_method === "BANK_TRANSFER" && o.payment_status !== "PAID";
  const hidden = (<><input type="hidden" name="orderId" value={o.id} /><Back to={back} /></>);

  return (
    <div>
      <Link href="/admin/orders" className="text-xs underline">← Orders</Link>
      <PageHead
        title={`Order ${o.order_number}`}
        sub={<>Placed {fmtDate(o.placed_at)} · {o.country === "PK" ? "Pakistan" : "United Kingdom"} · {o.currency}{o.exchange_rate4 ? ` at £1 = Rs ${formatRate(o.exchange_rate4)}` : ""}</>}
        actions={<>
          <StatusBadge status={o.status} />
          <Link href={`${back}/print?doc=invoice`} className="adm-btn adm-btn-ghost" target="_blank">Invoice</Link>
          <Link href={`${back}/print?doc=packing`} className="adm-btn adm-btn-ghost" target="_blank">Packing slip</Link>
        </>}
      />
      <Flash sp={sp} />

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          {/* ---------------- Next actions ---------------- */}
          <section className="adm-card space-y-4">
            <p className="adm-h">Next steps</p>
            {o.status === "AWAITING_CONFIRMATION" && (
              <>
                <p className="text-sm">Confirm by <strong className="font-normal text-gold">{fmtDate(o.confirmation_deadline)}</strong> or the order is cancelled automatically. Attempts: {o.contact_attempts} of {s.maxContactAttempts}.{o.payment_method !== "CARD" && " COD and bank-transfer orders must be confirmed by phone."}</p>
                {unpaidTransfer && o.payment_deadline && <p className="text-sm text-rose">Bank transfer not yet received — payment due by {fmtDate(o.payment_deadline)}.</p>}
                {handler ? (
                  <form action={A.contactAttemptAction} className="space-y-3 border border-[#efeae2] p-4">
                    {hidden}
                    <div className="grid gap-3 md:grid-cols-3">
                      <label><span className="adm-h block !mb-1">Method</span>
                        <select name="method" className="adm-input" defaultValue="PHONE"><option value="PHONE">Phone</option>{o.payment_method === "CARD" && <><option value="EMAIL">Email</option><option value="SMS">SMS</option></>}</select>
                      </label>
                      <label><span className="adm-h block !mb-1">Outcome</span>
                        <select name="outcome" className="adm-input" defaultValue="CONFIRMED">
                          <option value="CONFIRMED">Customer confirmed</option>
                          <option value="AMENDED">Customer amended, then confirmed</option>
                          <option value="NO_RESPONSE">No response</option>
                          <option value="CANCELLED_BY_CUSTOMER">Customer cancelled</option>
                        </select>
                      </label>
                      <label><span className="adm-h block !mb-1">Notes</span><input name="notes" className="adm-input" placeholder="e.g. confirmed size 5" /></label>
                    </div>
                    <details className="text-sm">
                      <summary className="cursor-pointer text-cocoa">Amendment (used when outcome is “amended”) — reduce quantities or change address</summary>
                      <div className="mt-3 grid gap-2 md:grid-cols-2">
                        {items.map((i) => (
                          <label key={i.id} className="flex items-center justify-between gap-2"><span>{i.product_name} <span className="text-xs text-cocoa">{i.sku}</span></span>
                            <input name={`qty-${i.id}`} type="number" min={0} max={i.quantity} defaultValue={i.quantity} className="adm-input !w-20" /></label>
                        ))}
                        <label className="md:col-span-2"><span className="adm-h block !mb-1">Delivery address (same country)</span>
                          <select name="addressId" className="adm-input" defaultValue=""><option value="">Keep current address</option>{addresses.map((a) => <option key={a.id} value={a.id}>{a.label}: {a.line1}, {a.city}</option>)}</select>
                        </label>
                      </div>
                      <p className="mt-2 text-xs text-cocoa">Amended orders are fully re-priced (discounts, delivery, tax) and any card difference is refunded.</p>
                    </details>
                    <button className="adm-btn">Record contact attempt</button>
                  </form>
                ) : <p className="text-sm text-cocoa">An Order Handler confirms this order.</p>}
                {handler && unpaidTransfer && (
                  <form action={A.bankPaidAction} className="flex flex-wrap gap-2">{hidden}<input name="reference" placeholder="Bank reference" className="adm-input !w-56" /><button className="adm-btn adm-btn-gold">Mark transfer received</button></form>
                )}
              </>
            )}
            {o.status === "CONFIRMED" && (warehouse ? (
              <form action={A.startPickingAction}>{hidden}<button className="adm-btn" disabled={unpaidTransfer}>Start picking &amp; packing</button>{unpaidTransfer && <span className="ml-3 text-sm text-rose">Waiting for bank transfer.</span>}</form>
            ) : <p className="text-sm text-cocoa">Waiting for the warehouse to pick and pack.</p>)}
            {handler && o.status === "CONFIRMED" && unpaidTransfer && (
              <form action={A.bankPaidAction} className="flex flex-wrap gap-2">{hidden}<input name="reference" placeholder="Bank reference" className="adm-input !w-56" /><button className="adm-btn adm-btn-gold">Mark transfer received</button></form>
            )}
            {o.status === "PICKING_PACKING" && (
              <>
                <p className="text-sm">Tick each item as it is picked. Dispatch needs every item picked, a courier and a tracking number.</p>
                <ul className="space-y-1">
                  {items.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 border-b border-[#efeae2] py-1.5">
                      <span>{i.picked ? "☑" : "☐"} {i.product_name} · {i.colour}{i.size_label ? ` · ${i.size_label}` : ""} × {i.quantity} <span className="text-xs text-cocoa">{i.sku}</span></span>
                      {warehouse && <form action={A.pickItemAction}>{hidden}<input type="hidden" name="itemId" value={i.id} /><input type="hidden" name="picked" value={i.picked ? "0" : "1"} /><button className="adm-btn adm-btn-ghost !py-1">{i.picked ? "Untick" : "Picked"}</button></form>}
                    </li>
                  ))}
                </ul>
                {warehouse && (
                  <form action={A.dispatchAction} className="flex flex-wrap gap-2">{hidden}
                    <select name="courier" className="adm-input !w-48">{(o.country === "PK" ? ["TCS Express", "Leopards Courier", "M&P"] : ["Royal Mail Tracked", "DPD", "DHL Express"]).map((c) => <option key={c}>{c}</option>)}</select>
                    <input name="tracking" placeholder="Tracking number" className="adm-input !w-48" required />
                    <button className="adm-btn" disabled={items.some((i) => !i.picked)}>Dispatch</button>
                  </form>
                )}
              </>
            )}
            {o.status === "DISPATCHED" && warehouse && <form action={A.outForDeliveryAction}>{hidden}<button className="adm-btn">Mark out for delivery</button></form>}
            {o.status === "OUT_FOR_DELIVERY" && warehouse && (
              <div className="flex flex-wrap gap-3">
                <form action={A.deliveredAction} className="flex flex-wrap gap-2">{hidden}
                  {o.payment_method === "COD" && <input name="cash" placeholder={`Cash collected (${(o.order_total / 100).toFixed(2)})`} className="adm-input !w-52" required />}
                  <button className="adm-btn">Mark delivered</button>
                </form>
                <form action={A.notDeliveredAction} className="flex flex-wrap gap-2">{hidden}<input name="reason" placeholder="Reason, e.g. not at home" className="adm-input !w-56" /><button className="adm-btn adm-btn-ghost">Delivery failed</button></form>
              </div>
            )}
            {o.status === "NOT_DELIVERED" && warehouse && (
              <div className="flex flex-wrap gap-3">
                <p className="w-full text-sm">Failed attempts: {o.failed_deliveries} (up to {s.maxFurtherDeliveryAttempts} further attempts allowed).</p>
                <form action={A.outForDeliveryAction}>{hidden}<button className="adm-btn">Re-attempt delivery</button></form>
                <form action={A.returnToSenderAction}>{hidden}<button className="adm-btn adm-btn-danger">Return to sender</button></form>
              </div>
            )}
            {(o.status === "RETURN_REQUESTED" || o.status === "RETURN_RECEIVED") && rets.length > 0 && <Link href={`/admin/returns/${rets[rets.length - 1].id}`} className="adm-btn">Process return</Link>}
            {["DELIVERED", "CANCELLED", "REFUNDED", "RETURNED_TO_SENDER"].includes(o.status) && <p className="text-sm text-cocoa">No further action required.</p>}
            {handler && ["AWAITING_CONFIRMATION", "CONFIRMED", "PICKING_PACKING"].includes(o.status) && (
              <details className="text-sm"><summary className="cursor-pointer text-rose">Cancel order…</summary>
                <form action={A.cancelOrderStaffAction} className="mt-2 flex flex-wrap gap-2">{hidden}<input name="reason" placeholder="Reason" className="adm-input !w-72" required /><button className="adm-btn adm-btn-danger">Cancel order</button></form>
              </details>
            )}
          </section>

          {/* ---------------- Items & totals ---------------- */}
          <section className="adm-card overflow-x-auto">
            <p className="adm-h">Items</p>
            <table className="adm-table">
              <thead><tr><th>SKU</th><th>Item</th><th>Qty</th><th className="text-right">Unit</th><th className="text-right">Line</th><th className="text-right">Discount share</th></tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id}>
                    <td>{i.sku}</td>
                    <td>{i.product_name}<span className="block text-xs text-cocoa">{i.colour}{i.size_label ? ` · ${i.size_label}` : ""}{i.is_sale ? " · sale" : ""}{!i.is_returnable ? " · non-returnable" : ""}{i.returned_qty ? ` · ${i.returned_qty} returned` : ""}</span></td>
                    <td>{i.quantity}</td>
                    <td className="text-right">{m(i.unit_price)}</td>
                    <td className="text-right">{m(i.line_total)}</td>
                    <td className="text-right">{i.line_discount ? `− ${m(i.line_discount)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="ml-auto mt-4 max-w-sm space-y-1 text-sm">
              {[
                ["Full-price items", m(o.full_price_total)], ["Sale items", m(o.sale_total)],
                ["Bundle", `− ${m(o.bundle_discount)}`], [`Loyalty ${o.loyalty_tier.toLowerCase()} (${o.loyalty_bp / 100}%)`, `− ${m(o.loyalty_discount)}`],
                [`Promo ${o.promo_code ?? ""}`, `− ${m(o.promo_discount)}`], ["Goods total", m(o.goods_total)], ["Delivery", m(o.delivery_fee)], ["COD fee", m(o.cod_fee)],
              ].map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-cocoa">{k}</dt><dd>{v}</dd></div>)}
              <div className="flex justify-between border-t border-[#e6e0d6] pt-1 text-base"><dt>Order total</dt><dd>{m(o.order_total)}</dd></div>
              <div className="flex justify-between text-xs text-cocoa"><dt>{o.tax_label} included ({o.tax_rate_bp / 100}%)</dt><dd>{m(o.tax_included)}</dd></div>
              {o.discount_cap_applied ? <p className="text-xs text-gold">30% discount cap applied.</p> : null}
              {o.refunded_total > 0 && <div className="flex justify-between text-xs text-sage"><dt>Refunded</dt><dd>{m(o.refunded_total)}</dd></div>}
            </dl>
          </section>

          <section className="adm-card overflow-x-auto">
            <p className="adm-h">Status history (audit trail)</p>
            <table className="adm-table">
              <thead><tr><th>When</th><th>From</th><th>To</th><th>By</th><th>Note</th></tr></thead>
              <tbody>{history.map((h) => <tr key={h.id}><td className="whitespace-nowrap">{fmtDate(h.created_at)}</td><td>{h.from_status ? orders.STATUS_LABEL[h.from_status] : "—"}</td><td>{orders.STATUS_LABEL[h.to_status]}</td><td>{h.actor_label}</td><td className="text-cocoa">{h.note}</td></tr>)}</tbody>
            </table>
          </section>
        </div>

        <div className="space-y-4">
          <section className="adm-card text-sm">
            <p className="adm-h">Customer</p>
            <p>{customer.full_name}</p>
            <p className="text-cocoa">{customer.email}</p>
            <p className="text-cocoa">{customer.mobile}</p>
            <p className="adm-h mt-4">Deliver to</p>
            <p>{o.recipient_name} · {o.mobile}</p>
            <p className="text-cocoa">{o.line1}{o.line2 ? `, ${o.line2}` : ""}, {o.city}{o.province ? `, ${o.province}` : ""}{o.postcode ? ` ${o.postcode}` : ""}</p>
            {o.customer_note && <p className="mt-2 text-gold">Note: {o.customer_note}</p>}
            {o.tracking_number && <p className="mt-2">Courier: {o.courier} · {o.tracking_number}</p>}
            {o.cancel_reason && <p className="mt-2 text-rose">Cancelled: {o.cancel_reason}</p>}
          </section>
          <section className="adm-card text-sm">
            <p className="adm-h">Payment · {o.payment_method.replace("_", " ")} · {o.payment_status.toLowerCase()}</p>
            {payments.length === 0 && <p className="text-cocoa">No payments recorded.</p>}
            <ul className="space-y-1.5">
              {payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span>{p.kind.replace("_", " ").toLowerCase()} {p.card_last4 ? `· ${p.card_brand} •••• ${p.card_last4}` : ""}{p.is_simulated ? " · sandbox" : ""}<span className="block text-xs text-cocoa">{fmtDate(p.created_at)} {p.reference ?? ""}</span></span>
                  <span>{formatMoney(p.amount, p.currency)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="adm-card text-sm">
            <p className="adm-h">Contact attempts ({attempts.length}/{s.maxContactAttempts})</p>
            {attempts.length === 0 && <p className="text-cocoa">None yet.</p>}
            <ul className="space-y-1.5">{attempts.map((a) => <li key={a.id}>{fmtDate(a.contacted_at)} · {a.method.toLowerCase()} · <strong className="font-normal">{a.outcome.replaceAll("_", " ").toLowerCase()}</strong> · {a.staff_name}{a.notes && <span className="block text-xs text-cocoa">{a.notes}</span>}</li>)}</ul>
          </section>
          <section className="adm-card text-sm">
            <p className="adm-h">Customer notifications (simulated)</p>
            <ul className="space-y-1">{messages.map((n, i) => <li key={i}><span className="badge mr-1">{n.channel}</span>{n.subject} <span className="text-xs text-cocoa">{fmtDate(n.created_at)}</span></li>)}</ul>
          </section>
        </div>
      </div>
    </div>
  );
}
