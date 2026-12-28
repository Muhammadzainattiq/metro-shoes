import Link from "next/link";
import { requireStaff, roleLabel } from "@/lib/auth/session";
import { unreadAlertCount } from "@/lib/services/admin";
import { staffLogoutAction } from "@/app/admin/actions";
import { AdminNav } from "@/components/admin/AdminNav";

export const metadata = { title: { default: "Back Office", template: "%s · Back Office" }, robots: { index: false } };

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const unread = await unreadAlertCount();
  return (
    <div className="adm min-h-screen lg:grid lg:grid-cols-[230px_1fr]">
      <aside className="no-print bg-noir text-ivory/80 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-5 lg:block">
          <Link href="/admin" className="block">
            <span className="block text-lg uppercase tracking-[0.38em] text-ivory">Metro</span>
            <span className="text-[0.58rem] uppercase tracking-[0.36em] text-champagne">Back Office</span>
          </Link>
          <Link href="/" className="text-xs text-ivory/50 underline lg:mt-3 lg:block" target="_blank">View store ↗</Link>
        </div>
        <AdminNav role={staff.role} unread={unread} />
        <div className="border-t border-ivory/10 px-5 py-4 text-xs">
          <p className="text-ivory">{staff.full_name}</p>
          <p className="text-ivory/50">{roleLabel(staff.role)}</p>
          <form action={staffLogoutAction}><button className="mt-2 cursor-pointer text-champagne underline">Sign out</button></form>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
