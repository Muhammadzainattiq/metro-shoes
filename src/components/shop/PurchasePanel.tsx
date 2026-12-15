"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { addToBagAction } from "@/app/(shop)/actions";
import type { FormState } from "@/lib/actions";

export interface PanelVariant { id: number; sku: string; colour: string; colourHex: string | null; size: string | null; material: string | null; available: number }

export function PurchasePanel({ variants, maxQty, lowThreshold, sizeType, sizeGuide }: { variants: PanelVariant[]; maxQty: number; lowThreshold: number; sizeType: "SHOE" | "BELT" | "NONE"; sizeGuide: React.ReactNode }) {
  const colours = useMemo(() => [...new Map(variants.map((v) => [v.colour, v])).values()], [variants]);
  const firstInStock = variants.find((v) => v.available > 0) ?? variants[0];
  const [colour, setColour] = useState(firstInStock?.colour);
  const materials = [...new Set(variants.filter((v) => v.colour === colour).map((v) => v.material).filter(Boolean))] as string[];
  const [material, setMaterial] = useState<string | null>(firstInStock?.material ?? null);
  const matching = variants.filter((v) => v.colour === colour && (materials.length < 2 || v.material === material));
  const hasSizes = sizeType !== "NONE" && matching.some((v) => v.size);
  const [size, setSize] = useState<string | null>(null);
  const selected = hasSizes ? matching.find((v) => v.size === size) : matching[0];
  const [qty, setQty] = useState(1);
  const [state, action, pending] = useActionState<FormState, FormData>(addToBagAction, {});
  const maxForSelected = selected ? Math.min(maxQty, selected.available) : maxQty;

  return (
    <form action={action} className="space-y-7">
      <input type="hidden" name="variantId" value={selected?.id ?? ""} />
      <input type="hidden" name="quantity" value={qty} />

      <fieldset>
        <legend className="label mb-3">Colour — <span className="normal-case tracking-normal text-espresso">{colour}</span></legend>
        <div className="flex flex-wrap gap-3">
          {colours.map((c) => {
            const any = variants.some((v) => v.colour === c.colour && v.available > 0);
            return (
              <button key={c.colour} type="button" onClick={() => { setColour(c.colour); setSize(null); setQty(1); const m = variants.find((v) => v.colour === c.colour)?.material ?? null; setMaterial(m); }} aria-pressed={colour === c.colour} title={`${c.colour}${any ? "" : " – out of stock"}`} className={`grid size-10 cursor-pointer place-items-center rounded-full border transition ${colour === c.colour ? "border-espresso" : "border-transparent hover:border-taupe"}`}>
                <span className={`size-7 rounded-full border border-sand ${any ? "" : "opacity-40"}`} style={{ background: c.colourHex ?? "#ccc" }} />
                <span className="sr-only">{c.colour}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {materials.length > 1 && (
        <fieldset>
          <legend className="label mb-3">Material</legend>
          <div className="flex flex-wrap gap-2">
            {materials.map((m) => (
              <button key={m} type="button" className="chip" aria-pressed={material === m} onClick={() => { setMaterial(m); setSize(null); }}>{m}</button>
            ))}
          </div>
        </fieldset>
      )}

      {hasSizes && (
        <fieldset>
          <div className="mb-3 flex items-center justify-between">
            <legend className="label">{sizeType === "SHOE" ? "Size (UK)" : "Size"}{size && <span className="normal-case tracking-normal text-espresso"> — {size}</span>}</legend>
            {sizeGuide}
          </div>
          <div className="flex flex-wrap gap-2">
            {matching.map((v) => (
              <button key={v.id} type="button" disabled={v.available === 0} aria-pressed={size === v.size} onClick={() => { setSize(v.size); setQty(1); }} className="chip" title={v.available === 0 ? "Out of stock" : undefined}>
                {v.size}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="min-h-6 text-sm" aria-live="polite">
        {selected ? (
          selected.available === 0 ? <span className="text-rose">Out of stock</span>
          : selected.available <= lowThreshold ? <span className="text-gold">Only {selected.available} left</span>
          : <span className="text-sage">In stock</span>
        ) : hasSizes ? <span className="text-cocoa">Please select a size</span> : null}
        {selected && <span className="ml-3 text-taupe">SKU {selected.sku}</span>}
      </div>

      <div className="flex items-stretch gap-3">
        <div className="flex items-center border border-sand">
          <button type="button" aria-label="Decrease quantity" className="h-full cursor-pointer px-4" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
          <span className="w-8 text-center" aria-live="polite">{qty}</span>
          <button type="button" aria-label="Increase quantity" className="h-full cursor-pointer px-4 disabled:opacity-30" disabled={qty >= maxForSelected} onClick={() => setQty(Math.min(maxForSelected, qty + 1))}>+</button>
        </div>
        <button className="btn flex-1" disabled={pending || !selected || selected.available === 0}>
          {pending ? "Adding…" : !selected && hasSizes ? "Select a size" : selected?.available === 0 ? "Out of stock" : "Add to bag"}
        </button>
      </div>
      <p className="note">Maximum {maxQty} per size and colour. Adding to your bag does not reserve stock.</p>

      {state.stamp && (state.ok ? (
        <div key={state.stamp} className="notice notice-ok animate-fade-up">
          {state.message} <Link href="/bag" className="ml-2 underline underline-offset-4">View bag</Link>
        </div>
      ) : (
        <div key={state.stamp} className="notice notice-error animate-fade-up">{state.error}</div>
      ))}
    </form>
  );
}
