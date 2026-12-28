import { requireStaff, roleLabel } from "@/lib/auth/session";
import { listStaff } from "@/lib/services/admin";
import { createStaffAction, staffStatusAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, fmtDate, type SP } from "@/components/admin/ui";

export const metadata = { title: "Staff" };

export default async function StaffAdmin({ searchParams }: { searchParams: SP }) {
  const me = await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const rows = await listStaff();
  return (
    <div className="max-w-5xl">
      <PageHead title="Staff accounts" sub="Order Handlers confirm and amend orders · Warehouse staff pick, pack, dispatch and manage stock · Administrators can do everything" />
      <Flash sp={sp} />
      <div className="adm-card mb-4 overflow-x-auto !p-0">
        <table className="adm-table">
          <thead><tr><th>Name</th><th>Role</th><th>Last sign-in</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((s) => {
              const locked = s.locked_until && new Date(s.locked_until) > new Date();
              return (
                <tr key={s.id}>
                  <td>{s.full_name}<span className="block text-xs text-cocoa">{s.email}</span></td>
                  <td>{roleLabel(s.role)}</td>
                  <td>{fmtDate(s.last_login_at)}</td>
                  <td>{!s.is_active ? <span className="badge badge-red">inactive</span> : locked ? <span className="badge badge-red">locked</span> : <span className="badge badge-green">active</span>}</td>
                  <td>
                    <form action={staffStatusAction} className="flex flex-wrap items-center gap-2">
                      <Back to="/admin/staff" /><input type="hidden" name="staffId" value={s.id} />
                      <select name="role" defaultValue={s.role} className="adm-input !w-40" disabled={s.id === me.id}><option value="ORDER_HANDLER">Order Handler</option><option value="WAREHOUSE">Warehouse</option><option value="ADMIN">Administrator</option></select>
                      <select name="active" defaultValue={s.is_active ? "1" : "0"} className="adm-input !w-28" disabled={s.id === me.id}><option value="1">Active</option><option value="0">Inactive</option></select>
                      {locked && <label className="text-xs"><input type="checkbox" name="unlock" value="1" defaultChecked /> unlock</label>}
                      <button className="adm-btn adm-btn-ghost !py-1" disabled={s.id === me.id}>Update</button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <form action={createStaffAction} className="adm-card grid gap-2 md:grid-cols-5">
        <Back to="/admin/staff" />
        <p className="adm-h md:col-span-5 !mb-0">Add staff member</p>
        <input name="fullName" placeholder="Full name" className="adm-input" required />
        <input name="email" type="email" placeholder="Email" className="adm-input" required />
        <select name="role" className="adm-input"><option value="ORDER_HANDLER">Order Handler</option><option value="WAREHOUSE">Warehouse</option><option value="ADMIN">Administrator</option></select>
        <input name="password" type="password" placeholder="Temporary password" className="adm-input" required autoComplete="new-password" />
        <button className="adm-btn">Create</button>
      </form>
    </div>
  );
}
