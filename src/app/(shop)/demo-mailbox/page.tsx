import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { getCustomer } from "@/lib/auth/session";

export const metadata = { title: "Demo Mailbox", robots: { index: false } };

function linkify(text: string) {
  return text.split(/(https?:\/\/\S+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? <a key={i} href={part.replace(/^https?:\/\/[^/]+/, "")} className="break-all text-gold underline underline-offset-4">{part}</a> : part,
  );
}

/**
 * Demonstration only: the store has no real email/SMS provider, so messages are
 * stored and shown here (and written to storage/outbox). Disabled via settings.
 */
export default async function DemoMailboxPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  if (!getSettings().demoMailboxEnabled) notFound();
  const customer = await getCustomer();
  const filter = (await searchParams).email?.trim().toLowerCase() || customer?.email || "";
  const rows = (filter
    ? db().prepare("SELECT * FROM notifications WHERE channel = 'EMAIL' AND lower(recipient) = ? ORDER BY id DESC LIMIT 30").all(filter)
    : []) as { id: number; recipient: string; subject: string; body: string; created_at: string }[];
  return (
    <section className="container-lux max-w-3xl py-16">
      <p className="eyebrow">Demonstration</p>
      <h1 className="display mt-3">Demo Mailbox</h1>
      <p className="notice mt-6">This store does not send real email or SMS. Messages are simulated and shown here so verification and password-reset links can be tested.</p>
      <form className="mt-8 flex items-end gap-4">
        <label className="flex-1"><span className="label">Email address</span><input name="email" type="email" defaultValue={filter} className="field" placeholder="you@example.com" /></label>
        <button className="btn btn-ghost !py-3">Show messages</button>
      </form>
      <ul className="mt-10 divide-y divide-sand border-y hairline">
        {rows.map((r) => (
          <li key={r.id} className="py-5">
            <div className="flex flex-wrap justify-between gap-2"><p className="text-lg">{r.subject}</p><p className="text-sm text-cocoa">{new Date(r.created_at).toLocaleString("en-GB")}</p></div>
            <p className="mt-1 text-xs text-taupe">To {r.recipient}</p>
            <p className="mt-3 whitespace-pre-line text-cocoa">{linkify(r.body)}</p>
          </li>
        ))}
        {filter && rows.length === 0 && <li className="py-5 text-cocoa">No messages for this address.</li>}
      </ul>
    </section>
  );
}
