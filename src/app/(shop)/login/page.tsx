import { redirect } from "next/navigation";
import { getCustomer } from "@/lib/auth/session";
import { safeNext } from "@/lib/storefront";
import { AuthShell } from "@/components/shop/Field";
import { LoginForm } from "@/components/shop/forms/AuthForms";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getCustomer()) redirect(next);
  return (
    <AuthShell eyebrow="Welcome back" title="Sign in to Metro Shoes" image="/images/catalogue/ed-boutique-wall.jpg">
      {sp.reset && <p className="notice notice-ok mb-8">Your password has been changed. Please sign in.</p>}
      {next === "/checkout" && <p className="notice mb-8">Please sign in or create an account to check out. Your bag will be kept.</p>}
      <LoginForm next={next} />
    </AuthShell>
  );
}
