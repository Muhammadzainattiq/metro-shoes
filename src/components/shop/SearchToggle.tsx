"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconClose, IconSearch } from "@/components/icons";

const SUGGESTIONS = ["Bridal heels", "Block heel sandals", "Ankle boots", "Leather tote", "Silk scarf", "Gold earrings"];

export function SearchToggle() {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const go = (q: string) => {
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Search" className="cursor-pointer">
        <IconSearch />
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] animate-fade-in bg-noir/30" onClick={() => setOpen(false)}>
          <div className="bg-ivory animate-fade-up" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search the collection">
            <form
              className="container-lux flex items-center gap-4 py-8"
              onSubmit={(e) => {
                e.preventDefault();
                const q = input.current?.value.trim();
                if (q) go(q);
              }}
            >
              <IconSearch className="size-6 text-cocoa" />
              <input ref={input} name="q" placeholder="Search shoes, handbags, accessories…" className="w-full bg-transparent text-2xl focus:outline-none md:text-3xl" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close search" className="cursor-pointer"><IconClose className="size-6" /></button>
            </form>
            <div className="container-lux flex flex-wrap gap-3 pb-8">
              <span className="eyebrow mr-2 self-center">Popular</span>
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => go(s)} className="chip cursor-pointer text-sm">{s}</button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
