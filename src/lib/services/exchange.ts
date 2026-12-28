import { addHours, addMinutes, db, nowIso } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { logDiagnostic } from "@/lib/services/diagnostics";

/**
 * Exchange rates – Annexe A4.
 *
 *  • A LIVE rate is fetched from open.er-api.com (ExchangeRate-API's free
 *    endpoint, no key required) and refreshed at least every 24 hours.
 *  • If it cannot be fetched, the last stored LIVE/MANUAL rate is used while
 *    it is less than 72 hours old.
 *  • Otherwise, if the Administrator has enabled it, a clearly labelled
 *    DEMONSTRATION rate is used (never presented as live). With the demo
 *    rate disabled, UK checkout is switched off with a clear message.
 *  • The rate is locked for 30 minutes when the customer starts checkout.
 */

export const LIVE_SOURCE_URL = "https://open.er-api.com/v6/latest/GBP";

export interface RateRow {
  id: number;
  rate4: number;
  source: string;
  kind: "LIVE" | "MANUAL" | "DEMO";
  fetched_at: string;
}

export interface ActiveRate extends RateRow {
  status: "CURRENT" | "STORED" | "DEMO";
  ageHours: number;
  notice: string | null;
}

const ageHours = (iso: string, now: Date) => (now.getTime() - new Date(iso).getTime()) / 3_600_000;

async function latestReal(): Promise<RateRow | undefined> {
  return await db().prepare("SELECT * FROM exchange_rates WHERE kind IN ('LIVE','MANUAL') ORDER BY fetched_at DESC, id DESC LIMIT 1").get() as RateRow | undefined;
}

async function lastAttempt(): Promise<string | null> {
  const r = await db().prepare("SELECT last_run_at FROM job_runs WHERE name = 'rate-fetch-attempt'").get() as { last_run_at: string } | undefined;
  return r?.last_run_at ?? null;
}

async function markAttempt(result: string) {
  await db()
    .prepare(
      "INSERT INTO job_runs (name, last_run_at, last_result) VALUES ('rate-fetch-attempt', ?, ?) ON CONFLICT(name) DO UPDATE SET last_run_at = excluded.last_run_at, last_result = excluded.last_result",
    )
    .run(nowIso(), result);
}

