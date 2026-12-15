import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

/**
 * Single SQLite connection for the Node.js server process.
 *
 * better-sqlite3 is synchronous, so every transaction runs to completion
 * before another request can touch the database. Combined with
 * BEGIN IMMEDIATE (see `tx`), two customers can never both reserve the
 * last unit of a variant (Annexe A12).
 */

type DB = Database.Database;

const globalForDb = globalThis as unknown as { __metroDb?: DB; __metroDbPath?: string };

export function storageDir(...parts: string[]): string {
  const dir = path.join(process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage"), ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function schemaSql(): string {
  return fs.readFileSync(path.join(process.cwd(), "src", "lib", "db", "schema.sql"), "utf8");
}

export function openDatabase(file: string): DB {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(schemaSql());
  return db;
}

export function db(): DB {
  const file = process.env.DATABASE_PATH ?? path.join(storageDir(), "metro-shoes.db");
  if (!globalForDb.__metroDb || globalForDb.__metroDbPath !== file) {
    globalForDb.__metroDb?.close();
    globalForDb.__metroDb = openDatabase(file);
    globalForDb.__metroDbPath = file;
  }
  return globalForDb.__metroDb;
}

/** Test helper: replace the shared connection (e.g. with an in-memory DB). */
export function useDatabase(instance: DB, label = ":test:") {
  globalForDb.__metroDb = instance;
  globalForDb.__metroDbPath = process.env.DATABASE_PATH ?? path.join(storageDir(), "metro-shoes.db");
  void label;
}

/** Run `fn` inside a write transaction that takes the write lock up-front. */
export function tx<T>(fn: () => T): T {
  return db().transaction(fn).immediate();
}

export const nowIso = (d: Date = new Date()) => d.toISOString();
export const addMinutes = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);
export const addHours = (d: Date, hours: number) => addMinutes(d, hours * 60);
export const addDays = (d: Date, days: number) => addHours(d, days * 24);
