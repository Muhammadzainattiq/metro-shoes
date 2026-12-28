import { getStaff } from "@/lib/auth/session";
import { salesReport } from "@/lib/services/reports";
import { reorderReport } from "@/lib/services/inventory";
import { movementHistory } from "@/lib/services/admin";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // quote, and neutralise spreadsheet formulas
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n");
const money = (minor: number) => (minor / 100).toFixed(2);

/** CSV downloads for staff (A14 reports). */
export async function GET(request: Request) {
  const staff = await getStaff();
  if (!staff) return new Response("Sign in required", { status: 401 });
  const url = new URL(request.url);
  const type = url.searchParams.get("type");
  let body: string;
  let name: string;
  if (type === "sales") {
    if (staff.role !== "ADMIN") return new Response("Forbidden", { status: 403 });
    const from = url.searchParams.get("from") ?? "2000-01-01";
    const to = url.searchParams.get("to") ?? new Date().toISOString().slice(0, 10);
    const r = await salesReport(new Date(`${from}T00:00:00`).toISOString(), new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000).toISOString());
    body = csv([["order_number", "placed_at", "status", "country", "currency", "payment_method", "customer", "goods_total", "discounts", "delivery", "cod_fee", "tax_included", "order_total"],
      ...r.rows.map((o) => [o.order_number, o.placed_at, o.status, o.country, o.currency, o.payment_method, o.customer, money(o.goods_total), money(o.discounts), money(o.delivery_fee), money(o.cod_fee), money(o.tax_included), money(o.order_total)])]);
    name = `sales-${from}-to-${to}.csv`;
  } else if (type === "reorder") {
    body = csv([["sku", "product", "colour", "size", "on_hand", "reserved", "available", "sold_last_30_days"], ...(await reorderReport()).map((r) => [r.sku, r.productName, r.colour, r.sizeLabel, r.onHand, r.reserved, r.available, r.sold30])]);
    name = "reorder-report.csv";
  } else if (type === "movements") {
    body = csv([["when", "sku", "event", "on_hand_change", "reserved_change", "on_hand_after", "reserved_after", "order", "by", "reason"],
      ...(await movementHistory(undefined, 5000)).map((m) => [m.created_at, m.sku, m.movement_type, m.on_hand_change, m.reserved_change, m.on_hand_after, m.reserved_after, m.order_number, m.actor_label, m.reason])]);
    name = "stock-movements.csv";
  } else return new Response("Unknown report", { status: 400 });
  return new Response("﻿" + body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"` } });
}
