import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/lib/auth/session";
import { getOrderByNumber, orderItems, statusHistory, CUSTOMER_MESSAGE, PROGRESS, type OrderStatus } from "@/lib/services/orders";
import { returnEligibility, returnItems, returnsForOrder, returnWindowEnds, REASON_LABEL } from "@/lib/services/returns";
import { formatMoney } from "@/lib/money";
import { CancelOrderForm, ReturnForm } from "@/components/shop/forms/AccountForms";

export const metadata = { title: "Order details" };

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const PAY = { CARD: "Card (sandbox)", COD: "Cash on delivery", BANK_TRANSFER: "Bank transfer" } as const;
const RETURN_STATUS = { REQUESTED: "Awaiting your parcel", RECEIVED: "Received — being processed", REFUNDED: "Completed", REJECTED: "Not accepted" } as const;

export default async function OrderDetailPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const c = await requireCustomer(`/account/orders/${number}`);
  const order = await getOrderByNumber(number);
  if (!order || order.customer_id !== c.id) notFound();
  const items = await orderItems(order.id);
  const history = await statusHistory(order.id);
  const returns = await returnsForOrder(order.id);
  const m = (v: number) => formatMoney(v, order.currency);
  const reached = new Map<OrderStatus, string>();
  for (const h of history) if (!reached.has(h.to_status)) reached.set(h.to_status, h.created_at);
  const terminal = ["CANCELLED", "RETURNED_TO_SENDER"].includes(order.status);
  const currentIdx = PROGRESS.indexOf(order.status);
  const doneIdx = currentIdx >= 0 ? currentIdx : Math.max(...PROGRESS.map((p, i) => (reached.has(p) ? i : -1)));
  const canCancel = order.status === "AWAITING_CONFIRMATION" || order.status === "CONFIRMED";
  const elig = await returnEligibility(order.id, c.id);

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/account/orders" className="text-[0.7rem] uppercase tracking-[0.22em] text-cocoa">← All orders</Link>
          <h2 className="mt-3 text-3xl">Order {order.order_number}</h2>
          <p className="note mt-1">Placed {when(order.placed_at)}</p>
        </div>
        <p className={`text-lg ${terminal ? "text-rose" : "text-gold"}`}>{CUSTOMER_MESSAGE[order.status]}</p>
      </div>

      {/* Tracking timeline */}
      {!terminal && (
        <ol className="grid grid-cols-6 gap-2" aria-label="Order progress">
          {PROGRESS.map((p, i) => {
            const done = i <= doneIdx;
            return (
              <li key={p} className="text-center">
                <div className={`h-[2px] transition-colors duration-700 ${done ? "bg-champagne" : "bg-sand"}`} />
                <div className={`mx-auto -mt-[5px] size-2 rounded-full ${done ? "bg-champagne" : "bg-sand"}`} />
                <p className={`mt-3 text-[0.62rem] uppercase leading-tight tracking-[0.14em] md:text-[0.68rem] ${done ? "text-espresso" : "text-taupe"}`}>{CUSTOMER_MESSAGE[p].replace(" – we will contact you to confirm", "")}</p>
                {reached.get(p) && <p className="mt-1 hidden text-xs text-cocoa md:block">{new Date(reached.get(p)!).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>}
              </li>
            );
          })}
        </ol>
      )}
      {order.status === "CANCELLED" && <p className="notice notice-error">This order was cancelled{order.cancel_reason ? `: ${order.cancel_reason}` : ""}.</p>}
      {order.status === "AWAITING_CONFIRMATION" && order.payment_method === "BANK_TRANSFER" && order.payment_status !== "PAID" && order.payment_deadline && (
        <p className="notice">Awaiting your bank transfer of {m(order.order_total)} — please pay by {when(order.payment_deadline)} quoting {order.order_number}.</p>
      )}
      {order.tracking_number && <p className="notice">Sent with {order.courier} · tracking number <span className="text-gold">{order.tracking_number}</span></p>}

      <div className="flex flex-wrap gap-4">
        {canCancel && <CancelOrderForm orderNumber={order.order_number} />}
        {elig.ok && order.delivered_at && (
          <ReturnForm
            orderNumber={order.order_number}
            windowEnds={(await returnWindowEnds(order.delivered_at)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
            reasons={Object.entries(REASON_LABEL)}
            items={items.map((i) => ({ id: i.id, name: i.product_name, detail: `${i.colour}${i.size_label ? ` · ${i.size_label}` : ""}`, max: i.quantity - i.returned_qty, isSale: !!i.is_sale, returnable: !!i.is_returnable }))}
          />
        )}
      </div>
      {!elig.ok && order.status === "DELIVERED" && <p className="note">{elig.reason}</p>}

      <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <h3 className="label mb-4">Items</h3>
          <ul className="divide-y divide-sand border-y hairline">
            {items.map((i) => (
              <li key={i.id} className="grid grid-cols-[64px_1fr_auto] items-center gap-4 py-4">
                <div className="relative aspect-[4/5] bg-porcelain">{i.image && <Image src={i.image} alt="" fill sizes="64px" className="object-cover" />}</div>
                <div>
                  <p>{i.product_name}</p>
                  <p className="text-sm text-cocoa">{i.colour}{i.size_label ? ` · ${i.size_label}` : ""} · Qty {i.quantity} · {i.sku}</p>
                  {i.returned_qty > 0 && <p className="text-xs text-gold">{i.returned_qty} returned</p>}
                </div>
                <p>{m(i.line_total)}</p>
              </li>
            ))}
          </ul>
          <dl className="mt-6 space-y-1.5">
            {[
              ...(order.sale_total ? [["Full-price items", m(order.full_price_total)], ["Sale items", m(order.sale_total)]] : []),
              ["Subtotal", m(order.full_price_total + order.sale_total)],
              ...(order.bundle_discount ? [["Bundle discount", `− ${m(order.bundle_discount)}`]] : []),
              ...(order.loyalty_discount ? [[`Loyalty (${order.loyalty_bp / 100}%)`, `− ${m(order.loyalty_discount)}`]] : []),
              ...(order.promo_discount ? [[`Promotion ${order.promo_code}`, `− ${m(order.promo_discount)}`]] : []),
              ["Goods total", m(order.goods_total)],
              ["Delivery", order.delivery_fee ? m(order.delivery_fee) : "Complimentary"],
              ...(order.cod_fee ? [["Cash on delivery fee", m(order.cod_fee)]] : []),
            ].map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-cocoa">{k}</dt><dd>{v}</dd></div>)}
            <div className="flex justify-between border-t hairline pt-3 text-lg"><dt>Total</dt><dd>{m(order.order_total)}</dd></div>
            <p className="text-sm text-cocoa">Includes {order.tax_label} {m(order.tax_included)}</p>
            {order.refunded_total > 0 && <p className="text-sm text-sage">Refunded {m(order.refunded_total)}</p>}
          </dl>
        </section>
        <aside className="space-y-8">
          <div>
            <h3 className="label mb-3">Delivery address</h3>
            <p>{order.recipient_name}</p>
            <p className="text-cocoa">{order.line1}{order.line2 ? `, ${order.line2}` : ""}</p>
            <p className="text-cocoa">{order.city}{order.province ? `, ${order.province}` : ""}{order.postcode ? ` ${order.postcode}` : ""}</p>
            <p className="text-cocoa">{order.mobile}</p>
          </div>
          <div>
            <h3 className="label mb-3">Payment</h3>
            <p>{PAY[order.payment_method]}</p>
            <p className="text-sm text-cocoa">Status: {order.payment_status.replace("_", " ").toLowerCase()}</p>
            {order.exchange_rate4 && <p className="text-sm text-cocoa">Exchange rate £1 = Rs {(order.exchange_rate4 / 10000).toFixed(4)}</p>}
          </div>
          <div>
            <h3 className="label mb-3">History</h3>
            <ol className="space-y-3 border-l hairline pl-5">
              {history.map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -left-[23px] top-2 size-[7px] rounded-full bg-champagne" />
                  <p>{CUSTOMER_MESSAGE[h.to_status]}</p>
                  <p className="text-xs text-cocoa">{when(h.created_at)}</p>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      {returns.length > 0 && (
        <section>
          <h3 className="label mb-4">Returns</h3>
          <div className="space-y-4">
            {await Promise.all(returns.map(async (r) => (
              <div key={r.id} className="border hairline p-5">
                <div className="flex flex-wrap justify-between gap-2"><p>Return #{r.id} · {REASON_LABEL[r.reason_code]}</p><p className="text-gold">{RETURN_STATUS[r.status]}</p></div>
                <ul className="mt-2 text-sm text-cocoa">{(await returnItems(r.id)).map((ri) => <li key={ri.id}>{ri.product_name} × {ri.quantity}</li>)}</ul>
                {r.status === "REFUNDED" && (
                  <p className="mt-2 text-sm">
                    {r.refund_original > 0 && <>Refunded {m(r.refund_original)} to your original payment method. </>}
                    {r.refund_store_credit > 0 && <>Store credit issued: {m(r.refund_store_credit)}. </>}
                    {r.refund_delivery > 0 && <>Delivery refunded: {m(r.refund_delivery)}.</>}
                  </p>
                )}
                {r.status === "REJECTED" && r.staff_notes && <p className="mt-2 text-sm text-rose">{r.staff_notes}</p>}
              </div>
            )))}
          </div>
        </section>
      )}
    </div>
  );
}
