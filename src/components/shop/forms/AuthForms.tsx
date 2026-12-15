"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPasswordAction, loginAction, registerAction, resetPasswordAction, resendVerificationAction } from "@/app/(shop)/actions";
import type { FormState } from "@/lib/actions";
import { Field } from "@/components/shop/Field";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-7">
      <input type="hidden" name="next" value={next} />
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
      <Field label="Email address" name="email" type="email" required autoComplete="email" defaultValue={state.values?.email} />
      <Field label="Password" name="password" type="password" required autoComplete="current-password" />
      <div className="flex items-center justify-between">
        <Link href="/forgot-password" className="text-sm underline underline-offset-4">Forgotten your password?</Link>
      </div>
      <button className="btn w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      <p className="note text-center">New to Metro Shoes? <Link href={`/register${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`} className="underline underline-offset-4">Create an account</Link></p>
    </form>
  );
}

export function RegisterForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(registerAction, {});
  const f = state.fields ?? {};
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-6" noValidate>
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
      <Field label="Full name" name="fullName" required autoComplete="name" defaultValue={v.fullName} error={f.fullName} />
      <Field label="Email address" name="email" type="email" required autoComplete="email" defaultValue={v.email} error={f.email} />
      <Field label="Country" name="region" error={f.region} required>
        <select id="f-region" name="region" defaultValue={v.region || "PK"} className="field">
          <option value="PK">Pakistan (PKR)</option>
          <option value="UK">United Kingdom (GBP)</option>
        </select>
      </Field>
      <Field label="Mobile number" name="mobile" type="tel" required autoComplete="tel" defaultValue={v.mobile} error={f.mobile} hint="Pakistan: +92 3XX XXXXXXX · UK: +44 7XXX XXXXXX" />
      <Field label="Password" name="password" type="password" required autoComplete="new-password" error={f.password} hint="At least 8 characters with upper- and lower-case letters and a number." />
      <Field label="Confirm password" name="confirmPassword" type="password" required autoComplete="new-password" error={f.confirmPassword} />
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="marketing" className="mt-1 accent-espresso" />
        I would like to receive news of new arrivals and private sales.
      </label>
      <button className="btn w-full" disabled={pending}>{pending ? "Creating account…" : "Create account"}</button>
      <p className="note text-center">We will email you a link to verify your address before your first order.</p>
      <p className="note text-center">Already registered? <Link href="/login" className="underline underline-offset-4">Sign in</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(forgotPasswordAction, {});
  if (state.ok) return <p className="notice notice-ok">{state.message}</p>;
  return (
    <form action={action} className="space-y-7">
      {state.error && <p className="notice notice-error">{state.error}</p>}
      <Field label="Email address" name="email" type="email" required autoComplete="email" />
      <button className="btn w-full" disabled={pending}>{pending ? "Sending…" : "Email me a reset link"}</button>
      <p className="note text-center"><Link href="/login" className="underline underline-offset-4">Back to sign in</Link></p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resetPasswordAction, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="space-y-7">
      <input type="hidden" name="token" value={token} />
      {state.error && <p className="notice notice-error">{state.error}</p>}
      <Field label="New password" name="password" type="password" required autoComplete="new-password" error={f.password} hint="At least 8 characters with upper- and lower-case letters and a number." />
      <Field label="Confirm new password" name="confirmPassword" type="password" required autoComplete="new-password" error={f.confirmPassword} />
      <button className="btn w-full" disabled={pending}>{pending ? "Saving…" : "Set new password"}</button>
    </form>
  );
}

export function ResendVerification() {
  const [state, action, pending] = useActionState<FormState, FormData>(async () => resendVerificationAction(), {});
  return (
    <form action={action} className="inline">
      <button className="cursor-pointer underline underline-offset-4" disabled={pending}>{pending ? "Sending…" : "Resend verification email"}</button>
      {state.message && <span className="ml-3 text-sage">{state.message}</span>}
      {state.error && <span className="ml-3 text-rose">{state.error}</span>}
    </form>
  );
}
