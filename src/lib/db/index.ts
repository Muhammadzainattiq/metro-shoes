import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

/**
 * Supabase Postgres connection for the Node.js server process.
 *
 * Statements use `?` or `@name` placeholders, which are translated to
 * Postgres' `$n`. Inside `tx`, every `db()` call automatically runs on the
 * transaction's own connection.
 *
 * `tx` takes one advisory lock for the whole application, so write
 * transactions run one at a time even across several servers. Two customers
 * can therefore never both reserve the last unit of a variant (Annexe A12).
 */

type Sql = postgres.Sql | postgres.TransactionSql;
type Param = string | number | bigint | boolean | null | undefined;

export interface RunResult {
  changes: number;
  /** `id` of the inserted row (0 for other statements and tables without an id). */
  lastInsertRowid: number;
}

const TX_LOCK_KEY = 2_026_1215;
const globalForDb = globalThis as unknown as {
  __metroSql?: postgres.Sql;
  __metroTx?: AsyncLocalStorage<postgres.TransactionSql>;
};
const currentTx = (globalForDb.__metroTx ??= new AsyncLocalStorage<postgres.TransactionSql>());

export function storageDir(...parts: string[]): string {
  const dir = path.join(process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage"), ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function pool(): postgres.Sql {
  if (!globalForDb.__metroSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Add your Supabase session pooler string to .env.local.");
    globalForDb.__metroSql = postgres(url, {
      max: 5,
      idle_timeout: 30,
      // Supabase's transaction pooler (port 6543, used on Vercel) hangs when queries are pipelined on one connection.
      ...(url.includes(":6543") ? { max_pipeline: 1 } : {}),
      connect_timeout: 15,
      ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : "require",
      // COUNT and SUM return bigint/numeric; every value here fits safely in a JS number.
      types: { number: { to: 20, from: [20, 1700], serialize: String, parse: Number } },
    }) as unknown as postgres.Sql;
  }
  return globalForDb.__metroSql;
}

/** Translate `?` and `@name` placeholders to `$n`, leaving quoted text alone. */
export function compile(text: string): { sql: string; names: string[] | null } {
  const names: string[] = [];
  let positional = 0;
  const sql = text.replace(/'(?:[^']|'')*'|--[^\n]*|\?|@([a-zA-Z_]\w*)/g, (token, name?: string) => {
    if (token === "?") return `$${++positional}`;
    if (!name) return token;
    const at = names.indexOf(name);
    return `$${at >= 0 ? at + 1 : names.push(name)}`;
  });
  return { sql, names: names.length ? names : null };
}

class Statement {
  private readonly sql: string;
  private readonly names: string[] | null;

  constructor(text: string) {
    const compiled = compile(text);
    this.sql = compiled.sql;
    this.names = compiled.names;
  }

  private query(args: unknown[], sql = this.sql) {
    const values = this.names
      ? this.names.map((n) => {
          const named = args[0] as Record<string, Param>;
          if (!(n in named)) throw new Error(`Missing SQL parameter @${n}`);
          return named[n];
        })
      : args;
    const client: Sql = currentTx.getStore() ?? pool();
    // Prepared statements save a round trip per query; only the transaction pooler (port 6543) lacks them.
    const prepare = !process.env.DATABASE_URL?.includes(":6543");
    return client.unsafe(sql, values.map((v) => v ?? null) as never[], { prepare });
  }

  async get(...args: unknown[]): Promise<unknown> {
    return (await this.query(args))[0];
  }

  async all(...args: unknown[]): Promise<unknown[]> {
    return [...(await this.query(args))];
  }

  async run(...args: unknown[]): Promise<RunResult> {
    const returning = /^\s*INSERT\b/i.test(this.sql) && !/\bRETURNING\b/i.test(this.sql);
    const result = await this.query(args, returning ? `${this.sql} RETURNING *` : this.sql);
    return { changes: result.count, lastInsertRowid: Number(result[0]?.id ?? 0) };
  }
}

const database = { prepare: (text: string) => new Statement(text) };

export function db() {
  return database;
}

/** Run `fn` in a write transaction. Nested calls become savepoints of the outer one. */
export async function tx<T>(fn: () => T | Promise<T>): Promise<T> {
  const outer = currentTx.getStore();
  if (outer) return (await outer.savepoint((sp) => currentTx.run(sp, async () => fn()))) as T;
  return (await pool().begin(async (sql) => {
    await sql`SELECT pg_advisory_xact_lock(${TX_LOCK_KEY})`;
    return currentTx.run(sql, async () => fn());
  })) as T;
}

/** Close the pool so that command-line scripts can exit. */
export async function closeDatabase(): Promise<void> {
  await globalForDb.__metroSql?.end({ timeout: 5 });
  globalForDb.__metroSql = undefined;
}

/** SQL for the ISO timestamp `days` days ago, comparable with the stored text timestamps. */
export const sqlDaysAgo = (days: number) => `to_char((now() AT TIME ZONE 'UTC') - interval '${days} days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

export const nowIso = (d: Date = new Date()) => d.toISOString();
export const addMinutes = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);
export const addHours = (d: Date, hours: number) => addMinutes(d, hours * 60);
export const addDays = (d: Date, days: number) => addHours(d, days * 24);
