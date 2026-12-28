import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { listOrders, STATUS_LABEL, type OrderStatus } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";
import { Flash, PageHead, StatusBadge, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Orders" };

export default async function OrdersAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff();
  const sp = await searchParams;
  const status = sp.status && sp.status in STATUS_LABEL ? sp.status : undefined;
  const rows = await listOrders({ status, q: sp.q?.trim() || undefined, limit: 300 });
  return (
    <div>
      <PageHead title="Orders" sub={`${rows.length} shown`} />
      <Flash sp={sp} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Order number, name or email" className="adm-input !w-64" />
        <select name="status" defaultValue={status ?? ""} className="adm-input !w-56">
          <option value="">All statuses</option>
          {(Object.keys(STATUS_LABEL) as OrderStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <button className="adm-btn">Filter</button>
        {(sp.q || status) && <Link href="/admin/orders" className="adm-btn adm-btn-ghost">Clear</Link>}
      </form>
      <div className="adm-card overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>Order</th><th>Placed</th><th>Customer</th><th>Country</th><th>Payment</th><th>Units</th><th className="text-right">Total</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/admin/orders/${o.order_number}`} className="underline">{o.order_number}</Link></td>
                <td className="whitespace-nowrap">{fmtDate(o.placed_at)}</td>
                <td>{o.customer_name}<span className="block text-xs text-cocoa">{o.customer_email}</span></td>
                <td>{o.country}</td>
                <td>{o.payment_method.replace("_", " ")}<span className="block text-xs text-cocoa">{o.payment_status.toLowerCase()}</span></td>
                <td>{o.units}</td>
                <td className="text-right whitespace-nowrap">{formatMoney(o.order_total, o.currency)}</td>
                <td><StatusBadge status={o.status} /></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-cocoa">No orders match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
