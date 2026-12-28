import Link from "next/link";
import Image from "next/image";
import { requireStaff } from "@/lib/auth/session";
import { allProductsForAdmin } from "@/lib/services/catalogue";
import { formatMoney } from "@/lib/money";
import { Flash, PageHead, type SP } from "@/components/admin/ui";

export const metadata = { title: "Products" };

export default async function ProductsAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const q = sp.q?.toLowerCase().trim();
  const rows = (await allProductsForAdmin()).filter((p) => !q || `${p.name} ${p.code}`.toLowerCase().includes(q));
  return (
    <div>
      <PageHead title="Products" sub={`${rows.length} products`} actions={<Link href="/admin/products/new" className="adm-btn">New product</Link>} />
      <Flash sp={sp} />
      <form className="mb-3 flex gap-2"><input name="q" defaultValue={sp.q} placeholder="Name or code" className="adm-input !w-72" /><button className="adm-btn adm-btn-ghost">Search</button></form>
      <div className="adm-card overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th></th><th>Product</th><th>Category</th><th className="text-right">Price</th><th className="text-right">Sale</th><th>SKUs</th><th>Available</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="w-12">{p.images[0] && <div className="relative h-12 w-10 bg-porcelain"><Image src={p.images[0].url} alt="" fill sizes="40px" className="object-cover" /></div>}</td>
                <td><Link href={`/admin/products/${p.id}`} className="underline">{p.name}</Link><span className="block text-xs text-cocoa">{p.code}{p.isNew ? " · new" : ""}{p.isFeatured ? " · featured" : ""}</span></td>
                <td>{p.categoryName} / {p.subcategoryName}</td>
                <td className="text-right">{formatMoney(p.pricePkr, "PKR")}</td>
                <td className="text-right">{p.salePricePkr ? formatMoney(p.salePricePkr, "PKR") : "—"}</td>
                <td>{p.variants.length}</td>
                <td>{p.totalAvailable}</td>
                <td><span className={`badge ${p.status === "ACTIVE" ? "badge-green" : p.status === "HIDDEN" ? "badge-gold" : "badge-red"}`}>{p.status.toLowerCase()}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
