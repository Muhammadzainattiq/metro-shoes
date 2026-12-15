import Link from "next/link";
import { requireCustomer } from "@/lib/auth/session";
import { customerLoyalty } from "@/lib/services/loyalty";
import { storeCreditBalance } from "@/lib/services/returns";
import { listOrders, CUSTOMER_MESSAGE } from "@/lib/services/orders";
import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/money";
import { ProfileForm, PasswordForm } from "@/components/shop/forms/AccountForms";
import { ResendVerification } from "@/components/shop/forms/AuthForms";

export const metadata = { title: "My Account" };

const TIER = { BRONZE: "Bronze", SILVER: "Silver", GOLD: "Gold" } as const;

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const c = await requireCustomer();
  const sp = await searchParams;
  const s = getSettings();
  const loyalty = customerLoyalty(c.id);
  const credit = storeCreditBalance(c.id);
  const recent = listOrders({ customerId: c.id, limit: 3 });
  const full = (await import("@/lib/db")).db().prepare("SELECT mobile, region FROM customers WHERE id = ?").get(c.id) as { mobile: string; region: string };

  return (
    <div className="space-y-14">
      {sp.welcome && <p className="notice notice-ok">Welcome to Metro Shoes. We have emailed you a link to verify your address.</p>}
      {!c.email_verified_at && (
        <div className="notice notice-error">
          Your email address is not yet verified — you need to verify it before placing your first order. <ResendVerification />
          {s.demoMailboxEnabled && <> · <Link href="/demo-mailbox" className="underline underline-offset-4">Open demo mailbox</Link></>}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <div className="bg-espresso p-7 text-ivory">
          <p className="eyebrow !text-champagne">Loyalty tier</p>
          <p className="mt-3 text-3xl">{TIER[loyalty.tier]}</p>
          <p className="mt-2 text-sm text-ivory/70">{loyalty.bp ? `${loyalty.bp / 100}% off full-price items` : "Spend more to unlock rewards"}</p>
          <p className="mt-4 text-xs text-ivory/60">
            12-month spend {formatMoney(loyalty.spendPkr, "PKR")}
            {loyalty.nextTier && <> · {formatMoney(loyalty.nextTier.needPkr, "PKR")} to {TIER[loyalty.nextTier.tier]}</>}
          </p>
        </div>
        <div className="bg-porcelain p-7">
          <p className="eyebrow">Store credit</p>
          <p className="mt-3 text-3xl">{credit.length ? credit.map((cr) => formatMoney(cr.amount, cr.currency)).join(" · ") : formatMoney(0, "PKR")}</p>
          <p className="mt-2 text-sm text-cocoa">Issued for returned sale items. Please mention it when our team calls to confirm your next order.</p>
        </div>
        <div className="bg-porcelain p-7">
          <p className="eyebrow">Email</p>
          <p className="mt-3 break-all text-lg">{c.email}</p>
          <p className={`mt-2 text-sm ${c.email_verified_at ? "text-sage" : "text-rose"}`}>{c.email_verified_at ? "Verified" : "Not verified"}</p>
        </div>
      </div>

      <section>
        <div className="mb-6 flex items-baseline justify-between"><h2 className="text-2xl">Recent orders</h2><Link href="/account/orders" className="text-[0.7rem] uppercase tracking-[0.22em] underline underline-offset-4">All orders</Link></div>
        {recent.length === 0 ? <p className="note">You have not placed any orders yet.</p> : (
          <ul className="divide-y divide-sand border-y hairline">
            {recent.map((o) => (
              <li key={o.id}><Link href={`/account/orders/${o.order_number}`} className="flex flex-wrap justify-between gap-4 py-4 hover:text-gold"><span>{o.order_number}</span><span className="text-cocoa">{CUSTOMER_MESSAGE[o.status]}</span><span>{formatMoney(o.order_total, o.currency)}</span></Link></li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-6 text-2xl">Personal details</h2>
        <ProfileForm fullName={c.full_name} email={c.email} mobile={full.mobile} region={full.region} />
      </section>
      <section>
        <h2 className="mb-6 text-2xl">Password</h2>
        <PasswordForm />
      </section>
    </div>
  );
}
