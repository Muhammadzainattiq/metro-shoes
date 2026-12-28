import { requireStaff } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { posSaleAction, supplierDeliveryAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Deliveries & POS" };

export default async function DeliveriesAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["WAREHOUSE"]);
  const sp = await searchParams;
  const suppliers = await db().prepare("SELECT id, name FROM suppliers ORDER BY name").all() as { id: number; name: string }[];
  const deliveries = await db().prepare(
    `SELECT d.id, d.reference, d.received_by, d.received_at, s.name AS supplier, (SELECT SUM(quantity) FROM supplier_delivery_items WHERE delivery_id = d.id) AS units
       FROM supplier_deliveries d JOIN suppliers s ON s.id = d.supplier_id ORDER BY d.received_at DESC LIMIT 20`,
  ).all() as { id: number; reference: string; received_by: string; received_at: string; supplier: string; units: number }[];
  const pos = await db().prepare("SELECT p.id, p.store_name, p.staff_label, p.total_pkr, p.created_at, (SELECT SUM(quantity) FROM pos_sale_items WHERE pos_sale_id = p.id) AS units FROM pos_sales p ORDER BY p.created_at DESC LIMIT 20").all() as { id: number; store_name: string; staff_label: string; total_pkr: number; created_at: string; units: number }[];
  return (
    <div>
      <PageHead title="Supplier deliveries & in-store sales" sub="Both update the shared stock record immediately, so the website never oversells (A12)" />
      <Flash sp={sp} />
      <div className="grid gap-4 xl:grid-cols-2">
        <form action={supplierDeliveryAction} className="adm-card space-y-3">
          <Back to="/admin/deliveries" />
          <p className="adm-h">Book in a supplier delivery</p>
          <select name="supplierId" className="adm-input">{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input name="reference" placeholder="Delivery note reference" className="adm-input" required />
          <textarea name="lines" rows={5} placeholder={"One SKU and quantity per line, e.g.\nMS-HL-101-BLK-5 6\nMS-TB-701-COG-L 4"} className="adm-input font-mono text-sm" required />
          <input name="notes" placeholder="Notes (optional)" className="adm-input" />
          <button className="adm-btn">Receive delivery</button>
        </form>
        <form action={posSaleAction} className="adm-card space-y-3">
          <Back to="/admin/deliveries" />
          <p className="adm-h">Record an in-store (POS) sale</p>
          <input name="store" defaultValue="Faisalabad Flagship" className="adm-input" />
          <textarea name="lines" rows={5} placeholder={"One SKU and quantity per line, e.g.\nMS-SC-809-GRD 1"} className="adm-input font-mono text-sm" required />
          <button className="adm-btn">Record sale</button>
        </form>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <section className="adm-card overflow-x-auto"><p className="adm-h">Recent deliveries</p>
          <table className="adm-table"><thead><tr><th>Received</th><th>Supplier</th><th>Reference</th><th>Units</th><th>By</th></tr></thead>
            <tbody>{deliveries.map((d) => <tr key={d.id}><td>{fmtDate(d.received_at)}</td><td>{d.supplier}</td><td>{d.reference}</td><td>{d.units}</td><td>{d.received_by}</td></tr>)}</tbody></table>
        </section>
        <section className="adm-card overflow-x-auto"><p className="adm-h">Recent in-store sales</p>
          <table className="adm-table"><thead><tr><th>When</th><th>Store</th><th>Units</th><th className="text-right">Total</th><th>By</th></tr></thead>
            <tbody>{pos.map((p) => <tr key={p.id}><td>{fmtDate(p.created_at)}</td><td>{p.store_name}</td><td>{p.units}</td><td className="text-right">Rs {(p.total_pkr / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</td><td>{p.staff_label}</td></tr>)}</tbody></table>
        </section>
      </div>
    </div>
  );
}
