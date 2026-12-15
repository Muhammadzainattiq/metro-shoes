"use client";

import { useEffect, useRef } from "react";
import { IconClose } from "@/components/icons";

/** Size-guide modal. Conversions come from the configurable size_guide table – none are invented. */
export function SizeGuideButton({ rows, beltNote }: { rows: { uk: string; eu: number }[]; beltNote?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    const close = (e: MouseEvent) => e.target === d && d?.close();
    d?.addEventListener("click", close);
    return () => d?.removeEventListener("click", close);
  }, []);
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="cursor-pointer text-[0.7rem] uppercase tracking-[0.22em] underline underline-offset-4">
        Size guide
      </button>
      <dialog ref={dialog} className="m-auto w-[min(92vw,520px)] bg-ivory p-0 text-espresso backdrop:bg-noir/40 open:animate-fade-up">
        <div className="flex items-center justify-between border-b hairline px-7 py-5">
          <h2 className="text-2xl">Size Guide</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close size guide" className="cursor-pointer"><IconClose /></button>
        </div>
        <div className="px-7 py-6">
          {beltNote ? (
            <table className="w-full text-left">
              <thead className="label"><tr><th className="pb-3 font-normal">Size</th><th className="pb-3 font-normal">Fits waist</th></tr></thead>
              <tbody className="divide-y divide-sand">
                <tr><td className="py-2.5">S</td><td>66–76 cm</td></tr>
                <tr><td className="py-2.5">M</td><td>76–86 cm</td></tr>
                <tr><td className="py-2.5">L</td><td>86–96 cm</td></tr>
              </tbody>
            </table>
          ) : (
            <>
              <table className="w-full text-left">
                <thead className="label"><tr><th className="pb-3 font-normal">UK</th><th className="pb-3 font-normal">EU</th></tr></thead>
                <tbody className="divide-y divide-sand">
                  {rows.map((r) => <tr key={r.uk}><td className="py-2">{r.uk}</td><td>{r.eu}</td></tr>)}
                </tbody>
              </table>
              <p className="note mt-5">
                Metro Shoes stocks UK sizes 3–8 (EU 36–41). Half sizes are offered only where a style is made in them; unavailable sizes are shown crossed out.
                Conversions follow our own size chart and are maintained by our team.
              </p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
