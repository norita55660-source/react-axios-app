import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = process.env.DATA_DIR ?? path.resolve("data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new Database(process.env.DB_FILE ?? path.join(DATA_DIR, "lifeos.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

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
];

export function migrate() {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  const current = (db.prepare(`SELECT MAX(version) v FROM schema_migrations`).get() as { v: number | null }).v ?? 0;
  for (let i = current; i < migrations.length; i++) {
    db.transaction(() => {
      db.exec(migrations[i]);
      db.prepare(`INSERT INTO schema_migrations(version) VALUES (?)`).run(i + 1);
    })();
    console.log(`[db] applied migration ${i + 1}`);
  }
}
