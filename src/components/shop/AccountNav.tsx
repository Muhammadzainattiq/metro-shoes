"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/account", "Overview"],
  ["/account/orders", "Orders & returns"],
  ["/account/addresses", "Addresses"],
  ["/wishlist", "Wishlist"],
  ["/bag", "Saved bag"],
  ["/account/messages", "Messages"],
] as const;

export function AccountNav() {
  const path = usePathname();
  return (
    <nav aria-label="Account" className="no-scrollbar flex gap-6 overflow-x-auto border-b hairline pb-3 lg:flex-col lg:gap-4 lg:border-0">
      {LINKS.map(([href, label]) => {
        const active = href === "/account" ? path === href : path.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`link-u shrink-0 text-[0.98rem] ${active ? "text-espresso" : "text-cocoa"}`}>{label}</Link>;
      })}
    </nav>
  );
}
