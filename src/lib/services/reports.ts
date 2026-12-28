import { db } from "@/lib/db";
import { gbpToPkr } from "@/lib/money";
import { STATUS_LABEL, type OrderStatus } from "@/lib/services/orders";
import { reorderReport } from "@/lib/services/inventory";

/** Staff dashboard and sales reports – Annexe A14. All sales are expressed in PKR (GBP converted at each order's locked rate). */

interface OrderLite {
  id: number;
  order_number: string;
  status: OrderStatus;
  currency: "PKR" | "GBP";
  exchange_rate4: number | null;
  order_total: number;
  goods_total: number;
  placed_at: string;
  confirmed_at: string | null;
  confirmation_deadline: string;
  payment_method: string;
  customer_name: string;
}

const toPkr = (amount: number, currency: "PKR" | "GBP", rate4: number | null) => (currency === "GBP" && rate4 ? gbpToPkr(amount, rate4) : amount);

async function orders(sinceIso?: string): Promise<OrderLite[]> {
  return await db()
    .prepare(
      `SELECT o.id, o.order_number, o.status, o.currency, o.exchange_rate4, o.order_total, o.goods_total, o.placed_at, o.confirmed_at,
              o.confirmation_deadline, o.payment_method, c.full_name AS customer_name
         FROM orders o JOIN customers c ON c.id = o.customer_id ${sinceIso ? "WHERE o.placed_at >= ?" : ""}`,
    )
    .all(...(sinceIso ? [sinceIso] : [])) as OrderLite[];
}

const isSale = (o: OrderLite) => o.status !== "CANCELLED";

export async function dashboardMetrics(now = new Date()) {
  const [all, categorySales, bestSellers, reorder, stageDurations] = await Promise.all([
    orders(),
    salesByCategory(),
    topProducts(10),
    reorderReport(),
    averageStageDurations(),
  ]);
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  const byStatus = Object.keys(STATUS_LABEL).map((s) => ({ status: s as OrderStatus, label: STATUS_LABEL[s as OrderStatus], count: all.filter((o) => o.status === s).length }));
  const sales = all.filter(isSale);
  const totalSales = sales.reduce((s, o) => s + toPkr(o.order_total, o.currency, o.exchange_rate4), 0);
  const todaySales = sales.filter((o) => new Date(o.placed_at) >= startOfDay).reduce((s, o) => s + toPkr(o.order_total, o.currency, o.exchange_rate4), 0);
  const weekSales = sales.filter((o) => new Date(o.placed_at) >= weekAgo).reduce((s, o) => s + toPkr(o.order_total, o.currency, o.exchange_rate4), 0);

  const daily: { date: string; total: number; orders: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(startOfDay.getTime() - i * 86_400_000);
    const next = new Date(d.getTime() + 86_400_000);
    const day = sales.filter((o) => new Date(o.placed_at) >= d && new Date(o.placed_at) < next);
    daily.push({ date: d.toISOString().slice(0, 10), total: day.reduce((s, o) => s + toPkr(o.order_total, o.currency, o.exchange_rate4), 0), orders: day.length });
  }

  const awaiting = all
    .filter((o) => o.status === "AWAITING_CONFIRMATION")
    .sort((a, b) => a.confirmation_deadline.localeCompare(b.confirmation_deadline))
    .map((o) => ({ ...o, minutesLeft: Math.round((new Date(o.confirmation_deadline).getTime() - now.getTime()) / 60_000) }));

  const decided = all.filter((o) => o.confirmed_at || o.status === "CANCELLED");
  const confirmedCount = all.filter((o) => o.confirmed_at).length;
  const cancelledCount = all.filter((o) => o.status === "CANCELLED").length;

  return {
    totalOrders: all.length,
    byStatus,
    totalSales,
    todaySales,
    weekSales,
    daily,
    awaiting,
    confirmedPct: decided.length ? Math.round((confirmedCount / decided.length) * 1000) / 10 : 0,
    cancelledPct: all.length ? Math.round((cancelledCount / all.length) * 1000) / 10 : 0,
    confirmedCount,
    cancelledCount,
    salesByCategory: categorySales,
    topProducts: bestSellers,
    lowStock: reorder.slice(0, 12),
    stageDurations,
  };
}

