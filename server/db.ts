import { createClient, type InArgs, type InStatement, type ResultSet } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

/**
 * Storage: libSQL (SQLite). Locally (and on hosts with a disk, like Render) it is a plain SQLite file in DATA_DIR.
 * On serverless hosts (Vercel) set TURSO_DATABASE_URL + TURSO_AUTH_TOKEN to use a hosted Turso database instead.
 */
export const DATA_DIR = process.env.DATA_DIR ?? path.resolve("data");
const remoteUrl = process.env.TURSO_DATABASE_URL;
if (!remoteUrl) fs.mkdirSync(DATA_DIR, { recursive: true });

export const client = createClient(
  remoteUrl
    ? { url: remoteUrl, authToken: process.env.TURSO_AUTH_TOKEN }
    : { url: `file:${process.env.DB_FILE ?? path.join(DATA_DIR, "lifeos.db")}` },
);

const toObjects = <T>(rs: ResultSet) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])) as T);

export const db = {
  async all<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T[]> {
    return toObjects<T>(await client.execute({ sql, args: args as InArgs }));
  },
  async get<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T | undefined> {
    return (await db.all<T>(sql, ...args))[0];
  },
  async run(sql: string, ...args: unknown[]) {
    const rs = await client.execute({ sql, args: args as InArgs });
    return { changes: rs.rowsAffected };
  },
  /** Runs all statements in one atomic write transaction. */
  async batch(stmts: InStatement[]) {
    if (stmts.length) await client.batch(stmts, "write");
  },
};
export const stmt = (sql: string, ...args: unknown[]): InStatement => ({ sql, args: args as InArgs });

const split = (sql: string) => sql.split(";").map((s) => s.trim()).filter(Boolean);

/** Ordered, append-only migrations. Never edit one that has shipped: add a new one. */
const migrations: string[] = [
  `CREATE TABLE users (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     name TEXT NOT NULL,
     password_hash TEXT NOT NULL,
     settings TEXT NOT NULL DEFAULT '{}',
     avatar TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE items (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     collection TEXT NOT NULL,
     parent_id TEXT,
     title TEXT NOT NULL DEFAULT '',
     data TEXT NOT NULL DEFAULT '{}',
     done INTEGER NOT NULL DEFAULT 0,
     done_at TEXT,
     position REAL NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX items_user_coll ON items(user_id, collection);
   CREATE INDEX items_parent ON items(parent_id);
   CREATE TABLE logs (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     key TEXT NOT NULL,
     day TEXT NOT NULL,
     value REAL NOT NULL,
     updated_at TEXT NOT NULL DEFAULT (datetime('now')),
     PRIMARY KEY (user_id, key, day)
   );
   CREATE INDEX logs_user_day ON logs(user_id, day);
   CREATE TABLE files (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     filename TEXT NOT NULL,
     mime TEXT NOT NULL,
     size INTEGER NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );`,
  // Images live in the database so the app also runs on hosts without a persistent disk.
  `ALTER TABLE files ADD COLUMN data BLOB;
   CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
];

export async function migrate() {
  await client.execute(`PRAGMA foreign_keys = ON`);
  await client.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  const current = async () => (await db.get<{ v: number | null }>(`SELECT MAX(version) v FROM schema_migrations`))?.v ?? 0;
  for (let i = await current(); i < migrations.length; i = await current()) {
    try {
      await db.batch([...split(migrations[i]).map((s) => stmt(s)), stmt(`INSERT INTO schema_migrations(version) VALUES (?)`, i + 1)]);
      console.log(`[db] applied migration ${i + 1}`);
    } catch (e) {
      // Another instance (serverless cold start) may have applied it at the same moment: the batch rolled back.
      if ((await current()) <= i) throw e;
    }
  }
}
