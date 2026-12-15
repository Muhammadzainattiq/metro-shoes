"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { IconChevron, IconClose, IconMenu } from "@/components/icons";

interface Item { label: string; href: string; children?: { label: string; href: string }[] }

export function MobileNav({ items, signedIn }: { items: Item[]; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const pathname = usePathname();

  // close the drawer when the route changes (adjust state during render, no effect needed)
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button type="button" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} className="cursor-pointer">
        <IconMenu className="size-6" />
      </button>
      <div className={`fixed inset-0 z-[70] transition-opacity duration-300 ${open ? "visible opacity-100" : "invisible opacity-0"}`}>
        <div className="absolute inset-0 bg-noir/35" onClick={() => setOpen(false)} />
        <aside className={`absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-ivory transition-transform duration-500 ease-[cubic-bezier(.22,.61,.36,1)] ${open ? "translate-x-0" : "-translate-x-full"}`} aria-label="Menu">
          <div className="flex items-center justify-between border-b hairline px-6 py-5">
            <span className="uppercase tracking-[0.4em]">Metro</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="cursor-pointer"><IconClose className="size-6" /></button>
          </div>
          <nav className="flex-1 overflow-y-auto px-6 py-4">
            <ul>
              {items.map((item) => (
                <li key={item.href} className="border-b hairline">
                  {item.children ? (
                    <>
                      <button type="button" onClick={() => setExpanded(expanded === item.href ? null : item.href)} className="flex w-full cursor-pointer items-center justify-between py-4 text-left text-lg" aria-expanded={expanded === item.href}>
                        {item.label}
                        <IconChevron className={`size-4 transition-transform duration-300 ${expanded === item.href ? "rotate-90" : ""}`} />
                      </button>
                      <div className={`grid transition-[grid-template-rows] duration-400 ${expanded === item.href ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                        <ul className="overflow-hidden">
                          <li><Link href={item.href} className="block py-2 pl-4 text-gold">View all</Link></li>
                          {item.children.map((c) => (
                            <li key={c.href}><Link href={c.href} className="block py-2 pl-4 text-cocoa">{c.label}</Link></li>
                          ))}
                          <li className="h-3" />
                        </ul>
                      </div>
                    </>
                  ) : (
                    <Link href={item.href} className={`block py-4 text-lg ${item.label === "Sale" ? "text-rose" : ""}`}>{item.label}</Link>
                  )}
                </li>
              ))}
            </ul>
            <ul className="mt-6 space-y-3 text-[0.75rem] uppercase tracking-[0.22em] text-cocoa">
              <li><Link href={signedIn ? "/account" : "/login"}>{signedIn ? "My account" : "Sign in / Register"}</Link></li>
              <li><Link href="/wishlist">Wishlist</Link></li>
              <li><Link href="/bag">Shopping bag</Link></li>
              <li><Link href="/size-guide">Size guide</Link></li>
              <li><Link href="/delivery-returns">Delivery & returns</Link></li>
            </ul>
          </nav>
        </aside>
      </div>
    </div>
  );
}
