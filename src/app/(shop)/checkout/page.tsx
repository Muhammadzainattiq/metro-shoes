import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { requireCustomer } from "@/lib/auth/session";
import { listAddresses } from "@/lib/services/accounts";
import { reconcileCart } from "@/lib/services/cart";
import { buildQuote } from "@/lib/services/checkout";
import { ensureLock, type ActiveRate, type RateLock } from "@/lib/services/exchange";
import { customerLoyalty } from "@/lib/services/loyalty";
import { getSettings } from "@/lib/settings";
import { formatMoney, formatRate } from "@/lib/money";
import type { PaymentMethod } from "@/lib/pricing";
import { QuoteSummary } from "@/components/shop/QuoteSummary";
import { AutoForm } from "@/components/shop/AutoForm";
import { PlaceOrderForm } from "@/components/shop/forms/PlaceOrderForm";
import { ResendVerification } from "@/components/shop/forms/AuthForms";

export const metadata = { title: "Checkout" };

const PAY_LABEL: Record<PaymentMethod, { title: string; text: string }> = {
  CARD: { title: "Credit or debit card", text: "Visa or Mastercard (sandbox)" },
  COD: { title: "Cash on delivery", text: "Pay the courier in cash — Pakistan only" },
  BANK_TRANSFER: { title: "Bank transfer", text: "Transfer within 48 hours — Pakistan only" },
};

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ address?: string; pay?: string; promo?: string }> }) {
  const customer = await requireCustomer("/checkout");
  const sp = await searchParams;
  const s = getSettings();
  const addresses = listAddresses(customer.id);
  const { lines, notices } = reconcileCart({ customerId: customer.id });
  if (lines.length === 0 && notices.length === 0) redirect("/bag");

  const address = addresses.find((a) => String(a.id) === sp.address) ?? addresses.find((a) => a.is_default) ?? addresses[0];
  const country = address?.country ?? customer.region;
  const currency = country === "UK" ? "GBP" : "PKR";

  let lockInfo: { lock: RateLock; rate: ActiveRate } | null = null;
  if (currency === "GBP") lockInfo = await ensureLock(customer.id);

  const allowed: PaymentMethod[] = country === "PK" ? ["CARD", "COD", "BANK_TRANSFER"] : ["CARD"];
  const pay = (allowed as string[]).includes(sp.pay ?? "") ? (sp.pay as PaymentMethod) : "CARD";
  const promo = (sp.promo ?? "").trim().toUpperCase().slice(0, 30);
  const q = buildQuote({ customerId: customer.id, country, paymentMethod: pay, promoCode: promo || null, lock: lockInfo?.lock ?? null, lines });
  const loyalty = customerLoyalty(customer.id);
  const m = (v: number) => formatMoney(v, currency);

  const blocker = !customer.email_verified_at
    ? "Please verify your email address before placing your first order."
    : !address
      ? "Add a delivery address to continue."
      : q.error ?? (notices.length ? "Your bag changed — please review the updates above." : null);

  return (
    <section className="container-lux py-14">
      <p className="eyebrow">Secure Checkout</p>
      <h1 className="display mt-3">Checkout</h1>

      <div className="mt-8 space-y-3">
        {!customer.email_verified_at && (
          <div className="notice notice-error">
            Please verify your email address ({customer.email}) before placing your first order. <ResendVerification />
            {s.demoMailboxEnabled && <> · <Link href="/demo-mailbox" className="underline underline-offset-4">Open demo mailbox</Link></>}
          </div>
        )}
        {notices.map((n, i) => <p key={i} className="notice notice-error">{n.message}</p>)}
      </div>

      <div className="mt-10 grid gap-14 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-12">
          <AutoForm action="/checkout" className="space-y-12">
            <input type="hidden" name="promo" value={promo} />
            <fieldset>
              <legend className="mb-5 flex w-full items-baseline justify-between">
                <span className="text-2xl">1. Delivery address</span>
                <Link href="/account/addresses?new=1&next=/checkout" className="text-[0.7rem] uppercase tracking-[0.22em] underline underline-offset-4">Add new</Link>
              </legend>
              {addresses.length === 0 ? (
                <p className="note">You have no saved addresses yet. <Link href="/account/addresses?new=1&next=/checkout" className="underline">Add one now</Link>.</p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {addresses.map((a) => (
                    <label key={a.id} className={`block cursor-pointer border p-5 transition ${a.id === address?.id ? "border-espresso" : "hairline hover:border-taupe"}`}>
                      <input type="radio" name="address" value={a.id} defaultChecked={a.id === address?.id} className="sr-only" />
                      <span className="label">{a.label}{a.is_default ? " · Default" : ""}</span>
                      <span className="mt-2 block">{a.recipient_name}</span>
                      <span className="block text-sm text-cocoa">{a.line1}{a.line2 ? `, ${a.line2}` : ""}</span>
                      <span className="block text-sm text-cocoa">{a.city}{a.province ? `, ${a.province}` : ""}{a.postcode ? ` ${a.postcode}` : ""} · {a.country === "PK" ? "Pakistan" : "United Kingdom"}</span>
                      <span className="block text-sm text-cocoa">{a.mobile}</span>
                    </label>
                  ))}
                </div>
              )}
              {address && <p className="note mt-4">Orders to {country === "PK" ? "Pakistan are charged in PKR" : "the United Kingdom are charged in GBP"}.</p>}
            </fieldset>

            <fieldset>
              <legend className="mb-5 text-2xl">2. Payment method</legend>
              <div className="space-y-3">
                {(["CARD", "COD", "BANK_TRANSFER"] as PaymentMethod[]).map((p) => {
                  const ok = allowed.includes(p);
                  return (
                    <label key={p} className={`flex items-center justify-between gap-4 border p-5 transition ${!ok ? "cursor-not-allowed opacity-45" : "cursor-pointer"} ${p === pay ? "border-espresso" : "hairline"}`}>
                      <span className="flex items-center gap-4">
                        <input type="radio" name="pay" value={p} defaultChecked={p === pay} disabled={!ok} className="accent-espresso" />
                        <span><span className="block">{PAY_LABEL[p].title}</span><span className="block text-sm text-cocoa">{ok ? PAY_LABEL[p].text : "Not available for UK delivery"}</span></span>
                      </span>
                      {p === "COD" && ok && <span className="text-sm text-cocoa">+ {formatMoney(s.codFeePkr, "PKR")} · max {formatMoney(s.codMaxOrderPkr, "PKR")}</span>}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </AutoForm>

          <AutoForm action="/checkout" className="space-y-3">
            <input type="hidden" name="address" value={address?.id ?? ""} />
            <input type="hidden" name="pay" value={pay} />
            <p className="text-2xl">3. Promotional code</p>
            <div className="flex items-end gap-4">
              <label className="flex-1">
                <span className="sr-only">Promotional code</span>
                <input name="promo" defaultValue={promo} placeholder="Enter code" className="field uppercase" />
              </label>
              <button className="btn btn-ghost !py-3">Apply</button>
            </div>
            {promo && q.promoError && <p className="err">{q.promoError}</p>}
            {promo && !q.promoError && q.quote && q.quote.promoDiscount > 0 && <p className="text-sm text-sage">{promo} applied — you save {m(q.quote.promoDiscount)}.</p>}
            <p className="text-xs text-cocoa">Codes apply to full-price items only and are combined after sale, bundle and loyalty savings (total discounts are capped at 30%).</p>
          </AutoForm>

          <div>
            <p className="mb-5 text-2xl">4. Review &amp; pay</p>
            {address && q.quote ? (
              <PlaceOrderForm
                addressId={address.id}
                paymentMethod={pay}
                promoCode={promo && !q.promoError ? promo : ""}
                totalLabel={m(q.quote.orderTotal)}
                disabled={blocker}
                bankDetails={s.bankAccountDetails}
                bankHours={s.bankTransferHours}
                lockExpiresAt={lockInfo?.lock.expires_at ?? null}
              />
            ) : (
              <p className="notice notice-error">{blocker ?? "Unable to price your order."}</p>
            )}
          </div>
        </div>

        <aside className="h-fit space-y-6 bg-porcelain p-8 lg:sticky lg:top-40">
          <h2 className="text-2xl">Your order</h2>
          <ul className="space-y-4">
            {lines.map((l) => {
              const p = q.quote?.lines.find((x) => x.key === l.variantId);
              return (
                <li key={l.itemId} className="grid grid-cols-[56px_1fr_auto] items-center gap-4">
                  <div className="relative aspect-[4/5] bg-sand">{l.image && <Image src={l.image} alt="" fill sizes="56px" className="object-cover" />}</div>
                  <div><p className="leading-tight">{l.productName}</p><p className="text-xs text-cocoa">{l.colour}{l.sizeLabel ? ` · ${l.sizeLabel}` : ""} · Qty {l.quantity}</p></div>
                  <p className="text-sm">{p ? m(p.lineTotal) : ""}</p>
                </li>
              );
            })}
          </ul>
          <hr className="rule" />
          {q.quote && <QuoteSummary quote={q.quote} />}
          <p className="text-sm text-cocoa">Loyalty tier: {loyalty.tier.charAt(0) + loyalty.tier.slice(1).toLowerCase()}{loyalty.bp ? ` (${loyalty.bp / 100}% off full-price items)` : ""}</p>
          {lockInfo && (
            <p className="text-sm text-cocoa">
              Exchange rate £1 = Rs {formatRate(lockInfo.lock.rate4)}, locked until {new Date(lockInfo.lock.expires_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.
              {lockInfo.rate.kind === "DEMO" && <span className="block text-rose">Demonstration rate — not a live market rate.</span>}
            </p>
          )}
          {currency === "GBP" && !lockInfo && <p className="notice notice-error">UK checkout is unavailable because no valid exchange rate is available.</p>}
        </aside>
      </div>
    </section>
  );
}
