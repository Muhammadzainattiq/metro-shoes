import { requireStaff } from "@/lib/auth/session";
import { getSettings, SETTING_DESCRIPTIONS, DEFAULT_SETTINGS, type BusinessSettings } from "@/lib/settings";
import { saveSettingAction } from "@/app/admin/actions";
import { Back, Flash, PageHead, type SP } from "@/components/admin/ui";

export const metadata = { title: "Business rules" };

export default async function SettingsAdmin({ searchParams }: { searchParams: SP }) {
  await requireStaff(["ADMIN"]);
  const sp = await searchParams;
  const s = await getSettings();
  const keys = Object.keys(DEFAULT_SETTINGS) as (keyof BusinessSettings)[];
  return (
    <div className="max-w-5xl">
      <PageHead title="Business rules" sub="Every Annexe A threshold is a setting — nothing is hard-coded. Money values are in minor units (paisa / pence); percentages in basis points (100 = 1%). Changes are audited." />
      <Flash sp={sp} />
      <div className="adm-card !p-0">
        {keys.map((k) => {
          const v = s[k];
          return (
            <form key={k} action={saveSettingAction} className="grid items-center gap-2 border-b border-[#efeae2] px-4 py-2.5 md:grid-cols-[1.3fr_1fr_auto]">
              <Back to="/admin/settings" /><input type="hidden" name="key" value={k} />
              <div><p className="text-sm">{k}</p><p className="text-xs text-cocoa">{SETTING_DESCRIPTIONS[k]}</p></div>
              {typeof v === "boolean" ? (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="value" defaultChecked={v} /> Enabled</label>
              ) : typeof v === "object" ? (
                <textarea name="value" defaultValue={JSON.stringify(v)} rows={2} className="adm-input font-mono text-xs" />
              ) : (
                <input name="value" defaultValue={String(v)} className="adm-input" />
              )}
              <button className="adm-btn adm-btn-ghost !py-1">Save</button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
