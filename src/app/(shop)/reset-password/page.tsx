import Link from "next/link";
import { checkResetToken } from "@/lib/services/accounts";
import { BusinessError } from "@/lib/errors";
import { AuthShell } from "@/components/shop/Field";
import { ResetForm } from "@/components/shop/forms/AuthForms";

export const metadata = { title: "Choose a new password" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  let problem: string | null = null;
  try {
    await checkResetToken(token);
  } catch (e) {
    problem = e instanceof BusinessError ? e.message : "This password-reset link is not valid.";
  }
  return (
    <AuthShell eyebrow="Account help" title="Choose a new password" image="/images/catalogue/ed-trench.jpg">
      {problem ? (
        <div className="space-y-6">
          <p className="notice notice-error">{problem}</p>
          <Link href="/forgot-password" className="btn">Request a new link</Link>
        </div>
      ) : (
        <ResetForm token={token} />
      )}
    </AuthShell>
  );
}
