import { db, nowIso } from "@/lib/db";
import { SYSTEM } from "@/lib/errors";
import { cancelOrder, getOrderById } from "@/lib/services/orders";
import { staffAlert } from "@/lib/services/notifications";
import { getActiveRate } from "@/lib/services/exchange";
import { logError } from "@/lib/services/diagnostics";

/**
 * Scheduled jobs. Run every minute by src/instrumentation.ts, and on demand
 * from /admin (Run scheduled jobs). Each job is idempotent.
 *
 *  • A10: cancel orders not confirmed within 24 h (48 h for bank transfer),
 *    releasing stock and refunding any card payment.
 *  • A9: cancel bank-transfer orders not paid within 48 h.
 *  • A3: purge expired carts (30 days logged-in, guest carts after 2 days).
 *  • A4: refresh the exchange rate when it is older than 24 h.
 *  • housekeeping: expired sessions, rate locks and tokens.
 */
export interface JobReport {
  autoCancelled: string[];
  unpaidCancelled: string[];
  cartsPurged: number;
  sessionsPurged: number;
  rate: string;
}

export async function runScheduledJobs(now = new Date()): Promise<JobReport> {
  const report: JobReport = { autoCancelled: [], unpaidCancelled: [], cartsPurged: 0, sessionsPurged: 0, rate: "unchanged" };
  const t = nowIso(now);

  const overdue = await db()
    .prepare("SELECT id, order_number FROM orders WHERE status = 'AWAITING_CONFIRMATION' AND confirmation_deadline <= ?")
    .all(t) as { id: number; order_number: string }[];
  for (const o of overdue) {
    try {
      const ord = (await getOrderById(o.id))!;
      await cancelOrder(o.id, SYSTEM, ord.contact_attempts > 0 ? `Automatically cancelled: not confirmed within the time limit after ${ord.contact_attempts} contact attempt(s)` : "Automatically cancelled: not confirmed within the time limit");
      await staffAlert("AUTO_CANCELLED", `Order ${o.order_number} was cancelled automatically (not confirmed in time). Stock released.`, { orderId: o.id });
      report.autoCancelled.push(o.order_number);
    } catch (e) {
      await logError(e, "job:auto-cancel", { context: { order: o.order_number } });
    }
  }

  const unpaid = await db()
    .prepare(
      "SELECT id, order_number FROM orders WHERE payment_method = 'BANK_TRANSFER' AND payment_status = 'PENDING' AND payment_deadline <= ? AND status IN ('AWAITING_CONFIRMATION','CONFIRMED')",
    )
    .all(t) as { id: number; order_number: string }[];
  for (const o of unpaid) {
    try {
      await cancelOrder(o.id, SYSTEM, "Automatically cancelled: bank transfer not received within 48 hours");
      await staffAlert("AUTO_CANCELLED", `Order ${o.order_number} was cancelled automatically (bank transfer not received).`, { orderId: o.id });
      report.unpaidCancelled.push(o.order_number);
    } catch (e) {
      await logError(e, "job:unpaid-cancel", { context: { order: o.order_number } });
    }
  }

  report.cartsPurged = (await db().prepare("DELETE FROM carts WHERE expires_at <= ?").run(t)).changes;
  report.sessionsPurged = (await db().prepare("DELETE FROM sessions WHERE expires_at <= ?").run(t)).changes;
  await db().prepare("DELETE FROM checkout_locks WHERE expires_at <= ? AND used_at IS NULL").run(nowIso(new Date(now.getTime() - 86_400_000)));
  await db().prepare("DELETE FROM auth_tokens WHERE expires_at <= ?").run(nowIso(new Date(now.getTime() - 7 * 86_400_000)));

  try {
    const rate = await getActiveRate({ now });
    report.rate = rate ? `${rate.kind} ${(rate.rate4 / 10_000).toFixed(4)} (${rate.status})` : "none – UK checkout disabled";
  } catch (e) {
    await logError(e, "job:exchange-rate");
  }

  await db()
    .prepare("INSERT INTO job_runs (name, last_run_at, last_result) VALUES ('scheduled', ?, ?) ON CONFLICT(name) DO UPDATE SET last_run_at = excluded.last_run_at, last_result = excluded.last_result")
    .run(t, JSON.stringify(report));
  return report;
}

export async function lastJobRun() {
  return await db().prepare("SELECT last_run_at, last_result FROM job_runs WHERE name = 'scheduled'").get() as { last_run_at: string; last_result: string } | undefined;
}
