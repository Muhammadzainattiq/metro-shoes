import fs from "node:fs";
import path from "node:path";
import { db, nowIso, storageDir } from "@/lib/db";

/**
 * Email and SMS are SIMULATED: no external email/SMS provider is configured
 * for this academic build. Every message is stored in the notifications
 * table (visible to staff at /admin/notifications and to the customer under
 * My Account › Messages) and also written as a text file to storage/outbox
 * so it can be inspected exactly as it would have been sent.
 */

export async function notifyCustomer(params: {
  customerId: number;
  subject: string;
  email: string;
  sms?: string;
  orderId?: number | null;
}) {
  const customer = await db().prepare("SELECT email, mobile, full_name FROM customers WHERE id = ?").get(params.customerId) as
    | { email: string; mobile: string; full_name: string }
    | undefined;
  if (!customer) return;
  const insert = db().prepare(
    `INSERT INTO notifications (customer_id, channel, recipient, subject, body, order_id, delivery_mode, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'SIMULATED', ?)`,
  );
  const at = nowIso();
  const emailBody = `Dear ${customer.full_name},\n\n${params.email}\n\nWith warm regards,\nMetro Shoes`;
  await insert.run(params.customerId, "EMAIL", customer.email, params.subject, emailBody, params.orderId ?? null, at);
  if (params.sms) await insert.run(params.customerId, "SMS", customer.mobile, params.subject, `Metro Shoes: ${params.sms}`, params.orderId ?? null, at);
  try {
    const dir = storageDir("outbox");
    const stamp = at.replace(/[:.]/g, "-");
    fs.writeFileSync(
      path.join(dir, `${stamp}-email-${params.customerId}.txt`),
      `To: ${customer.email}\nSubject: ${params.subject}\nDate: ${at}\nX-Delivery: SIMULATED\n\n${emailBody}\n`,
    );
    if (params.sms) fs.writeFileSync(path.join(dir, `${stamp}-sms-${params.customerId}.txt`), `To: ${customer.mobile}\nX-Delivery: SIMULATED\n\nMetro Shoes: ${params.sms}\n`);
  } catch {
    /* the database copy is authoritative */
  }
}

export type AlertType = "NEW_ORDER" | "LOW_STOCK" | "AUTO_CANCELLED" | "PAYMENT" | "RETURN" | "SYSTEM_ERROR";

export async function staffAlert(type: AlertType, message: string, refs: { orderId?: number | null; variantId?: number | null } = {}) {
  await db()
    .prepare("INSERT INTO staff_alerts (type, message, order_id, variant_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(type, message, refs.orderId ?? null, refs.variantId ?? null, nowIso());
}
