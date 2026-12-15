"use client";

import { useActionState } from "react";
import { newsletterAction } from "@/app/(shop)/actions";
import type { FormState } from "@/lib/actions";

export function NewsletterForm({ region, dark = false }: { region: string; dark?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(newsletterAction, {});
  if (state.ok) return <p className={`text-lg ${dark ? "text-ivory" : ""}`}>{state.message}</p>;
  return (
    <form action={action} className="w-full">
      <input type="hidden" name="region" value={region} />
      <div className={`flex items-end gap-4 border-b ${dark ? "border-ivory/50" : "border-taupe"}`}>
        <label className="flex-1">
          <span className="sr-only">Email address</span>
          <input name="email" type="email" required placeholder="Your email address" className={`w-full bg-transparent py-3 focus:outline-none ${dark ? "text-ivory placeholder:text-ivory/60" : "placeholder:text-taupe"}`} />
        </label>
        <button disabled={pending} className={`cursor-pointer pb-3 text-[0.7rem] uppercase tracking-[0.26em] ${dark ? "text-ivory" : ""}`}>{pending ? "…" : "Subscribe"}</button>
      </div>
      {state.error && <p className="err mt-2">{state.error}</p>}
      <p className={`mt-3 text-xs ${dark ? "text-ivory/60" : "text-cocoa"}`}>You can unsubscribe at any time. See our privacy notice.</p>
    </form>
  );
}
