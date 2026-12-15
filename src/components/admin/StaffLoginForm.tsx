"use client";

import { useActionState } from "react";
import { staffLoginAction } from "@/app/admin/actions";

export function StaffLoginForm() {
  const [state, action, pending] = useActionState(staffLoginAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <p className="border-l-2 border-rose bg-[#f7e9e5] px-3 py-2 text-sm text-[#8b3b2e]" role="alert">{state.error}</p>}
      <label className="block"><span className="adm-h block !mb-1.5">Email</span><input name="email" type="email" required autoComplete="username" className="adm-input" /></label>
      <label className="block"><span className="adm-h block !mb-1.5">Password</span><input name="password" type="password" required autoComplete="current-password" className="adm-input" /></label>
      <button className="adm-btn w-full justify-center !py-2.5" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
