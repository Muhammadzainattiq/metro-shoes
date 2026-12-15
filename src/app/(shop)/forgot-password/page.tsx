import { AuthShell } from "@/components/shop/Field";
import { ForgotForm } from "@/components/shop/forms/AuthForms";

export const metadata = { title: "Forgotten password" };

export default function ForgotPage() {
  return (
    <AuthShell eyebrow="Account help" title="Reset your password" image="/images/catalogue/ed-trench.jpg">
      <p className="note mb-8">Enter the email address on your account and we will send you a link to choose a new password. The link expires after 30 minutes.</p>
      <ForgotForm />
    </AuthShell>
  );
}
