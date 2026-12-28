import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { movementHistory } from "@/lib/services/admin";
import { db } from "@/lib/db";
import { PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Stock movements" };

export default async function MovementsAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff();
  const sp = await searchParams;
  const variant = sp.variant ? Number(sp.variant) : undefined;
  const sku = variant ? (await db().prepare("SELECT sku FROM product_variants WHERE id = ?").get(variant) as { sku: string } | undefined)?.sku : undefined;
  const rows = await movementHistory(variant, 300);
  return (
    <div>
      <PageHead title={sku ? `Stock movements · ${sku}` : "Stock movements"} sub="Every change to on-hand or reserved stock, with who, when and why (A12)" actions={variant ? <Link href="/admin/inventory/movements" className="adm-btn adm-btn-ghost">All SKUs</Link> : null} />
      <div className="adm-card overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>When</th><th>SKU</th><th>Event</th><th className="text-right">On hand ±</th><th className="text-right">Reserved ±</th><th className="text-right">After (on/res)</th><th>Order</th><th>By</th><th>Reason</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{fmtDate(r.created_at)}</td>
                <td className="whitespace-nowrap"><Link href={`/admin/inventory/movements?variant=${r.variant_id}`} className="underline">{r.sku}</Link></td>
                <td><span className="badge">{r.movement_type.replaceAll("_", " ").toLowerCase()}</span></td>
                <td className="text-right">{r.on_hand_change > 0 ? `+${r.on_hand_change}` : r.on_hand_change}</td>
                <td className="text-right">{r.reserved_change > 0 ? `+${r.reserved_change}` : r.reserved_change}</td>
                <td className="text-right">{r.on_hand_after} / {r.reserved_after}</td>
                <td>{r.order_number ? <Link href={`/admin/orders/${r.order_number}`} className="underline">{r.order_number}</Link> : "—"}</td>
                <td>{r.actor_label}</td>
                <td className="text-cocoa">{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
