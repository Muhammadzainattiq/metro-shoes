import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/money";

export const metadata = { title: "Delivery & Returns" };

export default async function DeliveryPage() {
  const s = await getSettings();
  const band = (bands: { belowMinor: number; feeMinor: number }[], cur: "PKR" | "GBP") => {
    const sorted = [...bands].sort((a, b) => a.belowMinor - b.belowMinor);
    return sorted.map((b, i) => (
      <tr key={b.belowMinor}><td className="py-2.5">{i === 0 ? `Under ${formatMoney(b.belowMinor, cur)}` : `${formatMoney(sorted[i - 1].belowMinor, cur)} – under ${formatMoney(b.belowMinor, cur)}`}</td><td>{formatMoney(b.feeMinor, cur)}</td></tr>
    )).concat(<tr key="free"><td className="py-2.5">{formatMoney(sorted[sorted.length - 1].belowMinor, cur)} and above</td><td>Complimentary</td></tr>);
  };
  return (
    <section className="container-lux max-w-3xl space-y-14 py-16">
      <div>
        <p className="eyebrow">Customer Care</p>
        <h1 className="display mt-3">Delivery &amp; Returns</h1>
      </div>
      <div className="grid gap-10 md:grid-cols-2">
        <div>
          <h2 className="label mb-4">Pakistan (PKR)</h2>
          <table className="w-full text-left"><tbody className="divide-y divide-sand">{band(s.deliveryBandsPk, "PKR")}</tbody></table>
          <p className="note mt-3">Cash on delivery: {formatMoney(s.codFeePkr, "PKR")} fee, orders up to {formatMoney(s.codMaxOrderPkr, "PKR")}. Bank transfers must be received within {s.bankTransferHours} hours. Prices include {s.taxRatePkBp / 100}% sales tax.</p>
        </div>
        <div>
          <h2 className="label mb-4">United Kingdom (GBP)</h2>
          <table className="w-full text-left"><tbody className="divide-y divide-sand">{band(s.deliveryBandsUk, "GBP")}</tbody></table>
          <p className="note mt-3">Card payment only. Prices include {s.taxRateUkBp / 100}% VAT and are converted from our PKR prices at a daily exchange rate.</p>
        </div>
      </div>
      <div className="space-y-4 text-cocoa">
        <h2 className="text-2xl text-espresso">Order confirmation</h2>
        <p>Every order is confirmed by our team before it is prepared — cash-on-delivery and bank-transfer orders by telephone. Orders that cannot be confirmed within {s.confirmHoursStandard} hours ({s.confirmHoursBankTransfer} hours for bank transfer) are cancelled automatically and any payment is refunded.</p>
        <h2 className="pt-6 text-2xl text-espresso">Returns</h2>
        <ul className="list-inside list-disc space-y-2 marker:text-champagne">
          <li>Return within {s.returnWindowDays} days of delivery. Items must be unworn and in their original packaging.</li>
          <li>Full-price items are refunded to the original payment method.</li>
          <li>Sale items can be exchanged or refunded as store credit only.</li>
          <li>Delivery charges are refunded only if an item is faulty or we sent the wrong item.</li>
          <li>For hygiene reasons, earrings and other pierced jewellery cannot be returned.</li>
          <li>Items returned worn or damaged cannot be refunded. Request a return from My Account → Orders.</li>
        </ul>
      </div>
    </section>
  );
}
