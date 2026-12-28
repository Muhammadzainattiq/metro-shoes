import { requireStaff } from "@/lib/auth/session";
import { categoryTree } from "@/lib/services/catalogue";
import { saveCategoryAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, type SP } from "@/components/admin/ui";

export const metadata = { title: "Categories" };

export default async function CategoriesAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const tree = await categoryTree(true);
  const Row = ({ c, parentId }: { c: { id: number; name: string; description: string | null; is_active: number; sort_order: number }; parentId: number | null }) => (
    <form action={saveCategoryAction} className="flex flex-wrap items-center gap-2 border-b border-[#efeae2] py-2">
      <Back to="/admin/categories" /><input type="hidden" name="categoryId" value={c.id} />{parentId && <input type="hidden" name="parentId" value={parentId} />}
      <input name="name" defaultValue={c.name} className={`adm-input !w-52 ${parentId ? "ml-6" : "font-normal"}`} />
      <input name="description" defaultValue={c.description ?? ""} placeholder="Description" className="adm-input !w-80" />
      <input name="sortOrder" type="number" defaultValue={c.sort_order} className="adm-input !w-20" aria-label="Sort order" />
      <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="isActive" defaultChecked={!!c.is_active} /> Visible</label>
      <button className="adm-btn adm-btn-ghost !py-1">Save</button>
    </form>
  );
  return (
    <div className="max-w-5xl">
      <PageHead title="Categories" sub="Hidden categories disappear from the store navigation and listings." />
      <Flash sp={sp} />
      {tree.map((top) => (
        <section key={top.id} className="adm-card mb-4">
          <Row c={top} parentId={null} />
          {top.children.map((c) => <Row key={c.id} c={c} parentId={top.id} />)}
          <form action={saveCategoryAction} className="mt-3 flex flex-wrap gap-2"><Back to="/admin/categories" /><input type="hidden" name="parentId" value={top.id} /><input type="hidden" name="isActive" value="on" />
            <input name="name" placeholder={`New ${top.name.toLowerCase()} subcategory`} className="adm-input !w-64" required /><input name="description" placeholder="Description" className="adm-input !w-72" /><button className="adm-btn adm-btn-ghost">Add</button>
          </form>
        </section>
      ))}
    </div>
  );
}
