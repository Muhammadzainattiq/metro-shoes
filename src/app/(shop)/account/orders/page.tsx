import Link from "next/link";
import { requireCustomer } from "@/lib/auth/session";
import { listOrders, CUSTOMER_MESSAGE } from "@/lib/services/orders";
import { formatMoney } from "@/lib/money";

export const metadata = { title: "Orders" };

export default async function OrdersPage() {
  const c = await requireCustomer("/account/orders");
  const orders = await listOrders({ customerId: c.id, limit: 200 });
  return (
    <div>
      <h2 className="mb-6 text-2xl">Orders &amp; returns</h2>
      {orders.length === 0 ? (
        <div className="py-12"><p className="note">You have not placed any orders yet.</p><Link href="/new-arrivals" className="btn mt-6">Start shopping</Link></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead className="label"><tr className="border-b hairline"><th className="py-3 font-normal">Order</th><th className="font-normal">Placed</th><th className="font-normal">Status</th><th className="text-right font-normal">Total</th></tr></thead>
            <tbody className="divide-y divide-sand">
              {orders.map((o) => (
                <tr key={o.id} className="transition hover:bg-porcelain">
                  <td className="py-4"><Link href={`/account/orders/${o.order_number}`} className="underline-offset-4 hover:underline">{o.order_number}</Link></td>
                  <td className="text-cocoa">{new Date(o.placed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                  <td>{CUSTOMER_MESSAGE[o.status]}</td>
                  <td className="text-right">{formatMoney(o.order_total, o.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