/** Fetch the live GBP→PKR rate and store it. Returns the stored row, or null on failure. */
export async function fetchLiveRate(): Promise<RateRow | null> {
  try {
    const res = await fetch(LIVE_SOURCE_URL, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Rate API responded ${res.status}`);
    const json = (await res.json()) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string };
    const pkr = json.rates?.PKR;
    if (json.result !== "success" || typeof pkr !== "number" || !(pkr > 50 && pkr < 5000)) throw new Error("Rate API returned no usable PKR rate");
    const rate4 = Math.round(pkr * 10_000);
    const id = Number(
      (await db()
        .prepare("INSERT INTO exchange_rates (rate4, source, kind, fetched_at, created_by) VALUES (?, ?, 'LIVE', ?, 'system')")
        .run(rate4, `LIVE: open.er-api.com (published ${json.time_last_update_utc ?? "n/a"})`, nowIso())).lastInsertRowid,
    );
    await markAttempt("ok");
    return await db().prepare("SELECT * FROM exchange_rates WHERE id = ?").get(id) as RateRow;
  } catch (e) {
    await markAttempt(e instanceof Error ? e.message : "failed");
    await logDiagnostic({ level: "WARN", source: "exchange-rate", message: `Live exchange rate unavailable: ${e instanceof Error ? e.message : e}` });
    return null;
  }
}

/**
 * The rate to use right now, or null when UK pricing/checkout must be disabled.
 * `allowFetch` lets read-only pages avoid network calls more than once every 10 minutes.
 */
export async function getActiveRate(opts: { allowFetch?: boolean; now?: Date } = {}): Promise<ActiveRate | null> {
  const now = opts.now ?? new Date();
  const s = await getSettings();
  let real = await latestReal();

  if (!real || ageHours(real.fetched_at, now) >= s.rateRefreshHours) {
    const last = await lastAttempt();
    const mayTry = opts.allowFetch !== false && (!last || now.getTime() - new Date(last).getTime() > 10 * 60_000);
    if (mayTry) real = (await fetchLiveRate()) ?? real;
  }

  if (real) {
    const age = ageHours(real.fetched_at, now);
    if (age < s.rateRefreshHours) return { ...real, status: "CURRENT", ageHours: age, notice: null };
    if (age < s.rateMaxAgeHours)
      return {
        ...real,
        status: "STORED",
        ageHours: age,
        notice: `The live exchange rate could not be refreshed; using the rate stored ${Math.floor(age)} hours ago.`,
      };
  }

  if (s.demoRateEnabled) {
    let demo = await db().prepare("SELECT * FROM exchange_rates WHERE kind = 'DEMO' AND rate4 = ? ORDER BY id DESC LIMIT 1").get(s.demoRate4) as RateRow | undefined;
    if (!demo) {
      const id = Number(
        (await db()
          .prepare("INSERT INTO exchange_rates (rate4, source, kind, fetched_at, created_by) VALUES (?, 'DEMONSTRATION RATE (not live) – configured in admin settings', 'DEMO', ?, 'system')")
          .run(s.demoRate4, nowIso())).lastInsertRowid,
      );
      demo = await db().prepare("SELECT * FROM exchange_rates WHERE id = ?").get(id) as RateRow;
    }
    return {
      ...demo,
      status: "DEMO",
      ageHours: 0,
      notice: `Demonstration exchange rate in use (£1 = Rs ${(demo.rate4 / 10_000).toFixed(2)}). This is not a live rate.`,
    };
  }
  return null;
}

export async function setManualRate(rate: number, actorLabel: string) {
  if (!(rate > 50 && rate < 5000)) throw new BusinessError("Enter a rate between 50 and 5,000 PKR per £1.");
  await db()
    .prepare("INSERT INTO exchange_rates (rate4, source, kind, fetched_at, created_by) VALUES (?, ?, 'MANUAL', ?, ?)")
    .run(Math.round(rate * 10_000), `MANUAL: entered by ${actorLabel}`, nowIso(), actorLabel);
}

export async function rateHistory(limit = 30): Promise<RateRow[]> {
  return await db().prepare("SELECT * FROM exchange_rates ORDER BY fetched_at DESC, id DESC LIMIT ?").all(limit) as RateRow[];
}

// ---------------------------------------------------------------------------
// Checkout rate lock (30 minutes)
// ---------------------------------------------------------------------------

export interface RateLock {
  id: number;
  customer_id: number;
  rate_id: number;
  rate4: number;
  locked_at: string;
  expires_at: string;
}

export async function getValidLock(customerId: number, now = new Date()): Promise<RateLock | null> {
  return (
    (await db()
      .prepare("SELECT * FROM checkout_locks WHERE customer_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1")
      .get(customerId, nowIso(now)) as RateLock | undefined) ?? null
  );
}

export async function createLock(customerId: number, rate: ActiveRate, now = new Date()): Promise<RateLock> {
  const minutes = (await getSettings()).rateLockMinutes;
  const id = Number(
    (await db()
      .prepare("INSERT INTO checkout_locks (customer_id, rate_id, rate4, locked_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(customerId, rate.id, rate.rate4, nowIso(now), nowIso(addMinutes(now, minutes)))).lastInsertRowid,
  );
  return await db().prepare("SELECT * FROM checkout_locks WHERE id = ?").get(id) as RateLock;
}

/** Find or create the customer's 30-minute lock. */
export async function ensureLock(customerId: number): Promise<{ lock: RateLock; rate: ActiveRate } | null> {
  const existing = await getValidLock(customerId);
  const rate = await getActiveRate();
  if (existing) {
    const row = await db().prepare("SELECT * FROM exchange_rates WHERE id = ?").get(existing.rate_id) as RateRow;
    const kind = row.kind === "DEMO" ? "DEMO" : "CURRENT";
    return {
      lock: existing,
      rate: { ...row, status: kind, ageHours: 0, notice: kind === "DEMO" ? rate?.notice ?? "Demonstration exchange rate (not live)." : null },
    };
  }
  if (!rate) return null;
  return { lock: await createLock(customerId, rate), rate };
}

export async function markLockUsed(lockId: number) {
  await db().prepare("UPDATE checkout_locks SET used_at = ? WHERE id = ?").run(nowIso(), lockId);
}

export const rateStaleAfter = async (iso: string) => nowIso(addHours(new Date(iso), (await getSettings()).rateRefreshHours));
