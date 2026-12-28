"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { guard, type FormState } from "@/lib/actions";
import { requireCustomer, customerActor } from "@/lib/auth/session";
import { placeOrder } from "@/lib/services/checkout";
import { formInt, formString } from "@/lib/validation";
import type { PaymentMethod } from "@/lib/pricing";

export async function placeOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const customer = await requireCustomer("/checkout");
  const method = formString(formData, "paymentMethod") as PaymentMethod;
  let orderNumber: string | null = null;
  const result = await guard(
    "checkout.placeOrder",
    async () => {
      const res = await placeOrder({
        customerId: customer.id,
        actor: customerActor(customer),
        addressId: formInt(formData, "addressId"),
        paymentMethod: method,
        promoCode: formString(formData, "promoCode") || null,
        note: formString(formData, "note") || null,
        card:
          method === "CARD"
            ? { number: formString(formData, "cardNumber"), expiry: formString(formData, "cardExpiry"), cvc: formString(formData, "cardCvc"), name: formString(formData, "cardName") }
            : null,
      });
      if (!res.ok) return { ok: false, error: res.error, fields: res.fieldErrors, notices: res.notices };
      orderNumber = res.orderNumber;
      return { ok: true };
    },
    { cart: { customerId: customer.id }, userType: "customer", userId: customer.id },
  );
  if (orderNumber) {
    revalidatePath("/", "layout"); // header bag count
    redirect(`/checkout/success/${orderNumber}`);
  }
  return { ...result, values: { cardName: formString(formData, "cardName"), note: formString(formData, "note") } };
}
