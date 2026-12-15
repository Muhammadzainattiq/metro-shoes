import Link from "next/link";
import { verifyEmail } from "@/lib/services/accounts";
import { BusinessError } from "@/lib/errors";
import { AuthShell } from "@/components/shop/Field";

export const metadata = { title: "Verify your email" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  let problem: string | null = null;
  try {
    verifyEmail(token);
  } catch (e) {
    problem = e instanceof BusinessError ? e.message : "This verification link is not valid.";
  }
  return (
    <AuthShell eyebrow="Your account" title={problem ? "We could not verify your email" : "Email address verified"} image="/images/catalogue/ed-ivory-collection.jpg">
      {problem ? (
        <div className="space-y-6"><p className="notice notice-error">{problem}</p><Link href="/account" className="btn">Go to my account</Link></div>
      ) : (
        <div className="space-y-6"><p className="notice notice-ok">Thank you — your email address is verified and you can now place orders.</p><Link href="/bag" className="btn">Continue to your bag</Link></div>
      )}
    </AuthShell>
  );
}
