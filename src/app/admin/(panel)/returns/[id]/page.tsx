import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff, staffCan } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { CONDITION_LABEL, REASON_LABEL, planRefund, returnItems, type ReturnRow } from "@/lib/services/returns";
import { getOrderById } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";
import { receiveReturnAction, refundReturnAction, rejectReturnAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Return" };

export default async function ReturnAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const staff = await requireStaff();
  const id = Number((await params).id);
  const sp = await searchParams;
  const r = await db().prepare("SELECT * FROM returns WHERE id = ?").get(id) as ReturnRow | undefined;
  if (!r) notFound();
  const order = (await getOrderById(r.order_id))!;
  const items = await returnItems(id);
  const m = (v: number) => formatMoney(v, order.currency);
  const plan = r.status === "RECEIVED" ? await planRefund(id) : null;
  const back = `/admin/returns/${id}`;
  return (
    <div className="max-w-4xl">
      <Link href="/admin/returns" className="text-xs underline">← Returns</Link>
      <PageHead title={`Return ${id}`} sub={<>Order <Link href={`/admin/orders/${order.order_number}`} className="underline">{order.order_number}</Link> · {REASON_LABEL[r.reason_code]} · requested {fmtDate(r.requested_at)} · status <strong className="font-normal">{r.status.toLowerCase()}</strong></>} />
      <Flash sp={sp} />
      <section className="adm-card mb-4 text-sm">
        <p className="adm-h">Customer&apos;s reason</p>
        <p>{r.reason_text}</p>
        {r.sale_item_preference && <p className="mt-2">Sale items: customer prefers <strong className="font-normal">{r.sale_item_preference.replace("_", " ").toLowerCase()}</strong>.</p>}
        {r.staff_notes && <p className="mt-2 text-cocoa">Staff notes: {r.staff_notes}</p>}
      </section>

      {r.status === "REQUESTED" && (
        <form action={receiveReturnAction} className="adm-card mb-4 space-y-3">
          <input type="hidden" name="returnId" value={id} /><Back to={back} />
          <p className="adm-h">Receive parcel — record the condition of each item</p>
          <p className="text-xs text-cocoa">Only items marked resellable are restocked. Worn or customer-damaged items are not refunded.</p>
          {items.map((it) => (
            <label key={it.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[#efeae2] pb-2">
              <span>{it.product_name} × {it.quantity}<span className="block text-xs text-cocoa">{it.sku}{it.is_sale ? " · sale item" : ""}</span></span>
              <select name={`cond-${it.id}`} className="adm-input !w-80" defaultValue="" required>
                <option value="" disabled>Condition…</option>
                {Object.entries(CONDITION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          ))}
          <input name="notes" placeholder="Notes (optional)" className="adm-input" />
          <button className="adm-btn" disabled={!staffCan(staff, ["WAREHOUSE"])}>Receive return</button>
          {!staffCan(staff, ["WAREHOUSE"]) && <span className="ml-3 text-xs text-cocoa">Warehouse staff receive returns.</span>}
        </form>
      )}

      {r.status !== "REQUESTED" && (
        <section className="adm-card mb-4 overflow-x-auto">
          <p className="adm-h">Items</p>
          <table className="adm-table"><thead><tr><th>Item</th><th>Qty</th><th>Condition</th><th>Restocked</th></tr></thead>
            <tbody>{items.map((it) => <tr key={it.id}><td>{it.product_name}<span className="block text-xs text-cocoa">{it.sku}</span></td><td>{it.quantity}</td><td>{it.condition ? CONDITION_LABEL[it.condition] : "—"}</td><td>{it.restocked ? "Yes" : "No"}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      {plan && (
        <section className="adm-card mb-4">
          <p className="adm-h">Refund calculation</p>
          <table className="adm-table text-sm"><thead><tr><th>Item</th><th>Qty</th><th>Route</th><th className="text-right">Amount</th></tr></thead>
            <tbody>{plan.lines.map((l, i) => <tr key={i}><td>{l.name}<span className="block text-xs text-cocoa">{l.why}</span></td><td>{l.qty}</td><td>{l.route.replace("_", " ").toLowerCase()}</td><td className="text-right">{m(l.amount)}</td></tr>)}</tbody>
          </table>
          <dl className="ml-auto mt-3 max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt>To original payment</dt><dd>{m(plan.original)}</dd></div>
            <div className="flex justify-between"><dt>Store credit</dt><dd>{m(plan.storeCredit)}</dd></div>
            <div className="flex justify-between"><dt>Exchange value</dt><dd>{m(plan.exchange)}</dd></div>
            <div className="flex justify-between"><dt>Delivery refund</dt><dd>{m(plan.delivery)}</dd></div>
          </dl>
          <form action={refundReturnAction} className="mt-3"><input type="hidden" name="returnId" value={id} /><Back to={back} /><button className="adm-btn adm-btn-gold" disabled={!staffCan(staff, ["ORDER_HANDLER"])}>Complete refund</button></form>
        </section>
      )}

      {r.status === "REFUNDED" && (
        <p className="adm-card text-sm">Refunded {fmtDate(r.refunded_at)}: {m(r.refund_original)} to original payment, {m(r.refund_store_credit)} store credit, {m(r.refund_delivery)} delivery.</p>
      )}

      {(r.status === "REQUESTED" || r.status === "RECEIVED") && (
        <details className="adm-card text-sm"><summary className="cursor-pointer text-rose">Reject return…</summary>
          <form action={rejectReturnAction} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="returnId" value={id} /><Back to={back} /><input name="reason" placeholder="Reason shown to the customer" className="adm-input !w-96" required /><button className="adm-btn adm-btn-danger">Reject</button></form>
        </details>
      )}
    </div>
  );
}
