"use client";

/** Region / currency switcher – submits its parent form on change. */
export function RegionSelect({ region, className = "" }: { region: "PK" | "UK"; className?: string }) {
  return (
    <label className={`flex items-center gap-2 text-[0.68rem] uppercase tracking-[0.2em] ${className}`}>
      <span className="sr-only">Shipping region and currency</span>
      <select
        name="region"
        defaultValue={region}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="cursor-pointer bg-transparent pr-1 uppercase tracking-[0.2em] focus:outline-none"
      >
        <option value="PK">Pakistan · PKR</option>
        <option value="UK">United Kingdom · GBP</option>
      </select>
    </label>
  );
}
