import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { listCustomers } from "@/lib/services/admin";
import { customerLoyalty } from "@/lib/services/loyalty";
import { unlockCustomerAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Customers" };

export default async function CustomersAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ORDER_HANDLER"]);
  const sp = await searchParams;
  const rows = listCustomers(sp.q?.trim());
  return (
    <div>
      <PageHead title="Customers" sub={`${rows.length} shown`} />
      <Flash sp={sp} />
      <form className="mb-4 flex gap-2"><input name="q" defaultValue={sp.q} placeholder="Name, email or mobile" className="adm-input !w-72" /><button className="adm-btn">Search</button></form>
      <div className="adm-card overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>Customer</th><th>Mobile</th><th>Region</th><th>Email verified</th><th>Loyalty</th><th>Orders</th><th>Joined</th><th>Account</th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const locked = c.locked_until && new Date(c.locked_until) > new Date();
              return (
                <tr key={c.id}>
                  <td>{c.full_name}<span className="block text-xs text-cocoa">{c.email}</span></td>
                  <td>{c.mobile}</td><td>{c.region}</td>
                  <td>{c.email_verified_at ? <span className="badge badge-green">verified</span> : <span className="badge badge-gold">pending</span>}</td>
                  <td>{customerLoyalty(c.id).tier.toLowerCase()}</td>
                  <td><Link href={`/admin/orders?q=${encodeURIComponent(c.email)}`} className="underline">{c.orders}</Link></td>
                  <td>{fmtDate(c.created_at, false)}</td>
                  <td>
                    {locked ? (
                      <form action={unlockCustomerAction}><input type="hidden" name="customerId" value={c.id} /><Back to="/admin/customers" /><span className="badge badge-red mr-2">locked</span><button className="adm-btn adm-btn-ghost !py-0.5">Unlock</button></form>
                    ) : c.failed_attempts > 0 ? <span className="text-xs text-cocoa">{c.failed_attempts} failed</span> : <span className="text-xs text-cocoa">ok</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
