import { redirect } from "next/navigation";
import { getCustomer } from "@/lib/auth/session";
import { AuthShell } from "@/components/shop/Field";
import { RegisterForm } from "@/components/shop/forms/AuthForms";

export const metadata = { title: "Create an account" };

export default async function RegisterPage() {
  if (await getCustomer()) redirect("/account");
  return (
    <AuthShell eyebrow="Join Metro Shoes" title="Create your account" image="/images/catalogue/ed-magazine.jpg">
      <RegisterForm />
    </AuthShell>
  );
}
