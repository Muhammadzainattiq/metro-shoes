"use client";

import { useRouter, usePathname } from "next/navigation";
import { useRef, useState } from "react";
import type { Facets } from "@/lib/services/catalogue";

export interface FilterValues {
  sub: string[];
  size: string[];
  colour: string[];
  min: string;
  max: string;
  instock: boolean;
  sort: string;
  q?: string;
  category?: string;
}

const SORTS = [
  ["newest", "Newest"],
  ["best-selling", "Best selling"],
  ["price-asc", "Price: low to high"],
  ["price-desc", "Price: high to low"],
] as const;

/** Filter & sort panel – a plain GET form, submitted automatically on change. */
export function Filters({ facets, values, total, currencySymbol, showSubs }: { facets: Facets; values: FilterValues; total: number; currencySymbol: string; showSubs: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);

  const submit = () => {
    const fd = new FormData(form.current!);
    const params = new URLSearchParams();
    for (const [k, v] of fd.entries()) if (typeof v === "string" && v !== "") params.append(k, v);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };
  const active = values.sub.length + values.size.length + values.colour.length + (values.min ? 1 : 0) + (values.max ? 1 : 0) + (values.instock ? 1 : 0);

  return (
    <form ref={form} onChange={submit} onSubmit={(e) => { e.preventDefault(); submit(); }} className="mb-10">
      {values.q && <input type="hidden" name="q" value={values.q} />}
      {values.category && <input type="hidden" name="category" value={values.category} />}
      <div className="flex flex-wrap items-center justify-between gap-4 border-y hairline py-4">
        <button type="button" onClick={() => setOpen(!open)} className="cursor-pointer text-[0.7rem] uppercase tracking-[0.26em]" aria-expanded={open}>
          {open ? "Hide filters" : "Filter"} {active > 0 && <span className="text-gold">({active})</span>}
        </button>
        <span className="note">{total} {total === 1 ? "piece" : "pieces"}</span>
        <label className="flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.2em]">
          Sort
          <select name="sort" defaultValue={values.sort} className="field !w-auto !py-1 normal-case tracking-normal">
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <div className={`grid transition-[grid-template-rows] duration-500 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden">
          <div className="grid gap-10 py-8 md:grid-cols-2 lg:grid-cols-4">
            {showSubs && facets.subcategories.length > 1 && (
              <fieldset>
                <legend className="label mb-4">Category</legend>
                <div className="space-y-2">
                  {facets.subcategories.map((s) => (
                    <label key={s.slug} className="flex cursor-pointer items-center gap-3">
                      <input type="checkbox" name="sub" value={s.slug} defaultChecked={values.sub.includes(s.slug)} className="accent-espresso" />
                      {s.name} <span className="text-taupe">({s.count})</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {facets.sizes.length > 0 && (
              <fieldset>
                <legend className="label mb-4">Size (UK)</legend>
                <div className="flex flex-wrap gap-2">
                  {facets.sizes.map((s) => (
                    <label key={s} className="cursor-pointer">
                      <input type="checkbox" name="size" value={s} defaultChecked={values.size.includes(s)} className="peer sr-only" />
                      <span className="chip peer-checked:border-espresso peer-checked:bg-espresso peer-checked:text-ivory peer-focus-visible:outline peer-focus-visible:outline-champagne">{s}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <fieldset>
              <legend className="label mb-4">Colour</legend>
              <div className="grid grid-cols-2 gap-2">
                {facets.colours.map((c) => (
                  <label key={c.name} className="flex cursor-pointer items-center gap-2.5 text-[0.95rem]">
                    <input type="checkbox" name="colour" value={c.name} defaultChecked={values.colour.includes(c.name)} className="accent-espresso" />
                    <span className="size-3.5 rounded-full border border-sand" style={{ background: c.hex ?? "#ccc" }} />
                    {c.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="label mb-4">Price ({currencySymbol})</legend>
              <div className="flex items-center gap-3">
                <input name="min" inputMode="numeric" placeholder={String(Math.floor(facets.priceRange[0] / 100))} defaultValue={values.min} className="field" aria-label="Minimum price" onChange={(e) => e.stopPropagation()} onBlur={submit} />
                <span>–</span>
                <input name="max" inputMode="numeric" placeholder={String(Math.ceil(facets.priceRange[1] / 100))} defaultValue={values.max} className="field" aria-label="Maximum price" onChange={(e) => e.stopPropagation()} onBlur={submit} />
              </div>
              <label className="mt-6 flex cursor-pointer items-center gap-3">
                <input type="checkbox" name="instock" value="1" defaultChecked={values.instock} className="accent-espresso" /> In stock only
              </label>
              {active > 0 && (
                <button type="button" className="mt-6 cursor-pointer text-[0.7rem] uppercase tracking-[0.24em] underline underline-offset-4" onClick={() => router.replace(`${pathname}${values.q ? `?q=${encodeURIComponent(values.q)}` : ""}`, { scroll: false })}>
                  Clear all filters
                </button>
              )}
            </fieldset>
          </div>
        </div>
      </div>
    </form>
  );
}
