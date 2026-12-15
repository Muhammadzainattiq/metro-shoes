"use client";

export function QtySelect({ value, max }: { value: number; max: number }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="label">Qty</span>
      <select name="quantity" defaultValue={value} onChange={(e) => e.currentTarget.form?.requestSubmit()} className="field !w-16 !py-1">
        {Array.from({ length: Math.max(max, 1) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
