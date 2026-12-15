"use client";

import { useEffect, useState, useTransition } from "react";
import { restoreBagAction } from "@/app/(shop)/actions";

const KEY = "ms_bag_cache";

/**
 * Keeps a copy of the bag in the browser. If a failure empties or loses the server
 * bag, the customer can restore it (items are re-validated against stock).
 */
export function BagCache({ items }: { items: { variantId: number; quantity: number }[] }) {
  const [cached, setCached] = useState<{ variantId: number; quantity: number }[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const serialised = JSON.stringify(items);

  useEffect(() => {
    if (items.length > 0) {
      localStorage.setItem(KEY, JSON.stringify({ items, at: Date.now() }));
      // localStorage only exists after mount, so syncing from it here is intentional
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCached(null);
    } else {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { items: { variantId: number; quantity: number }[]; at: number } | null;
         
        if (saved?.items?.length && Date.now() - saved.at < 2 * 86_400_000) setCached(saved.items);
      } catch { /* ignore */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialised]);

  if (result) return <p className="notice notice-ok mb-8">{result}</p>;
  if (!cached) return null;
  return (
    <div className="notice mb-8 flex flex-wrap items-center justify-between gap-4">
      <span>We saved a copy of your previous bag ({cached.length} {cached.length === 1 ? "item" : "items"}) on this device.</span>
      <span className="flex gap-4">
        <button type="button" className="cursor-pointer underline underline-offset-4" disabled={pending} onClick={() => start(async () => {
          const r = await restoreBagAction(cached);
          localStorage.removeItem(KEY);
          setResult(`Restored ${r.restored} ${r.restored === 1 ? "item" : "items"}${r.skipped ? ` (${r.skipped} no longer available)` : ""}.`);
        })}>{pending ? "Restoring…" : "Restore bag"}</button>
        <button type="button" className="cursor-pointer text-cocoa" onClick={() => { localStorage.removeItem(KEY); setCached(null); }}>Dismiss</button>
      </span>
    </div>
  );
}

export function ClearBagCache() {
  useEffect(() => localStorage.removeItem(KEY), []);
  return null;
}
