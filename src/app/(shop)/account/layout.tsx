import { AccountNav } from "@/components/shop/AccountNav";
import { requireCustomer } from "@/lib/auth/session";
import { logoutAction } from "@/app/(shop)/actions";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const c = await requireCustomer();
  return (
    <section className="container-lux py-14">
      <p className="eyebrow">My Account</p>
      <h1 className="display mt-3">Welcome, {c.full_name.split(" ")[0]}</h1>
      <div className="mt-12 grid gap-12 lg:grid-cols-[220px_1fr]">
        <aside>
          <AccountNav />
          <form action={logoutAction} className="mt-8">
            <button className="cursor-pointer text-[0.7rem] uppercase tracking-[0.24em] text-cocoa underline underline-offset-4">Sign out</button>
          </form>
        </aside>
        <div className="min-w-0 animate-fade-in">{children}</div>
      </div>
    </section>
  );
}
