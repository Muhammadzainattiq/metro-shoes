import { requireStaff } from "@/lib/auth/session";
import { getActiveRate, rateHistory, LIVE_SOURCE_URL } from "@/lib/services/exchange";
import { getSettings } from "@/lib/settings";
import { formatRate, formatMoney, pkrToGbpPrice } from "@/lib/money";
import { fetchRateAction, manualRateAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Exchange rates" };

export default async function RatesAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const s = await getSettings();
  const active = await getActiveRate();
  const history = await rateHistory(40);
  return (
    <div className="max-w-5xl">
      <PageHead title="Exchange rates" sub={<>GBP price = (PKR ÷ rate) × {s.gbpMarginBp / 10000}, rounded half-up · refreshed every {s.rateRefreshHours} h · stored rates usable for {s.rateMaxAgeHours} h · locked {s.rateLockMinutes} min at checkout</>} />
      <Flash sp={sp} />
      <div className="grid gap-4 md:grid-cols-3">
        <section className="adm-card">
          <p className="adm-h">Rate in use</p>
          {active ? (
            <>
              <p className="text-3xl">£1 = Rs {formatRate(active.rate4)}</p>
              <p className="mt-1 text-sm">{active.kind} · {active.status.toLowerCase()} · {active.ageHours.toFixed(1)} h old</p>
              {active.notice && <p className="mt-2 text-sm text-rose">{active.notice}</p>}
              <p className="mt-3 text-xs text-cocoa">Example: Rs 12,000.00 → {formatMoney(pkrToGbpPrice(1_200_000, active.rate4, s.gbpMarginBp), "GBP")}</p>
            </>
          ) : <p className="text-rose">No valid rate. UK checkout is disabled.</p>}
        </section>
        <form action={fetchRateAction} className="adm-card space-y-2">
          <Back to="/admin/rates" />
          <p className="adm-h">Live source</p>
          <p className="break-all text-xs text-cocoa">{LIVE_SOURCE_URL}</p>
          <button className="adm-btn">Fetch live rate now</button>
        </form>
        <form action={manualRateAction} className="adm-card space-y-2">
          <Back to="/admin/rates" />
          <p className="adm-h">Manual rate</p>
          <p className="text-xs text-cocoa">Overrides the live rate until the next refresh. Use 375 to reproduce A16 Example 2.</p>
          <input name="rate" placeholder="375.00" className="adm-input" required />
          <button className="adm-btn adm-btn-ghost">Save manual rate</button>
        </form>
      </div>
      <section className="adm-card mt-4 overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>Fetched</th><th>Rate (Rs per £1)</th><th>Type</th><th>Source</th></tr></thead>
          <tbody>{history.map((r) => <tr key={r.id}><td>{fmtDate(r.fetched_at)}</td><td>{formatRate(r.rate4)}</td><td><span className={`badge ${r.kind === "LIVE" ? "badge-green" : r.kind === "DEMO" ? "badge-red" : "badge-gold"}`}>{r.kind.toLowerCase()}</span></td><td className="text-xs text-cocoa">{r.source}</td></tr>)}</tbody>
        </table>
      </section>
      <p className="mt-3 text-xs text-cocoa">Demonstration rate {s.demoRateEnabled ? `enabled (Rs ${formatRate(s.demoRate4)}) — used only when no live or recent rate exists, and always labelled as a demonstration` : "disabled"}. Change it in Business rules.</p>
    </div>
  );
}