export async function salesByCategory(sinceIso?: string) {
  const rows = await db()
    .prepare(
      `SELECT oi.category_slug, oi.line_total, oi.line_discount, oi.quantity, o.currency, o.exchange_rate4
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.status <> 'CANCELLED' ${sinceIso ? "AND o.placed_at >= ?" : ""}`,
    )
    .all(...(sinceIso ? [sinceIso] : [])) as { category_slug: string; line_total: number; line_discount: number; quantity: number; currency: "PKR" | "GBP"; exchange_rate4: number | null }[];
  const map = new Map<string, { category: string; total: number; units: number }>();
  for (const r of rows) {
    const e = map.get(r.category_slug) ?? { category: r.category_slug, total: 0, units: 0 };
    e.total += toPkr(r.line_total - r.line_discount, r.currency, r.exchange_rate4);
    e.units += r.quantity;
    map.set(r.category_slug, e);
  }
  return ["shoes", "handbags", "accessories"].map((c) => map.get(c) ?? { category: c, total: 0, units: 0 });
}

export async function topProducts(limit = 10, sinceIso?: string) {
  return await db()
    .prepare(
      `SELECT oi.product_id, MAX(oi.product_name) AS product_name, p.code, p.slug, SUM(oi.quantity) AS units,
              (SELECT url FROM product_images WHERE product_id = oi.product_id ORDER BY sort_order LIMIT 1) AS image
         FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
        WHERE o.status <> 'CANCELLED' ${sinceIso ? "AND o.placed_at >= ?" : ""}
        GROUP BY oi.product_id, p.id ORDER BY units DESC, oi.product_id DESC LIMIT ?`,
    )
    .all(...(sinceIso ? [sinceIso, limit] : [limit])) as { product_id: number; product_name: string; code: string; slug: string; units: number; image: string | null }[];
}

/** Average time spent in each processing stage, from the status history. */
export async function averageStageDurations() {
  const rows = await db().prepare("SELECT order_id, from_status, to_status, created_at FROM order_status_history WHERE from_status IS NULL OR from_status <> to_status ORDER BY order_id, created_at, id").all() as {
    order_id: number;
    from_status: OrderStatus | null;
    to_status: OrderStatus;
    created_at: string;
  }[];
  const totals = new Map<OrderStatus, { ms: number; n: number }>();
  for (let i = 0; i < rows.length - 1; i++) {
    const cur = rows[i];
    const next = rows[i + 1];
    if (cur.order_id !== next.order_id) continue;
    const ms = new Date(next.created_at).getTime() - new Date(cur.created_at).getTime();
    const e = totals.get(cur.to_status) ?? { ms: 0, n: 0 };
    e.ms += ms;
    e.n += 1;
    totals.set(cur.to_status, e);
  }
  const stages: OrderStatus[] = ["AWAITING_CONFIRMATION", "CONFIRMED", "PICKING_PACKING", "DISPATCHED", "OUT_FOR_DELIVERY", "NOT_DELIVERED", "RETURN_REQUESTED", "RETURN_RECEIVED"];
  return stages.map((s) => {
    const e = totals.get(s);
    return { status: s, label: STATUS_LABEL[s], hours: e && e.n ? Math.round((e.ms / e.n / 3_600_000) * 10) / 10 : null, samples: e?.n ?? 0 };
  });
}

export async function salesReport(fromIso: string, toIso: string) {
  const rows = await db()
    .prepare(
      `SELECT o.order_number, o.placed_at, o.status, o.country, o.currency, o.exchange_rate4, o.payment_method, o.goods_total, o.delivery_fee, o.cod_fee,
              o.order_total, o.tax_included, o.bundle_discount + o.loyalty_discount + o.promo_discount AS discounts, c.full_name AS customer
         FROM orders o JOIN customers c ON c.id = o.customer_id
        WHERE o.placed_at >= ? AND o.placed_at < ? ORDER BY o.placed_at`,
    )
    .all(fromIso, toIso) as {
    order_number: string;
    placed_at: string;
    status: OrderStatus;
    country: string;
    currency: "PKR" | "GBP";
    exchange_rate4: number | null;
    payment_method: string;
    goods_total: number;
    delivery_fee: number;
    cod_fee: number;
    order_total: number;
    tax_included: number;
    discounts: number;
    customer: string;
  }[];
  const live = rows.filter((r) => r.status !== "CANCELLED");
  return {
    rows,
    summary: {
      orders: rows.length,
      cancelled: rows.length - live.length,
      pkrSales: live.filter((r) => r.currency === "PKR").reduce((s, r) => s + r.order_total, 0),
      gbpSales: live.filter((r) => r.currency === "GBP").reduce((s, r) => s + r.order_total, 0),
      totalPkrEquivalent: live.reduce((s, r) => s + toPkr(r.order_total, r.currency, r.exchange_rate4), 0),
      taxPkr: live.filter((r) => r.currency === "PKR").reduce((s, r) => s + r.tax_included, 0),
      vatGbp: live.filter((r) => r.currency === "GBP").reduce((s, r) => s + r.tax_included, 0),
    },
    byCategory: await salesByCategory(fromIso),
    top: await topProducts(10, fromIso),
  };
}
