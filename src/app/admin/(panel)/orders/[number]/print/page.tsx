import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { getOrderByNumber, orderItems } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";
import { PrintButton } from "@/components/admin/PrintButton";

export const metadata = { title: "Print" };

export default async function PrintDoc({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ doc?: string }> }) {
  await requireStaff();
  const { number } = await params;
  const doc = (await searchParams).doc === "packing" ? "packing" : "invoice";
  const o = await getOrderByNumber(number);
  if (!o) notFound();
  const items = await orderItems(o.id);
  const m = (v: number) => formatMoney(v, o.currency);
  return (
    <div className="mx-auto max-w-3xl bg-white p-10 text-[0.95rem]">
      <div className="no-print mb-6 flex justify-end"><PrintButton /></div>
      <div className="flex justify-between border-b border-[#e6e0d6] pb-5">
        <div><p className="text-2xl uppercase tracking-[0.35em]">Metro</p><p className="text-[0.6rem] uppercase tracking-[0.4em] text-gold">Shoes · Faisalabad</p></div>
        <div className="text-right"><p className="text-xl">{doc === "invoice" ? "Tax Invoice" : "Packing Slip"}</p><p>{o.order_number}</p><p className="text-sm text-cocoa">{new Date(o.placed_at).toLocaleDateString("en-GB")}</p></div>
      </div>
      <div className="mt-5"><p className="adm-h">Deliver to</p><p>{o.recipient_name} · {o.mobile}</p><p>{o.line1}{o.line2 ? `, ${o.line2}` : ""}, {o.city}{o.province ? `, ${o.province}` : ""}{o.postcode ? ` ${o.postcode}` : ""}, {o.country === "PK" ? "Pakistan" : "United Kingdom"}</p></div>
      <table className="adm-table mt-6">
        <thead><tr><th>SKU</th><th>Item</th><th>Qty</th>{doc === "invoice" && <><th className="text-right">Unit</th><th className="text-right">Total</th></>}{doc === "packing" && <th>Picked</th>}</tr></thead>
        <tbody>{items.map((i) => <tr key={i.id}><td>{i.sku}</td><td>{i.product_name} · {i.colour}{i.size_label ? ` · ${i.size_label}` : ""}</td><td>{i.quantity}</td>{doc === "invoice" && <><td className="text-right">{m(i.unit_price)}</td><td className="text-right">{m(i.line_total)}</td></>}{doc === "packing" && <td>☐</td>}</tr>)}</tbody>
      </table>
      {doc === "invoice" && (
        <dl className="ml-auto mt-5 max-w-xs space-y-1 text-sm">
          {o.bundle_discount + o.loyalty_discount + o.promo_discount > 0 && <div className="flex justify-between"><dt>Discounts</dt><dd>− {m(o.bundle_discount + o.loyalty_discount + o.promo_discount)}</dd></div>}
          <div className="flex justify-between"><dt>Delivery</dt><dd>{m(o.delivery_fee)}</dd></div>
          {o.cod_fee > 0 && <div className="flex justify-between"><dt>COD fee</dt><dd>{m(o.cod_fee)}</dd></div>}
          <div className="flex justify-between border-t pt-1 text-base"><dt>Total</dt><dd>{m(o.order_total)}</dd></div>
          <div className="flex justify-between text-cocoa"><dt>Includes {o.tax_label} ({o.tax_rate_bp / 100}%)</dt><dd>{m(o.tax_included)}</dd></div>
          <div className="flex justify-between text-cocoa"><dt>Payment</dt><dd>{o.payment_method.replace("_", " ").toLowerCase()} · {o.payment_status.toLowerCase()}</dd></div>
        </dl>
      )}
      {doc === "packing" && <p className="mt-8 text-sm text-cocoa">Packed by: ____________________ · Checked by: ____________________</p>}
    </div>
  );
}
