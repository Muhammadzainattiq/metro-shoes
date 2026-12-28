import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { categoryTree } from "@/lib/services/catalogue";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/services/inventory";
import { addImageAction, addVariantAction, removeImageAction, saveProductAction, variantStatusAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, type SP } from "@/components/admin/ui";

export const metadata = { title: "Edit product" };

interface Row { id: number; code: string; slug: string; name: string; subcategory_id: number; description: string; details: string | null; colour_family: string | null; price_pkr_minor: number; sale_price_pkr_minor: number | null; status: string; size_type: string; is_new_arrival: number; is_featured: number; collection: string | null; is_pierced_jewellery: number }

export default async function ProductEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const { id } = await params;
  const sp = await searchParams;
  const isNew = id === "new";
  const p = isNew ? null : (await db().prepare("SELECT * FROM products WHERE id = ?").get(Number(id)) as Row | undefined);
  if (!isNew && !p) notFound();
  const tree = await categoryTree(true);
  const variants = p ? (await db().prepare("SELECT * FROM product_variants WHERE product_id = ? ORDER BY colour, uk_size, size_label").all(p.id) as { id: number; sku: string; colour: string; colour_hex: string | null; size_label: string | null; material: string | null; status: string }[]) : [];
  const stock = await getStockMap(variants.map((v) => v.id));
  const images = p ? (await db().prepare("SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order").all(p.id) as { id: number; url: string; alt: string }[]) : [];
  const back = isNew ? "/admin/products/new" : `/admin/products/${id}`;
  const money = (v: number | null | undefined) => (v == null ? "" : (v / 100).toFixed(2));

  return (
    <div className="max-w-5xl">
      <Link href="/admin/products" className="text-xs underline">← Products</Link>
      <PageHead title={p ? p.name : "New product"} sub={p ? <>{p.code} · <Link href={`/product/${p.slug}`} target="_blank" className="underline">view in store ↗</Link></> : "Create the product, then add its SKUs."} />
      <Flash sp={sp} />
      <form action={saveProductAction} className="adm-card grid gap-3 md:grid-cols-3">
        <Back to={back} />
        {p && <input type="hidden" name="productId" value={p.id} />}
        <label><span className="adm-h block !mb-1">Code</span><input name="code" defaultValue={p?.code} placeholder="MS-HL-120" className="adm-input" required /></label>
        <label className="md:col-span-2"><span className="adm-h block !mb-1">Name</span><input name="name" defaultValue={p?.name} className="adm-input" required /></label>
        <label><span className="adm-h block !mb-1">Subcategory</span>
          <select name="subcategoryId" defaultValue={p?.subcategory_id} className="adm-input">{tree.map((c) => <optgroup key={c.id} label={c.name}>{c.children.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}</select>
        </label>
        <label><span className="adm-h block !mb-1">Regular price (Rs)</span><input name="price" defaultValue={money(p?.price_pkr_minor)} className="adm-input" required /></label>
        <label><span className="adm-h block !mb-1">Sale price (Rs, optional)</span><input name="salePrice" defaultValue={money(p?.sale_price_pkr_minor)} className="adm-input" /></label>
        <label><span className="adm-h block !mb-1">Status</span>
          <select name="status" defaultValue={p?.status ?? "ACTIVE"} className="adm-input"><option value="ACTIVE">Active (on sale)</option><option value="HIDDEN">Hidden</option><option value="DISCONTINUED">Discontinued</option></select>
        </label>
        <label><span className="adm-h block !mb-1">Size type</span>
          <select name="sizeType" defaultValue={p?.size_type ?? "SHOE"} className="adm-input"><option value="SHOE">Shoe (UK sizes)</option><option value="BELT">Belt (S/M/L)</option><option value="NONE">One size</option></select>
        </label>
        <label><span className="adm-h block !mb-1">Colour family (recommendations)</span><input name="colourFamily" defaultValue={p?.colour_family ?? ""} placeholder="neutral, brown, black…" className="adm-input" /></label>
        <label><span className="adm-h block !mb-1">Collection</span><input name="collection" defaultValue={p?.collection ?? ""} className="adm-input" /></label>
        <label className="md:col-span-3"><span className="adm-h block !mb-1">Description</span><textarea name="description" defaultValue={p?.description} rows={3} className="adm-input" required /></label>
        <label className="md:col-span-3"><span className="adm-h block !mb-1">Details (one per line)</span><textarea name="details" defaultValue={p?.details ?? ""} rows={3} className="adm-input" /></label>
        <div className="flex flex-wrap gap-5 text-sm md:col-span-3">
          <label className="flex items-center gap-2"><input type="checkbox" name="isNew" defaultChecked={!!p?.is_new_arrival} /> New arrival</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="isFeatured" defaultChecked={!!p?.is_featured} /> Featured</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="isPierced" defaultChecked={!!p?.is_pierced_jewellery} /> Pierced jewellery (non-returnable)</label>
        </div>
        <div className="md:col-span-3"><button className="adm-btn">{p ? "Save product" : "Create product"}</button></div>
      </form>

      {p && (
        <>
          <section className="adm-card mt-4 overflow-x-auto">
            <p className="adm-h">Variants (SKUs) · stock changes only through Inventory</p>
            <table className="adm-table">
              <thead><tr><th>SKU</th><th>Colour</th><th>Size</th><th>Material</th><th className="text-right">Available</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {variants.map((v) => (
                  <tr key={v.id} className={v.status !== "ACTIVE" ? "opacity-55" : ""}>
                    <td>{v.sku}</td>
                    <td><span className="mr-1.5 inline-block size-3 rounded-full border" style={{ background: v.colour_hex ?? "#ccc" }} />{v.colour}</td>
                    <td>{v.size_label ?? "—"}</td><td>{v.material ?? "—"}</td>
                    <td className="text-right">{stock.get(v.id)?.available ?? 0}</td>
                    <td>{v.status.toLowerCase()}</td>
                    <td><form action={variantStatusAction}><Back to={back} /><input type="hidden" name="variantId" value={v.id} /><input type="hidden" name="status" value={v.status === "ACTIVE" ? "DISCONTINUED" : "ACTIVE"} /><button className="text-xs underline">{v.status === "ACTIVE" ? "Discontinue" : "Reactivate"}</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form action={addVariantAction} className="mt-4 grid gap-2 md:grid-cols-7">
              <Back to={back} /><input type="hidden" name="productId" value={p.id} />
              <input name="sku" placeholder={`${p.code}-BLK-5`} className="adm-input md:col-span-2" required />
              <input name="colour" placeholder="Colour" className="adm-input" required />
              <input name="colourHex" placeholder="#000000" className="adm-input" />
              <input name="sizeLabel" placeholder={p.size_type === "SHOE" ? "5.5" : p.size_type === "BELT" ? "M" : "—"} disabled={p.size_type === "NONE"} className="adm-input" />
              <input name="material" placeholder="Material" className="adm-input" />
              <input name="openingStock" type="number" min={0} placeholder="Opening stock" className="adm-input" />
              <div className="md:col-span-7"><button className="adm-btn adm-btn-ghost">Add variant</button></div>
            </form>
          </section>

          <section className="adm-card mt-4">
            <p className="adm-h">Images</p>
            <div className="flex flex-wrap gap-3">
              {images.map((im) => (
                <div key={im.id} className="w-28 text-xs">
                  <div className="relative aspect-[4/5] bg-porcelain"><Image src={im.url} alt={im.alt} fill sizes="112px" className="object-cover" /></div>
                  <form action={removeImageAction}><Back to={back} /><input type="hidden" name="imageId" value={im.id} /><button className="mt-1 underline">Remove</button></form>
                </div>
              ))}
            </div>
            <form action={addImageAction} className="mt-3 flex flex-wrap gap-2">
              <Back to={back} /><input type="hidden" name="productId" value={p.id} />
              <input name="url" placeholder="/images/catalogue/heel-black-pump.jpg" className="adm-input !w-80" required />
              <input name="alt" placeholder="Alt text" className="adm-input !w-60" />
              <button className="adm-btn adm-btn-ghost">Add image</button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
