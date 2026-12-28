import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Logs & messages" };

const TABS = [["errors", "Error log"], ["outbox", "Email & SMS outbox"], ["audit", "Audit trail"]] as const;

export default async function LogsAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const tab = TABS.some(([t]) => t === sp.tab) ? sp.tab : "errors";
  return (
    <div>
      <PageHead title="Logs & messages" sub="Errors are logged to the database, with a file fallback in storage/logs when the database is unavailable." />
      <div className="mb-4 flex gap-2">{TABS.map(([t, l]) => <Link key={t} href={`/admin/logs?tab=${t}`} className={`adm-btn ${tab === t ? "" : "adm-btn-ghost"}`}>{l}</Link>)}</div>
      <div className="adm-card overflow-x-auto !p-0">
        {tab === "errors" && (
          <table className="adm-table"><thead><tr><th>When</th><th>Reference</th><th>Level</th><th>Source</th><th>Message</th><th>Path</th></tr></thead>
            <tbody>{(await db().prepare("SELECT * FROM diagnostic_logs ORDER BY id DESC LIMIT 200").all() as { id: number; reference: string; level: string; source: string; message: string; path: string | null; created_at: string; stack: string | null }[]).map((r) => (
              <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.created_at)}</td><td className="whitespace-nowrap">{r.reference}</td><td><span className={`badge ${r.level === "ERROR" ? "badge-red" : ""}`}>{r.level}</span></td><td>{r.source}</td><td><details><summary className="cursor-pointer">{r.message}</summary><pre className="mt-1 max-w-2xl overflow-x-auto whitespace-pre-wrap text-[0.7rem] text-cocoa">{r.stack}</pre></details></td><td>{r.path}</td></tr>
            ))}</tbody></table>
        )}
        {tab === "outbox" && (
          <table className="adm-table"><thead><tr><th>When</th><th>Channel</th><th>To</th><th>Subject</th><th>Mode</th></tr></thead>
            <tbody>{(await db().prepare("SELECT id, channel, recipient, subject, body, delivery_mode, created_at FROM notifications ORDER BY id DESC LIMIT 200").all() as { id: number; channel: string; recipient: string; subject: string; body: string; delivery_mode: string; created_at: string }[]).map((r) => (
              <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.created_at)}</td><td><span className="badge">{r.channel}</span></td><td>{r.recipient}</td><td><details><summary className="cursor-pointer">{r.subject}</summary><p className="mt-1 max-w-2xl whitespace-pre-line text-xs text-cocoa">{r.body}</p></details></td><td className="text-xs">{r.delivery_mode.toLowerCase()}</td></tr>
            ))}</tbody></table>
        )}
        {tab === "audit" && (
          <table className="adm-table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
            <tbody>{(await db().prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT 200").all() as { id: number; actor: string; action: string; entity: string; entity_id: string | null; details: string | null; created_at: string }[]).map((r) => (
              <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.created_at)}</td><td>{r.actor}</td><td>{r.action}</td><td>{r.entity} {r.entity_id}</td><td className="max-w-md break-all text-xs text-cocoa">{r.details}</td></tr>
            ))}</tbody></table>
        )}
      </div>
    </div>
  );
}
