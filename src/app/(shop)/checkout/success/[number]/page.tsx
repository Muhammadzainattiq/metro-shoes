import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/lib/auth/session";
import { getOrderByNumber, orderItems, CUSTOMER_MESSAGE } from "@/lib/services/orders";
import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/money";
import { ClearBagCache } from "@/components/shop/BagCache";

export const metadata = { title: "Thank you" };

export default async function SuccessPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const customer = await requireCustomer(`/checkout/success/${number}`);
  const order = await getOrderByNumber(number);
  if (!order || order.customer_id !== customer.id) notFound();
  const items = await orderItems(order.id);
  const s = await getSettings();
  const m = (v: number) => formatMoney(v, order.currency);
  return (
    <section className="container-lux max-w-3xl py-20 text-center">
      <ClearBagCache />
      <p className="eyebrow animate-fade-up">Thank you, {customer.full_name.split(" ")[0]}</p>
      <h1 className="display mt-4 animate-fade-up">Your order is placed</h1>
      <p className="mt-6 animate-fade-up text-xl">Order <span className="text-gold">{order.order_number}</span></p>
      <p className="mx-auto mt-4 max-w-xl text-cocoa">{CUSTOMER_MESSAGE.AWAITING_CONFIRMATION}. A confirmation has been sent to {customer.email}.</p>

      <div className="mx-auto mt-12 max-w-xl space-y-4 text-left">
        {order.payment_method === "BANK_TRANSFER" && (
          <div className="notice">
            <p>Please transfer <strong className="font-normal text-gold">{m(order.order_total)}</strong> within {s.bankTransferHours} hours, quoting <strong className="font-normal">{order.order_number}</strong>. Unpaid orders are cancelled automatically.</p>
            <p className="mt-2 text-sm text-cocoa">{s.bankAccountDetails}</p>
          </div>
        )}
        {order.payment_method === "COD" && <p className="notice">Please have {m(order.order_total)} ready in cash when your order is delivered.</p>}
        {order.payment_method === "CARD" && <p className="notice notice-ok">Your card payment of {m(order.order_total)} was approved (sandbox).</p>}
        <ul className="divide-y divide-sand border-y hairline">
          {items.map((i) => (
            <li key={i.id} className="flex justify-between py-3"><span>{i.product_name} <span className="text-sm text-cocoa">· {i.colour}{i.size_label ? ` · ${i.size_label}` : ""} × {i.quantity}</span></span><span>{m(i.line_total)}</span></li>
          ))}
        </ul>
        <p className="flex justify-between text-lg"><span>Total</span><span>{m(order.order_total)}</span></p>
        <p className="text-right text-sm text-cocoa">Includes {order.tax_label} {m(order.tax_included)}</p>
      </div>
      <div className="mt-12 flex flex-wrap justify-center gap-4">
        <Link href={`/account/orders/${order.order_number}`} className="btn">Track this order</Link>
        <Link href="/" className="btn btn-ghost">Continue shopping</Link>
      </div>
    </section>
  );
}
