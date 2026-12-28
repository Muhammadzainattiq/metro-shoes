import { requireStaff } from "@/lib/auth/session";
import { salesReport, salesByCategory, topProducts } from "@/lib/services/reports";
import { formatMoney } from "@/lib/money";
import { PageHead, StatusBadge, fmtDate, type SP } from "@/components/admin/ui";
import { HBars } from "@/components/admin/Charts";

export const metadata = { title: "Reports" };

const day = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => day(new Date(Date.now() - n * 86_400_000));

export default async function ReportsAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : daysAgo(0);
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : daysAgo(30);
  const fromIso = new Date(`${from}T00:00:00`).toISOString();
  const toIso = new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000).toISOString();
  const report = await salesReport(fromIso, toIso);
  const cats = await salesByCategory(fromIso);
  const top = await topProducts(10, fromIso);
  const s = report.summary;
  const pkrShort = (v: number) => `Rs ${Math.round(v / 100).toLocaleString("en-GB")}`;
  const qs = `from=${from}&to=${to}`;
  return (
    <div>
      <PageHead title="Reports" actions={<>
        <a href={`/admin/reports/export?type=sales&${qs}`} className="adm-btn adm-btn-ghost">Sales CSV</a>
        { }
        <a download href="/admin/reports/export?type=reorder" className="adm-btn adm-btn-ghost">Reorder CSV</a>
        { }
        <a download href="/admin/reports/export?type=movements" className="adm-btn adm-btn-ghost">Stock movements CSV</a>
      </>} />
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <label className="text-xs">From<input type="date" name="from" defaultValue={from} className="adm-input" /></label>
        <label className="text-xs">To<input type="date" name="to" defaultValue={to} className="adm-input" /></label>
        <button className="adm-btn">Run report</button>
      </form>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["Orders", s.orders], ["Cancelled", s.cancelled], ["PKR sales", formatMoney(s.pkrSales, "PKR")], ["GBP sales", formatMoney(s.gbpSales, "GBP")], ["Total (PKR equiv.)", formatMoney(s.totalPkrEquivalent, "PKR")],
          ["Sales tax collected", formatMoney(s.taxPkr, "PKR")], ["UK VAT collected", formatMoney(s.vatGbp, "GBP")],
        ].map(([k, v]) => <div key={k as string} className="adm-card"><p className="adm-h !mb-1">{k}</p><p className="text-lg">{v}</p></div>)}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <section className="adm-card"><p className="adm-h">Sales by category</p><HBars rows={cats.map((c) => ({ label: c.category, value: c.total, sub: `${c.units} units` }))} format={pkrShort} /></section>
        <section className="adm-card"><p className="adm-h">Best sellers (units)</p><ol className="space-y-1 text-sm">{top.map((p, i) => <li key={p.product_id} className="flex justify-between"><span><span className="mr-2 text-taupe">{i + 1}</span>{p.product_name} <span className="text-xs text-cocoa">{p.code}</span></span><span>{p.units}</span></li>)}</ol></section>
      </div>
      <section className="adm-card mt-4 overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>Order</th><th>Placed</th><th>Customer</th><th>Payment</th><th className="text-right">Discounts</th><th className="text-right">Delivery</th><th className="text-right">Tax incl.</th><th className="text-right">Total</th><th>Status</th></tr></thead>
          <tbody>{report.rows.map((r) => <tr key={r.order_number}><td>{r.order_number}</td><td>{fmtDate(r.placed_at)}</td><td>{r.customer}</td><td>{r.payment_method}</td><td className="text-right">{formatMoney(r.discounts, r.currency)}</td><td className="text-right">{formatMoney(r.delivery_fee + r.cod_fee, r.currency)}</td><td className="text-right">{formatMoney(r.tax_included, r.currency)}</td><td className="text-right">{formatMoney(r.order_total, r.currency)}</td><td><StatusBadge status={r.status} /></td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
