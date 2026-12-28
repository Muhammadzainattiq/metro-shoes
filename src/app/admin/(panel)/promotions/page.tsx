import { requireStaff } from "@/lib/auth/session";
import { listPromoAdmin } from "@/lib/services/admin";
import { formatMoney } from "@/lib/money";
import { createPromoAction, promoActiveAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Promotions" };

export default async function PromotionsAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const rows = await listPromoAdmin();
  const now = new Date().toISOString();
  return (
    <div>
      <PageHead title="Promotional codes" sub="One code per order · full-price items only · applied last, after sale, bundle and loyalty · total discounts capped at 30%" />
      <Flash sp={sp} />
      <form action={createPromoAction} className="adm-card mb-4 grid gap-2 md:grid-cols-5">
        <Back to="/admin/promotions" />
        <p className="adm-h md:col-span-5 !mb-0">New code</p>
        <input name="code" placeholder="CODE" className="adm-input uppercase" required />
        <select name="type" className="adm-input"><option value="PERCENT">Percentage off</option><option value="FIXED">Fixed amount (Rs)</option></select>
        <input name="value" placeholder="10 (%), or 1500 (Rs)" className="adm-input" required />
        <label className="text-xs">Starts<input name="startsAt" type="datetime-local" className="adm-input" required /></label>
        <label className="text-xs">Ends<input name="endsAt" type="datetime-local" className="adm-input" required /></label>
        <input name="minSpend" placeholder="Minimum spend Rs (optional)" className="adm-input" />
        <input name="totalLimit" type="number" min={1} placeholder="Total uses (optional)" className="adm-input" />
        <input name="perCustomer" type="number" min={1} placeholder="Per customer (optional)" className="adm-input" />
        <input name="description" placeholder="Description" className="adm-input md:col-span-2" />
        <div className="md:col-span-5"><button className="adm-btn">Create code</button></div>
      </form>
      <div className="adm-card overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>Code</th><th>Discount</th><th>Valid</th><th>Min spend</th><th>Usage</th><th>State</th><th></th></tr></thead>
          <tbody>
            {rows.map((p) => {
              const state = !p.is_active ? ["inactive", "badge-red"] : p.starts_at > now ? ["not started", "badge-gold"] : p.ends_at < now ? ["expired", "badge-red"] : p.total_usage_limit != null && p.used >= p.total_usage_limit ? ["used up", "badge-red"] : ["live", "badge-green"];
              return (
                <tr key={p.id}>
                  <td>{p.code}<span className="block text-xs text-cocoa">{p.description}</span></td>
                  <td>{p.discount_type === "PERCENT" ? `${p.value / 100}%` : formatMoney(p.value, "PKR")}</td>
                  <td className="whitespace-nowrap text-xs">{fmtDate(p.starts_at, false)} – {fmtDate(p.ends_at, false)}</td>
                  <td>{p.min_spend_pkr_minor ? formatMoney(p.min_spend_pkr_minor, "PKR") : "—"}</td>
                  <td>{p.used}{p.total_usage_limit ? ` / ${p.total_usage_limit}` : ""}{p.per_customer_limit ? <span className="block text-xs text-cocoa">{p.per_customer_limit} per customer</span> : null}</td>
                  <td><span className={`badge ${state[1]}`}>{state[0]}</span></td>
                  <td><form action={promoActiveAction}><Back to="/admin/promotions" /><input type="hidden" name="promoId" value={p.id} /><input type="hidden" name="active" value={p.is_active ? "0" : "1"} /><button className="text-xs underline">{p.is_active ? "Deactivate" : "Activate"}</button></form></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
