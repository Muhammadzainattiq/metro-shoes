import { requireCustomer } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const metadata = { title: "Messages" };

export default async function MessagesPage() {
  const c = await requireCustomer("/account/messages");
  const rows = await db().prepare("SELECT id, channel, subject, body, created_at FROM notifications WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 100").all(c.id) as { id: number; channel: string; subject: string; body: string; created_at: string }[];
  return (
    <div>
      <h2 className="text-2xl">Messages</h2>
      <p className="note mb-8 mt-2">Every email and SMS we have sent you about your account and orders. (In this demonstration store messages are simulated rather than delivered.)</p>
      {rows.length === 0 ? <p className="note">No messages yet.</p> : (
        <ul className="divide-y divide-sand border-y hairline">
          {rows.map((r) => (
            <li key={r.id}>
              <details className="group py-4">
                <summary className="flex cursor-pointer list-none flex-wrap justify-between gap-3">
                  <span><span className="tag mr-3 !bg-sand">{r.channel}</span>{r.subject}</span>
                  <span className="text-sm text-cocoa">{new Date(r.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </summary>
                <p className="mt-3 whitespace-pre-line text-cocoa">{r.body}</p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
