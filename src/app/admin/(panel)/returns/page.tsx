import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { listReturns, REASON_LABEL } from "@/lib/services/returns";
import { Flash, PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Returns" };
const TONE = { REQUESTED: "badge-gold", RECEIVED: "badge-blue", REFUNDED: "badge-green", REJECTED: "badge-red" } as const;

export default async function ReturnsAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff();
  const sp = await searchParams;
  const rows = await listReturns(["REQUESTED", "RECEIVED", "REFUNDED", "REJECTED"].includes(sp.status ?? "") ? sp.status : undefined);
  return (
    <div>
      <PageHead title="Returns" sub="14-day window · unworn, original packaging · sale items exchange or credit only" />
      <Flash sp={sp} />
      <div className="mb-4 flex gap-2 text-sm">
        {["", "REQUESTED", "RECEIVED", "REFUNDED", "REJECTED"].map((s) => <Link key={s} href={s ? `/admin/returns?status=${s}` : "/admin/returns"} className={`adm-btn ${sp.status === s || (!sp.status && !s) ? "" : "adm-btn-ghost"}`}>{s ? s.toLowerCase() : "all"}</Link>)}
      </div>
      <div className="adm-card overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>#</th><th>Order</th><th>Customer</th><th>Reason</th><th>Requested</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/admin/returns/${r.id}`} className="underline">Return {r.id}</Link></td>
                <td>{r.order_number}</td><td>{r.customer_name}</td><td>{REASON_LABEL[r.reason_code]}</td><td>{fmtDate(r.requested_at)}</td>
                <td><span className={`badge ${TONE[r.status]}`}>{r.status.toLowerCase()}</span></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-cocoa">No returns.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
