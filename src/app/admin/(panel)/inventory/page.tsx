import Link from "next/link";
import { requireStaff, staffCan } from "@/lib/auth/session";
import { inventoryList } from "@/lib/services/admin";
import { reorderReport } from "@/lib/services/inventory";
import { getSettings } from "@/lib/settings";
import { adjustStockAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, type SP } from "@/components/admin/ui";

export const metadata = { title: "Inventory" };

export default async function InventoryAdmin({ searchParams }: { searchParams: SP }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const s = await getSettings();
  const low = sp.low === "1";
  const rows = await inventoryList(sp.q?.trim(), low, s.lowStockThreshold);
  const reorder = low ? new Map((await reorderReport()).map((r) => [r.variantId, r.sold30])) : null;
  const back = `/admin/inventory${low ? "?low=1" : ""}`;
  return (
    <div>
      <PageHead
        title={low ? "Reorder report" : "Inventory"}
        sub={<>One stock record per SKU · available = on hand − reserved · low-stock alert at ≤ {s.lowStockThreshold}</>}
        actions={<>
          <Link href="/admin/inventory" className={`adm-btn ${low ? "adm-btn-ghost" : ""}`}>All SKUs</Link>
          <Link href="/admin/inventory?low=1" className={`adm-btn ${low ? "" : "adm-btn-ghost"}`}>Reorder report</Link>
          { }
          <a download href="/admin/reports/export?type=reorder" className="adm-btn adm-btn-ghost">Export CSV</a>
        </>}
      />
      <Flash sp={sp} />
      {staffCan(staff, ["WAREHOUSE"]) && (
        <form action={adjustStockAction} className="adm-card mb-4 flex flex-wrap items-end gap-2">
          <Back to={back} />
          <p className="adm-h w-full !mb-0">Manual adjustment (damaged, lost, stock count correction) — a reason is required</p>
          <input name="sku" placeholder="SKU, e.g. MS-HL-101-BLK-5" className="adm-input !w-60" required />
          <input name="change" type="number" placeholder="+/− qty" className="adm-input !w-28" required />
          <input name="reason" placeholder="Reason" className="adm-input !w-72" required />
          <button className="adm-btn">Adjust stock</button>
        </form>
      )}
      <form className="mb-3 flex gap-2">{low && <input type="hidden" name="low" value="1" />}<input name="q" defaultValue={sp.q} placeholder="Search SKU or product" className="adm-input !w-72" /><button className="adm-btn adm-btn-ghost">Search</button></form>
      <div className="adm-card overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>SKU</th><th>Product</th><th>Variant</th><th className="text-right">On hand</th><th className="text-right">Reserved</th><th className="text-right">Available</th>{low && <th className="text-right">Sold 30 days</th>}<th>Label</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.variantId} className={r.variantStatus !== "ACTIVE" || r.productStatus !== "ACTIVE" ? "opacity-55" : ""}>
                <td className="whitespace-nowrap">{r.sku}</td>
                <td>{r.productName}<span className="block text-xs text-cocoa">{r.productCode}{r.productStatus !== "ACTIVE" ? ` · ${r.productStatus.toLowerCase()}` : ""}</span></td>
                <td>{r.colour}{r.sizeLabel ? ` · ${r.sizeLabel}` : ""}{r.material ? ` · ${r.material}` : ""}</td>
                <td className="text-right">{r.onHand}</td><td className="text-right">{r.reserved}</td>
                <td className="text-right">{r.available}</td>
                {low && <td className="text-right">{reorder?.get(r.variantId) ?? 0}</td>}
                <td>{r.available === 0 ? <span className="badge badge-red">Out of stock</span> : r.available <= s.lowStockThreshold ? <span className="badge badge-gold">Only {r.available} left</span> : <span className="badge badge-green">In stock</span>}</td>
                <td><Link href={`/admin/inventory/movements?variant=${r.variantId}`} className="text-xs underline">History</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
