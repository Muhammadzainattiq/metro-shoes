import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { dashboardMetrics } from "@/lib/services/reports";
import { lastJobRun } from "@/lib/services/jobs";
import { alerts } from "@/lib/services/admin";
import { getActiveRate } from "@/lib/services/exchange";
import { formatMoney, formatRate } from "@/lib/money";
import { markAlertsReadAction, runJobsAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, Stat, StatusBadge, fmtDate, type SP } from "@/components/admin/ui";
import { DailyBars, HBars } from "@/components/admin/Charts";
import { AutoRefresh } from "@/components/admin/AutoRefresh";

export const metadata = { title: "Dashboard" };

const ALERT_TONE: Record<string, string> = { NEW_ORDER: "badge-gold", LOW_STOCK: "badge-red", AUTO_CANCELLED: "badge-red", PAYMENT: "badge-green", RETURN: "badge-blue", SYSTEM_ERROR: "badge-red" };

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const m = await dashboardMetrics();
  const job = await lastJobRun();
  const rate = await getActiveRate();
  const feed = await alerts(25);
  const pkr = (v: number) => formatMoney(v, "PKR");
  const pkrShort = (v: number) => `Rs ${Math.round(v / 100).toLocaleString("en-GB")}`;
  const count = (s: string) => m.byStatus.find((b) => b.status === s)?.count ?? 0;

  return (
    <div>
      <AutoRefresh />
      <PageHead
        title={`Good ${new Date().getHours() < 12 ? "morning" : "afternoon"}, ${staff.full_name.split(" ")[0]}`}
        sub={<>Sales figures in PKR (GBP orders converted at their order rate). {job ? `Scheduler last ran ${fmtDate(job.last_run_at)}.` : "Scheduler has not run yet."}</>}
        actions={<form action={runJobsAction}><Back to="/admin" /><button className="adm-btn adm-btn-ghost">Run scheduled jobs now</button></form>}
      />
      {sp.denied && <p className="mb-4 border-l-2 border-rose bg-[#f7e9e5] px-4 py-2.5 text-[#8b3b2e]">Your role does not have access to that page.</p>}
      <Flash sp={sp} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Total orders" value={m.totalOrders} href="/admin/orders" />
        <Stat label="Awaiting confirmation" value={count("AWAITING_CONFIRMATION")} sub="Contact customers" href="/admin/orders?status=AWAITING_CONFIRMATION" />
        <Stat label="To pick & pack" value={count("CONFIRMED") + count("PICKING_PACKING")} href="/admin/orders?status=CONFIRMED" />
        <Stat label="In transit" value={count("DISPATCHED") + count("OUT_FOR_DELIVERY")} href="/admin/orders?status=DISPATCHED" />
        <Stat label="Sales today" value={pkrShort(m.todaySales)} sub={`7 days: ${pkrShort(m.weekSales)}`} />
        <Stat label="Total sales" value={pkrShort(m.totalSales)} sub={`${m.confirmedPct}% confirmed · ${m.cancelledPct}% cancelled`} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <section className="adm-card">
          <p className="adm-h">Sales per day · last 14 days</p>
          <DailyBars data={m.daily} format={pkrShort} />
        </section>
        <section className="adm-card">
          <div className="flex items-baseline justify-between">
            <p className="adm-h">Alerts</p>
            <form action={markAlertsReadAction}><Back to="/admin" /><button className="cursor-pointer text-xs underline">Mark all read</button></form>
          </div>
          <ul className="max-h-[260px] space-y-2 overflow-y-auto pr-1 text-sm">
            {feed.length === 0 && <li className="text-cocoa">No alerts.</li>}
            {feed.map((a) => (
              <li key={a.id} className={`flex gap-2 ${a.is_read ? "opacity-55" : ""}`}>
                <span className={`badge h-fit ${ALERT_TONE[a.type] ?? ""}`}>{a.type.replace("_", " ").toLowerCase()}</span>
                <span className="flex-1">
                  {a.order_number ? <Link href={`/admin/orders/${a.order_number}`} className="hover:underline">{a.message}</Link> : a.message}
                  <span className="block text-xs text-cocoa">{fmtDate(a.created_at)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <section className="adm-card xl:col-span-2">
          <p className="adm-h">Awaiting confirmation · soonest deadline first</p>
          {m.awaiting.length === 0 ? <p className="text-sm text-cocoa">Nothing waiting.</p> : (
            <div className="overflow-x-auto">
              <table className="adm-table">
                <thead><tr><th>Order</th><th>Customer</th><th>Payment</th><th className="text-right">Total</th><th>Auto-cancels</th></tr></thead>
                <tbody>
                  {m.awaiting.map((o) => (
                    <tr key={o.id}>
                      <td><Link href={`/admin/orders/${o.order_number}`} className="underline">{o.order_number}</Link></td>
                      <td>{o.customer_name}</td>
                      <td>{o.payment_method.replace("_", " ")}</td>
                      <td className="text-right">{formatMoney(o.order_total, o.currency)}</td>
                      <td><span className={`badge ${o.minutesLeft < 180 ? "badge-red" : "badge-gold"}`}>{o.minutesLeft > 0 ? `in ${Math.floor(o.minutesLeft / 60)}h ${o.minutesLeft % 60}m` : "overdue"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="adm-card">
          <p className="adm-h">Exchange rate</p>
          {rate ? (
            <>
              <p className="text-2xl">£1 = Rs {formatRate(rate.rate4)}</p>
              <p className="mt-1 text-xs text-cocoa">{rate.kind} · {rate.status.toLowerCase()} · fetched {fmtDate(rate.fetched_at)}</p>
              {rate.notice && <p className="mt-2 text-xs text-rose">{rate.notice}</p>}
            </>
          ) : <p className="text-sm text-rose">No valid rate — UK checkout is disabled.</p>}
          <Link href="/admin/rates" className="mt-3 inline-block text-xs underline">Manage rates</Link>
        </section>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <section className="adm-card">
          <p className="adm-h">Sales by category</p>
          <HBars rows={m.salesByCategory.map((c) => ({ label: c.category.charAt(0).toUpperCase() + c.category.slice(1), value: c.total, sub: `${c.units} units` }))} format={pkrShort} />
        </section>
        <section className="adm-card">
          <p className="adm-h">Top products (units)</p>
          <ol className="space-y-1.5 text-sm">
            {m.topProducts.map((p, i) => <li key={p.product_id} className="flex justify-between gap-2"><span><span className="mr-2 text-taupe">{i + 1}</span>{p.product_name}</span><span>{p.units}</span></li>)}
          </ol>
        </section>
        <section className="adm-card">
          <p className="adm-h">Low stock</p>
          {m.lowStock.length === 0 ? <p className="text-sm text-cocoa">All SKUs above threshold.</p> : (
            <ul className="space-y-1.5 text-sm">
              {m.lowStock.map((r) => <li key={r.variantId} className="flex justify-between gap-2"><span>{r.sku}</span><span className={r.available === 0 ? "text-rose" : "text-gold"}>{r.available === 0 ? "Out of stock" : `${r.available} left`}</span></li>)}
            </ul>
          )}
          <Link href="/admin/inventory?low=1" className="mt-3 inline-block text-xs underline">Reorder report</Link>
        </section>
      </div>

      <section className="adm-card mt-4">
        <p className="adm-h">Average time in each stage</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          {m.stageDurations.map((s) => (
            <div key={s.status}><StatusBadge status={s.status} /><p className="mt-1 text-lg">{s.hours == null ? "—" : `${s.hours} h`}</p><p className="text-xs text-cocoa">{s.samples} orders</p></div>
          ))}
        </div>
        <p className="mt-3 text-xs text-cocoa">Status counts: {m.byStatus.filter((b) => b.count).map((b) => `${b.label} ${b.count}`).join(" · ")}. Total sales {pkr(m.totalSales)}.</p>
      </section>
    </div>
  );
}
