import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db, nowIso, storageDir } from "@/lib/db";

/**
 * Graceful failure (general requirements):
 *  - every unexpected error is logged with its diagnostic data to the
 *    diagnostic_logs table at the point of error;
 *  - if the database cannot be reached (in production it is a network
 *    service), the same record is written to the local file system under
 *    storage/logs instead, so nothing is lost.
 * Sensitive fields (passwords, card numbers, security codes, tokens) are
 * removed before anything is written.
 */

const SENSITIVE = /pass(word)?|card|cvv|cvc|security|token|secret|pan/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[depth]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  if (typeof value === "string" && /\b\d{12,19}\b/.test(value)) return value.replace(/\b\d{12,19}\b/g, "[redacted-number]");
  return value;
}

export interface DiagnosticInput {
  level?: "ERROR" | "WARN" | "INFO";
  source: string;
  message: string;
  stack?: string | null;
  context?: unknown;
  userType?: "customer" | "staff" | null;
  userId?: number | null;
  path?: string | null;
}

export function fileLog(record: Record<string, unknown>) {
  const file = path.join(storageDir("logs"), `diagnostics-${new Date().toISOString().slice(0, 10)}.log`);
  fs.appendFileSync(file, JSON.stringify(record) + "\n", "utf8");
  return file;
}

export async function logDiagnostic(input: DiagnosticInput): Promise<string> {
  const reference = `ERR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const record = {
    reference,
    level: input.level ?? "ERROR",
    source: input.source,
    message: input.message.slice(0, 2000),
    stack: input.stack?.slice(0, 8000) ?? null,
    context: input.context === undefined ? null : JSON.stringify(redact(input.context)),
    user_type: input.userType ?? null,
    user_id: input.userId ?? null,
    path: input.path ?? null,
    created_at: nowIso(),
  };
  try {
    await db()
      .prepare(
        `INSERT INTO diagnostic_logs (reference, level, source, message, stack, context, user_type, user_id, path, created_at)
         VALUES (@reference, @level, @source, @message, @stack, @context, @user_type, @user_id, @path, @created_at)`,
      )
      .run(record);
  } catch (dbError) {
    // Database/network unavailable – fall back to the local file system.
    try {
      fileLog({ ...record, fallback_reason: dbError instanceof Error ? dbError.message : String(dbError) });
    } catch {
      console.error("[diagnostics] could not write fallback log", record);
    }
  }
  if (record.level === "ERROR") console.error(`[${reference}] ${input.source}: ${input.message}`);
  return reference;
}

export async function logError(error: unknown, source: string, extra: Omit<DiagnosticInput, "source" | "message" | "stack"> = {}): Promise<string> {
  const err = error instanceof Error ? error : new Error(String(error));
  return await logDiagnostic({ ...extra, source, message: err.message, stack: err.stack ?? null });
}
