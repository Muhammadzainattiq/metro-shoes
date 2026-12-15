"use client";

import { useActionState, useState } from "react";
import { addressAction, cancelOrderAction, passwordAction, profileAction, returnAction } from "@/app/(shop)/account/actions";
import type { FormState } from "@/lib/actions";
import { Field } from "@/components/shop/Field";

function Status({ state }: { state: FormState }) {
  if (state.ok && state.message) return <p key={state.stamp} className="notice notice-ok animate-fade-up">{state.message}</p>;
  if (state.error) return <p key={state.stamp} className="notice notice-error animate-fade-up" role="alert">{state.error}</p>;
  return null;
}

export function ProfileForm({ fullName, mobile, region, email }: { fullName: string; mobile: string; region: string; email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(profileAction, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="grid gap-6 md:grid-cols-2">
      <div className="md:col-span-2"><Status state={state} /></div>
      <Field label="Full name" name="fullName" defaultValue={fullName} required error={f.fullName} />
      <Field label="Email address" name="email"><input id="f-email" value={email} disabled className="field text-cocoa" /></Field>
      <Field label="Country" name="region">
        <select id="f-region" name="region" defaultValue={region} className="field"><option value="PK">Pakistan</option><option value="UK">United Kingdom</option></select>
      </Field>
      <Field label="Mobile number" name="mobile" type="tel" defaultValue={mobile} required error={f.mobile} />
      <div><button className="btn" disabled={pending}>{pending ? "Saving…" : "Save details"}</button></div>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(passwordAction, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="grid gap-6 md:grid-cols-3">
      <div className="md:col-span-3"><Status state={state} /></div>
      <Field label="Current password" name="currentPassword" type="password" required autoComplete="current-password" />
      <Field label="New password" name="newPassword" type="password" required autoComplete="new-password" error={f.newPassword} />
      <Field label="Confirm new password" name="confirmPassword" type="password" required autoComplete="new-password" error={f.confirmPassword} />
      <div><button className="btn btn-ghost" disabled={pending}>{pending ? "Saving…" : "Change password"}</button></div>
    </form>
  );
}

export interface AddressValues { id?: number; label: string; recipientName: string; mobile: string; line1: string; line2: string; city: string; province: string; postcode: string; country: "PK" | "UK"; isDefault?: boolean }

export function AddressForm({ initial, provinces, next }: { initial: AddressValues; provinces: readonly string[]; next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addressAction, {});
  const v = { ...initial, ...(state.values ?? {}) } as AddressValues;
  const [country, setCountry] = useState<"PK" | "UK">(v.country);
  const f = state.fields ?? {};
  return (
    <form action={action} className="grid gap-6 md:grid-cols-2" noValidate>
      {initial.id && <input type="hidden" name="addressId" value={initial.id} />}
      {next && <input type="hidden" name="next" value={next} />}
      <div className="md:col-span-2"><Status state={state} /></div>
      <Field label="Country" name="country">
        <select id="f-country" name="country" value={country} onChange={(e) => setCountry(e.target.value as "PK" | "UK")} className="field">
          <option value="PK">Pakistan</option><option value="UK">United Kingdom</option>
        </select>
      </Field>
      <Field label="Label" name="label" defaultValue={v.label} placeholder="Home, Office…" />
      <Field label="Recipient name" name="recipientName" defaultValue={v.recipientName} required error={f.recipientName} />
      <Field label="Mobile number" name="mobile" type="tel" defaultValue={v.mobile} required error={f.mobile} hint={country === "PK" ? "+92 3XX XXXXXXX" : "+44 7XXX XXXXXX"} />
      <Field label="Address line 1" name="line1" defaultValue={v.line1} required error={f.line1} className="md:col-span-2" />
      <Field label="Address line 2" name="line2" defaultValue={v.line2} className="md:col-span-2" />
      <Field label="Town / city" name="city" defaultValue={v.city} required error={f.city} />
      {country === "PK" ? (
        <Field label="Province" name="province" required error={f.province}>
          <select id="f-province" name="province" defaultValue={v.province} className="field">
            <option value="">Choose a province</option>
            {provinces.map((p) => <option key={p}>{p}</option>)}
          </select>
        </Field>
      ) : (
        <Field label="Postcode" name="postcode" defaultValue={v.postcode} required error={f.postcode} placeholder="SW1A 1AA" />
      )}
      <label className="flex items-center gap-3 text-sm md:col-span-2"><input type="checkbox" name="makeDefault" defaultChecked={v.isDefault} className="accent-espresso" /> Use as my default delivery address</label>
      <div><button className="btn" disabled={pending}>{pending ? "Saving…" : "Save address"}</button></div>
    </form>
  );
}

export function CancelOrderForm({ orderNumber }: { orderNumber: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(cancelOrderAction, {});
  const [open, setOpen] = useState(false);
  if (state.ok) return <Status state={state} />;
  return open ? (
    <form action={action} className="space-y-4 border hairline p-6">
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <Status state={state} />
      <Field label="Reason (optional)" name="reason" />
      <div className="flex gap-4">
        <button className="btn" disabled={pending}>{pending ? "Cancelling…" : "Confirm cancellation"}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Keep order</button>
      </div>
    </form>
  ) : (
    <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost">Cancel order</button>
  );
}

export interface ReturnableItem { id: number; name: string; detail: string; max: number; isSale: boolean; returnable: boolean }

export function ReturnForm({ orderNumber, items, reasons, windowEnds }: { orderNumber: string; items: ReturnableItem[]; reasons: [string, string][]; windowEnds: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(returnAction, {});
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<number, number>>({});
  const saleChosen = items.some((i) => i.isSale && (qty[i.id] ?? 0) > 0);
  if (state.ok) return <Status state={state} />;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost">Request a return</button>;
  return (
    <form action={action} className="space-y-6 border hairline p-6">
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <p className="text-xl">Request a return</p>
      <p className="note">Returns are accepted until {windowEnds} for unworn items in their original packaging.</p>
      <Status state={state} />
      <ul className="divide-y divide-sand">
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-4 py-3">
            <span>{i.name} <span className="block text-sm text-cocoa">{i.detail}{i.isSale ? " · Sale item" : ""}</span></span>
            {i.returnable && i.max > 0 ? (
              <select name={`qty-${i.id}`} value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Number(e.target.value) })} className="field !w-20" aria-label={`Quantity of ${i.name} to return`}>
                {Array.from({ length: i.max + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
              </select>
            ) : (
              <span className="text-sm text-taupe">{i.returnable ? "Already returned" : "Not returnable (hygiene)"}</span>
            )}
          </li>
        ))}
      </ul>
      <Field label="Reason" name="reason" required>
        <select id="f-reason" name="reason" className="field" defaultValue="">
          <option value="" disabled>Choose a reason</option>
          {reasons.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Field>
      <Field label="Tell us more" name="details" required />
      {saleChosen && (
        <fieldset>
          <legend className="label mb-3">Sale items — choose one</legend>
          <label className="mr-6 inline-flex items-center gap-2"><input type="radio" name="salePreference" value="EXCHANGE" className="accent-espresso" /> Exchange</label>
          <label className="inline-flex items-center gap-2"><input type="radio" name="salePreference" value="STORE_CREDIT" className="accent-espresso" /> Store credit</label>
        </fieldset>
      )}
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="confirm" className="mt-1 accent-espresso" /> I confirm the items are unworn and in their original packaging.</label>
      <p className="text-xs text-cocoa">Delivery charges are refunded only if an item is faulty or we sent the wrong item.</p>
      <div className="flex gap-4">
        <button className="btn" disabled={pending}>{pending ? "Sending…" : "Submit return request"}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Close</button>
      </div>
    </form>
  );
}
