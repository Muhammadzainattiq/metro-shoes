import { redirect } from "next/navigation";
import { getStaff } from "@/lib/auth/session";
import { StaffLoginForm } from "@/components/admin/StaffLoginForm";

export const metadata = { title: "Back Office Sign in", robots: { index: false } };

export default async function AdminLogin() {
  if (await getStaff()) redirect("/admin");
  return (
    <main className="adm grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <p className="text-center text-xl uppercase tracking-[0.4em]">Metro</p>
        <p className="mb-8 text-center text-[0.62rem] uppercase tracking-[0.4em] text-gold">Back Office</p>
        <div className="adm-card !p-7">
          <StaffLoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-cocoa">Staff access only. Accounts lock for 15 minutes after 5 failed attempts.</p>
      </div>
    </main>
  );
}
