import Link from "next/link";
import { STATUS_LABEL, type OrderStatus } from "@/lib/services/orders";

const TONE: Record<string, string> = {
  AWAITING_CONFIRMATION: "badge-gold", CONFIRMED: "badge-blue", PICKING_PACKING: "badge-blue", DISPATCHED: "badge-blue", OUT_FOR_DELIVERY: "badge-blue",
  DELIVERED: "badge-green", NOT_DELIVERED: "badge-red", RETURNED_TO_SENDER: "badge-red", CANCELLED: "badge-red",
  RETURN_REQUESTED: "badge-gold", RETURN_RECEIVED: "badge-gold", REFUNDED: "badge-dark",
};

export const StatusBadge = ({ status }: { status: OrderStatus }) => <span className={`badge ${TONE[status] ?? ""}`}>{STATUS_LABEL[status]}</span>;

export function Flash({ sp }: { sp: { ok?: string; err?: string } }) {
  if (sp.ok) return <p className="mb-4 border-l-2 border-sage bg-[#eef3ea] px-4 py-2.5 text-[#3e5234]" role="status">{sp.ok}</p>;
  if (sp.err) return <p className="mb-4 border-l-2 border-rose bg-[#f7e9e5] px-4 py-2.5 text-[#8b3b2e]" role="alert">{sp.err}</p>;
  return null;
}

export function PageHead({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[1.7rem] leading-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-cocoa">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Hidden input telling the action where to return (with a flash message). */
export const Back = ({ to }: { to: string }) => <input type="hidden" name="back" value={to} />;

export function Stat({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string }) {
  const body = (
    <div className="adm-card h-full transition hover:border-taupe">
      <p className="adm-h !mb-2">{label}</p>
      <p className="text-[1.6rem] leading-none">{value}</p>
      {sub && <p className="mt-2 text-xs text-cocoa">{sub}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export const fmtDate = (iso: string | null | undefined, withTime = true) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) }) : "—";

export type SP = Promise<Record<string, string | undefined>>;
