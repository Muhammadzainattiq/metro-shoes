import Link from "next/link";
import { requireCustomer } from "@/lib/auth/session";
import { listAddresses } from "@/lib/services/accounts";
import { getSettings } from "@/lib/settings";
import { PK_PROVINCES } from "@/lib/validation";
import { safeNext } from "@/lib/storefront";
import { AddressForm } from "@/components/shop/forms/AccountForms";
import { defaultAddressAction, deleteAddressAction } from "@/app/(shop)/account/actions";

export const metadata = { title: "Addresses" };

export default async function AddressesPage({ searchParams }: { searchParams: Promise<{ new?: string; edit?: string; next?: string; saved?: string }> }) {
  const c = await requireCustomer("/account/addresses");
  const sp = await searchParams;
  const list = await listAddresses(c.id);
  const max = (await getSettings()).maxAddresses;
  const editing = sp.edit ? list.find((a) => String(a.id) === sp.edit) : undefined;
  const showForm = !!editing || (sp.new && list.length < max);
  const next = sp.next ? safeNext(sp.next, "/account/addresses") : undefined;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 className="text-2xl">Delivery addresses <span className="text-base text-cocoa">({list.length} of {max})</span></h2>
        {!showForm && list.length < max && <Link href="/account/addresses?new=1" className="btn btn-ghost">Add address</Link>}
      </div>
      {sp.saved && <p className="notice notice-ok">Address saved.</p>}
      {list.length >= max && !editing && <p className="notice">You have saved the maximum of {max} addresses. Remove one to add another.</p>}

      {showForm && (
        <div className="border hairline p-7">
          <p className="mb-6 text-xl">{editing ? "Edit address" : "New address"}</p>
          <AddressForm
            provinces={PK_PROVINCES}
            next={next}
            initial={
              editing
                ? { id: editing.id, label: editing.label, recipientName: editing.recipient_name, mobile: editing.mobile, line1: editing.line1, line2: editing.line2 ?? "", city: editing.city, province: editing.province ?? "", postcode: editing.postcode ?? "", country: editing.country, isDefault: !!editing.is_default }
                : { label: "Home", recipientName: c.full_name, mobile: c.mobile, line1: "", line2: "", city: "", province: "", postcode: "", country: c.region }
            }
          />
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {list.map((a) => (
          <div key={a.id} className="border hairline p-6">
            <p className="label">{a.label}{a.is_default ? " · Default" : ""}</p>
            <p className="mt-3">{a.recipient_name}</p>
            <p className="text-cocoa">{a.line1}{a.line2 ? `, ${a.line2}` : ""}</p>
            <p className="text-cocoa">{a.city}{a.province ? `, ${a.province}` : ""}{a.postcode ? ` ${a.postcode}` : ""}</p>
            <p className="text-cocoa">{a.country === "PK" ? "Pakistan" : "United Kingdom"} · {a.mobile}</p>
            <div className="mt-5 flex gap-5 text-[0.7rem] uppercase tracking-[0.2em]">
              <Link href={`/account/addresses?edit=${a.id}`} className="underline underline-offset-4">Edit</Link>
              {!a.is_default && (
                <form action={defaultAddressAction}><input type="hidden" name="addressId" value={a.id} /><button className="cursor-pointer uppercase underline underline-offset-4">Make default</button></form>
              )}
              <form action={deleteAddressAction}><input type="hidden" name="addressId" value={a.id} /><button className="cursor-pointer uppercase text-rose underline underline-offset-4">Remove</button></form>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
