"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Role = "ORDER_HANDLER" | "WAREHOUSE" | "ADMIN";
const ALL: Role[] = ["ORDER_HANDLER", "WAREHOUSE", "ADMIN"];
const SECTIONS: { title: string; links: { href: string; label: string; roles: Role[] }[] }[] = [
  { title: "Operations", links: [
    { href: "/admin", label: "Dashboard", roles: ALL },
    { href: "/admin/orders", label: "Orders", roles: ALL },
    { href: "/admin/returns", label: "Returns", roles: ALL },
    { href: "/admin/customers", label: "Customers", roles: ["ORDER_HANDLER", "ADMIN"] },
  ] },
  { title: "Stock", links: [
    { href: "/admin/inventory", label: "Inventory", roles: ALL },
    { href: "/admin/inventory/movements", label: "Stock movements", roles: ALL },
    { href: "/admin/deliveries", label: "Deliveries & POS", roles: ["WAREHOUSE", "ADMIN"] },
  ] },
  { title: "Catalogue", links: [
    { href: "/admin/products", label: "Products", roles: ["ADMIN"] },
    { href: "/admin/categories", label: "Categories", roles: ["ADMIN"] },
    { href: "/admin/promotions", label: "Promotions", roles: ["ADMIN"] },
    { href: "/admin/rates", label: "Exchange rates", roles: ["ADMIN"] },
  ] },
  { title: "Administration", links: [
    { href: "/admin/reports", label: "Reports", roles: ["ADMIN"] },
    { href: "/admin/staff", label: "Staff", roles: ["ADMIN"] },
    { href: "/admin/settings", label: "Business rules", roles: ["ADMIN"] },
    { href: "/admin/logs", label: "Logs & messages", roles: ["ADMIN"] },
  ] },
];

export function AdminNav({ role, unread }: { role: Role; unread: number }) {
  const path = usePathname();
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-3 lg:block lg:space-y-5 lg:px-3 lg:pb-6">
      {SECTIONS.map((s) => {
        const links = s.links.filter((l) => l.roles.includes(role) || role === "ADMIN");
        if (!links.length) return null;
        return (
          <div key={s.title} className="contents lg:block">
            <p className="hidden px-2 pb-1.5 text-[0.6rem] uppercase tracking-[0.22em] text-ivory/35 lg:block">{s.title}</p>
            {links.map((l) => {
              const active = l.href === "/admin" ? path === "/admin" : path === l.href || (path.startsWith(l.href + "/") && !(l.href === "/admin/inventory" && path.startsWith("/admin/inventory/movements")));
              return (
                <Link key={l.href} href={l.href} className={`flex shrink-0 items-center justify-between rounded-sm px-2 py-1.5 text-[0.9rem] transition ${active ? "bg-ivory/10 text-ivory" : "hover:bg-ivory/5 hover:text-ivory"}`}>
                  {l.label}
                  {l.href === "/admin" && unread > 0 && <span className="ml-2 rounded-full bg-champagne px-1.5 text-[0.65rem] text-noir">{unread}</span>}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
