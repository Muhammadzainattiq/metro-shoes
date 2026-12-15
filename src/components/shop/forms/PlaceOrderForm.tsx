"use client";

import { useActionState, useEffect, useState } from "react";
import { placeOrderAction } from "@/app/(shop)/checkout/actions";
import type { FormState } from "@/lib/actions";
import { Field } from "@/components/shop/Field";

export function PlaceOrderForm({
  addressId, paymentMethod, promoCode, totalLabel, disabled, bankDetails, bankHours, lockExpiresAt,
}: {
  addressId: number; paymentMethod: string; promoCode: string; totalLabel: string; disabled: string | null; bankDetails: string; bankHours: number; lockExpiresAt: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(placeOrderAction, {});
  const f = state.fields ?? {};
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!lockExpiresAt) return;
    const tick = () => setLeft(Math.max(0, Math.floor((new Date(lockExpiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [lockExpiresAt]);
  const expired = left === 0;

  return (
    <form action={action} className="space-y-7">
      <input type="hidden" name="addressId" value={addressId} />
      <input type="hidden" name="paymentMethod" value={paymentMethod} />
      <input type="hidden" name="promoCode" value={promoCode} />

      {paymentMethod === "CARD" && (
        <div className="space-y-6 border hairline p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="label">Card details</p>
            <span className="tag !bg-sand">Sandbox — no real payment is taken</span>
          </div>
          <Field label="Name on card" name="cardName" required autoComplete="cc-name" defaultValue={state.values?.cardName} error={f.cardName} />
          <Field label="Card number" name="cardNumber" required autoComplete="cc-number" placeholder="4242 4242 4242 4242" error={f.cardNumber} />
          <div className="grid grid-cols-2 gap-6">
            <Field label="Expiry (MM/YY)" name="cardExpiry" required autoComplete="cc-exp" placeholder="12/28" error={f.cardExpiry} />
            <Field label="Security code" name="cardCvc" required autoComplete="cc-csc" placeholder="123" error={f.cardCvc} />
          </div>
          <p className="text-xs text-cocoa">
            Test cards: 4242 4242 4242 4242 or 5555 5555 5555 4444 succeed; 4000 0000 0000 0002 is declined. Only a payment token and the last four digits are stored.
          </p>
        </div>
      )}
      {paymentMethod === "BANK_TRANSFER" && (
        <div className="notice">
          After you place your order, transfer the total within {bankHours} hours quoting your order number. Unpaid orders are cancelled automatically.
          <span className="mt-2 block text-sm text-cocoa">{bankDetails}</span>
        </div>
      )}
      {paymentMethod === "COD" && <p className="notice">Please have the exact amount ready in cash. A cash-on-delivery fee applies and is shown in your summary.</p>}

      <Field label="Delivery note (optional)" name="note" defaultValue={state.values?.note} hint="E.g. landmark or preferred delivery time." />

      {state.error && (
        <div className="notice notice-error" role="alert">
          {state.error}
          {state.notices && state.notices.length > 0 && (
            <ul className="mt-2 list-inside list-disc text-sm">{state.notices.map((n, i) => <li key={i}>{n.message}</li>)}</ul>
          )}
        </div>
      )}

      {lockExpiresAt && left !== null && (
        <p className={`text-sm ${expired ? "text-rose" : "text-cocoa"}`}>
          {expired ? "Your exchange-rate lock has expired — refresh this page to lock the current rate." : `Exchange rate locked for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}
        </p>
      )}

      <button className="btn w-full" disabled={pending || !!disabled || expired}>
        {pending ? "Placing your order…" : `Place order · ${totalLabel}`}
      </button>
      {disabled && <p className="err">{disabled}</p>}
      <p className="text-xs text-cocoa">By placing your order you agree to our delivery and returns terms. Our team will contact you to confirm your order before it is prepared.</p>
    </form>
  );
}
