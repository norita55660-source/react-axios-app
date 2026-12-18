import "./env.js";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { db, migrate, UPLOAD_DIR } from "./db.js";
import { requireAuth, setSession, clearSession, rateLimit, type AuthedRequest } from "./auth.js";
import { aiConfigured, AI_MODEL, streamChat, sortBrainDump } from "./ai.js";

migrate();
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "15mb" }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  next();
});

const uid = () => crypto.randomUUID();
const uidOf = (req: express.Request) => (req as AuthedRequest).userId;
type Handler = (req: express.Request, res: express.Response) => unknown;
/** Wrap a handler: zod errors -> 400, others -> 500. */
const h = (fn: Handler): express.RequestHandler => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof z.ZodError) return void res.status(400).json({ error: "Invalid input", details: e.issues });
    console.error(e);
    if (!res.headersSent) res.status(500).json({ error: "Server error" });
  }
};

type UserRow = { id: string; email: string; name: string; password_hash: string; settings: string; avatar: string | null; created_at: string };
const publicUser = (u: UserRow) => ({ id: u.id, email: u.email, name: u.name, settings: JSON.parse(u.settings), avatar: u.avatar, created_at: u.created_at });

// ───────── Auth ─────────
const Creds = z.object({ email: z.string().email().max(200), password: z.string().min(8).max(200), name: z.string().min(1).max(80).optional() });
app.post("/api/auth/register", rateLimit(10, 10 * 60_000), h(async (req, res) => {
  const { email, password, name } = Creds.parse(req.body);
  if (db.prepare(`SELECT 1 FROM users WHERE email = ?`).get(email)) return res.status(409).json({ error: "An account with this email already exists" });
  const id = uid();
  db.prepare(`INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)`).run(id, email, name ?? email.split("@")[0], await bcrypt.hash(password, 12));
  setSession(req, res, id);
  res.json({ user: publicUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as UserRow) });
}));
app.post("/api/auth/login", rateLimit(20, 10 * 60_000), h(async (req, res) => {
  const { email, password } = Creds.omit({ name: true }).extend({ password: z.string().min(1).max(200) }).parse(req.body);
  const u = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as UserRow | undefined;
  if (!u || !(await bcrypt.compare(password, u.password_hash))) return res.status(401).json({ error: "Wrong email or password" });
  setSession(req, res, u.id);
  res.json({ user: publicUser(u) });
}));
app.post("/api/auth/logout", (_req, res) => { clearSession(res); res.json({ ok: true }); });

const PUBLIC = new Set(["/auth/register", "/auth/login", "/auth/logout", "/health"]);
app.use("/api", (req, res, next) => (PUBLIC.has(req.path) ? next() : requireAuth(req, res, next)));
app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/auth/me", h((req, res) => {
  const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(uidOf(req)) as UserRow | undefined;
  if (!u) { clearSession(res); return res.status(401).json({ error: "Account not found" }); }
  res.json({ user: publicUser(u) });
}));
app.patch("/api/me", h((req, res) => {
  const body = z.object({ name: z.string().min(1).max(80).optional(), settings: z.record(z.string(), z.unknown()).optional(), avatar: z.string().max(100).nullable().optional() }).parse(req.body);
  const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(uidOf(req)) as UserRow;
  const settings = body.settings ? { ...JSON.parse(u.settings), ...body.settings } : JSON.parse(u.settings);
  db.prepare(`UPDATE users SET name = ?, settings = ?, avatar = ? WHERE id = ?`).run(body.name ?? u.name, JSON.stringify(settings), body.avatar === undefined ? u.avatar : body.avatar, u.id);
  res.json({ user: publicUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(u.id) as UserRow) });
}));
app.post("/api/me/password", rateLimit(10, 10 * 60_000), h(async (req, res) => {
  const { current, next } = z.object({ current: z.string(), next: z.string().min(8).max(200) }).parse(req.body);
  const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(uidOf(req)) as UserRow;
  if (!(await bcrypt.compare(current, u.password_hash))) return res.status(401).json({ error: "Current password is wrong" });
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(await bcrypt.hash(next, 12), u.id);
  res.json({ ok: true });
}));
app.delete("/api/me", h((req, res) => {
  const id = uidOf(req);
  for (const f of db.prepare(`SELECT id FROM files WHERE user_id = ?`).all(id) as { id: string }[]) fs.rmSync(path.join(UPLOAD_DIR, f.id), { force: true });
  db.prepare(`DELETE FROM users WHERE id = ?`).run(id);
  clearSession(res);
  res.json({ ok: true });
}));

// ───────── Items (generic, user-scoped) ─────────
type ItemRow = { id: string; user_id: string; collection: string; parent_id: string | null; title: string; data: string; done: number; done_at: string | null; position: number; created_at: string; updated_at: string };
const outItem = (r: ItemRow) => ({ id: r.id, collection: r.collection, parent_id: r.parent_id, title: r.title, data: JSON.parse(r.data), done: !!r.done, done_at: r.done_at, position: r.position, created_at: r.created_at, updated_at: r.updated_at });
const ItemIn = z.object({
  id: z.string().uuid().optional(),
  collection: z.string().min(1).max(40).regex(/^[a-z_]+$/),
  parent_id: z.string().uuid().nullable().optional(),
  title: z.string().max(2000).default(""),
  data: z.record(z.string(), z.unknown()).default({}),
  done: z.boolean().optional(),
  position: z.number().optional(),
});
// No defaults here: a field that is absent must stay unchanged (a default would silently overwrite it).
const ItemPatch = z.object({
  parent_id: z.string().uuid().nullable().optional(),
  title: z.string().max(2000).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  done: z.boolean().optional(),
  position: z.number().optional(),
  replaceData: z.boolean().optional(),
});
const ownsItem = (userId: string, id: string | null | undefined) => !id || !!db.prepare(`SELECT 1 FROM items WHERE id = ? AND user_id = ?`).get(id, userId);

function insertItem(userId: string, raw: unknown) {
  const it = ItemIn.parse(raw);
  if (!ownsItem(userId, it.parent_id)) throw new z.ZodError([{ code: "custom", message: "parent not found", path: ["parent_id"], input: it.parent_id }]);
  const id = it.id ?? uid();
  const position = it.position ?? Date.now();
  db.prepare(`INSERT INTO items (id, user_id, collection, parent_id, title, data, done, done_at, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, userId, it.collection, it.parent_id ?? null, it.title, JSON.stringify(it.data), it.done ? 1 : 0, it.done ? new Date().toISOString() : null, position);
  return outItem(db.prepare(`SELECT * FROM items WHERE id = ?`).get(id) as ItemRow);
}

app.get("/api/items", h((req, res) => {
  const rows = db.prepare(`SELECT * FROM items WHERE user_id = ? ORDER BY position`).all(uidOf(req)) as ItemRow[];
  res.json({ items: rows.map(outItem) });
}));
app.post("/api/items", h((req, res) => res.json({ item: insertItem(uidOf(req), req.body) })));
app.post("/api/items/bulk", h((req, res) => {
  const list = z.array(z.unknown()).max(2000).parse(req.body.items);
  const out = db.transaction(() => list.map((i) => insertItem(uidOf(req), i)))();
  res.json({ items: out });
}));
app.patch("/api/items/:id", h((req, res) => {
  const userId = uidOf(req);
  const cur = db.prepare(`SELECT * FROM items WHERE id = ? AND user_id = ?`).get(req.params.id, userId) as ItemRow | undefined;
  if (!cur) return res.status(404).json({ error: "Not found" });
  const p = ItemPatch.parse(req.body);
  if (p.parent_id !== undefined && !ownsItem(userId, p.parent_id)) return res.status(400).json({ error: "parent not found" });
  const data = p.data ? (p.replaceData ? p.data : { ...JSON.parse(cur.data), ...p.data }) : JSON.parse(cur.data);
  const done = p.done === undefined ? cur.done : p.done ? 1 : 0;
  const doneAt = p.done === undefined ? cur.done_at : p.done ? (cur.done ? cur.done_at : new Date().toISOString()) : null;
  db.prepare(`UPDATE items SET title = ?, data = ?, done = ?, done_at = ?, position = ?, parent_id = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(p.title ?? cur.title, JSON.stringify(data), done, doneAt, p.position ?? cur.position, p.parent_id === undefined ? cur.parent_id : p.parent_id, cur.id);
  res.json({ item: outItem(db.prepare(`SELECT * FROM items WHERE id = ?`).get(cur.id) as ItemRow) });
}));
app.delete("/api/items/:id", h((req, res) => {
  const userId = uidOf(req);
  // recursive delete of descendants
  const ids = db.prepare(`WITH RECURSIVE t(id) AS (SELECT id FROM items WHERE id = ? AND user_id = ? UNION SELECT i.id FROM items i JOIN t ON i.parent_id = t.id) SELECT id FROM t`).all(req.params.id, userId) as { id: string }[];
  if (!ids.length) return res.status(404).json({ error: "Not found" });
  // Daily logs keyed by the item id are kept so "Undo" restores the full completion history.
  db.transaction(() => { for (const { id } of ids) db.prepare(`DELETE FROM items WHERE id = ? AND user_id = ?`).run(id, userId); })();
  res.json({ deleted: ids.map((r) => r.id) });
}));

// ───────── Daily logs: checkbox history & metrics (water, sleep, weight…) ─────────
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
app.get("/api/logs", h((req, res) => {
  const from = Day.optional().parse(req.query.from) ?? "0000-01-01";
  const rows = db.prepare(`SELECT key, day, value FROM logs WHERE user_id = ? AND day >= ?`).all(uidOf(req), from);
  res.json({ logs: rows });
}));
app.put("/api/logs", h((req, res) => {
  const { key, day, value } = z.object({ key: z.string().min(1).max(80), day: Day, value: z.number().finite().nullable() }).parse(req.body);
  if (value === null) db.prepare(`DELETE FROM logs WHERE user_id = ? AND key = ? AND day = ?`).run(uidOf(req), key, day);
  else db.prepare(`INSERT INTO logs (user_id, key, day, value) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, key, day) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`).run(uidOf(req), key, day, value);
  res.json({ ok: true });
}));

// ───────── Files (images for vision board, avatar, memories) ─────────
const upload = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (_r, _f, cb) => cb(null, uid()) }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(null, /^image\/(png|jpe?g|webp|gif|avif)$/.test(f.mimetype)),
});
app.post("/api/files", upload.single("file"), h((req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: "Please upload a PNG, JPG, WEBP, GIF or AVIF image under 8 MB" });
  db.prepare(`INSERT INTO files (id, user_id, filename, mime, size) VALUES (?, ?, ?, ?, ?)`).run(f.filename, uidOf(req), f.originalname.slice(0, 200), f.mimetype, f.size);
  res.json({ id: f.filename, url: `/api/files/${f.filename}` });
}));
app.get("/api/files/:id", h((req, res) => {
  const f = db.prepare(`SELECT * FROM files WHERE id = ? AND user_id = ?`).get(req.params.id, uidOf(req)) as { id: string; mime: string } | undefined;
  if (!f) return res.status(404).end();
  res.setHeader("Content-Type", f.mime);
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  fs.createReadStream(path.join(UPLOAD_DIR, f.id)).pipe(res);
}));
app.delete("/api/files/:id", h((req, res) => {
  const r = db.prepare(`DELETE FROM files WHERE id = ? AND user_id = ?`).run(req.params.id, uidOf(req));
  if (r.changes) fs.rmSync(path.join(UPLOAD_DIR, String(req.params.id)), { force: true });
  res.json({ ok: true });
}));

// ───────── Backup: export / import ─────────
app.get("/api/export", h((req, res) => {
  const id = uidOf(req);
  const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as UserRow;
  const items = (db.prepare(`SELECT * FROM items WHERE user_id = ?`).all(id) as ItemRow[]).map(outItem);
  const logs = db.prepare(`SELECT key, day, value FROM logs WHERE user_id = ?`).all(id);
  res.setHeader("Content-Disposition", `attachment; filename="my-life-os-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({ app: "my-life-os", version: 1, exported_at: new Date().toISOString(), profile: { name: u.name, settings: JSON.parse(u.settings) }, items, logs });
}));
app.post("/api/import", h((req, res) => {
  const id = uidOf(req);
  const body = z.object({
    app: z.literal("my-life-os"),
    items: z.array(z.object({ id: z.string(), collection: z.string(), parent_id: z.string().nullable(), title: z.string(), data: z.record(z.string(), z.unknown()), done: z.boolean(), done_at: z.string().nullable(), position: z.number() })).max(50000),
    logs: z.array(z.object({ key: z.string(), day: Day, value: z.number() })).max(200000),
    profile: z.object({ settings: z.record(z.string(), z.unknown()) }).optional(),
  }).parse(req.body);
  // Imported ids are re-mapped so a backup can be restored into any account without clashes.
  const map = new Map(body.items.map((i) => [i.id, uid()]));
  db.transaction(() => {
    db.prepare(`DELETE FROM items WHERE user_id = ?`).run(id);
    db.prepare(`DELETE FROM logs WHERE user_id = ?`).run(id);
    const ins = db.prepare(`INSERT INTO items (id, user_id, collection, parent_id, title, data, done, done_at, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    // References to other items inside data (e.g. subject_id) are re-mapped too.
    const remapData = (d: Record<string, unknown>) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === "string" && map.has(v) ? map.get(v) : v]));
    for (const i of body.items) ins.run(map.get(i.id), id, i.collection, i.parent_id ? map.get(i.parent_id) ?? null : null, i.title, JSON.stringify(remapData(i.data)), i.done ? 1 : 0, i.done_at, i.position);
    const insL = db.prepare(`INSERT OR REPLACE INTO logs (user_id, key, day, value) VALUES (?, ?, ?, ?)`);
    const remapKey = (k: string) => map.get(k) ?? k.replace(/^([a-z_]+):(.+)$/, (m, pre: string, rest: string) => (map.has(rest) ? `${pre}:${map.get(rest)}` : m));
    for (const l of body.logs) insL.run(id, remapKey(l.key), l.day, l.value);
    if (body.profile) db.prepare(`UPDATE users SET settings = ? WHERE id = ?`).run(JSON.stringify(body.profile.settings), id);
  })();
  res.json({ ok: true, items: body.items.length, logs: body.logs.length });
}));

// ───────── AI ─────────
const Today = z.object({ today: Day, weekday: z.string().max(20).default("") });
const aiError = (res: express.Response, e: unknown) => {
  if (e instanceof Anthropic.AuthenticationError) return res.status(502).json({ error: "The AI key on the server is invalid." });
  if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "The AI is busy, try again in a moment." });
  if (e instanceof Anthropic.APIError) return res.status(502).json({ error: `AI error (${e.status ?? "network"}).` });
  if (e instanceof z.ZodError) return res.status(502).json({ error: "AI returned an unexpected format, please retry." });
  return res.status(502).json({ error: e instanceof Error ? e.message : "AI request failed" });
};
app.get("/api/ai/status", (_req, res) => res.json({ configured: aiConfigured(), model: aiConfigured() ? AI_MODEL : null }));
app.post("/api/ai/chat", rateLimit(30, 60_000), h(async (req, res) => {
  if (!aiConfigured()) return res.status(503).json({ error: "AI is not configured on the server (set ANTHROPIC_API_KEY)." });
  const { today, messages } = Today.extend({ messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(20000) })).min(1).max(60) }).parse(req.body);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.flushHeaders();
  const send = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  try {
    await streamChat(uidOf(req), today, messages, (text) => send({ text }));
    send({ done: true });
  } catch (e) {
    console.error(e);
    send({ error: e instanceof Anthropic.APIError ? `AI error (${e.status ?? "network"})` : "AI request failed" });
  }
  res.end();
}));
app.post("/api/ai/sort", rateLimit(20, 60_000), h(async (req, res) => {
  if (!aiConfigured()) return res.status(503).json({ error: "AI is not configured on the server (set ANTHROPIC_API_KEY)." });
  const { today, weekday, text, mode } = Today.extend({ text: z.string().min(1).max(8000), mode: z.enum(["sort", "plan"]).default("sort") }).parse(req.body);
  try { res.json({ items: await sortBrainDump(uidOf(req), today, weekday, text, mode) }); } catch (e) { console.error(e); aiError(res, e); }
}));

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// ───────── Static client (production) ─────────
const dist = path.resolve("dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`My Life OS server on http://localhost:${port} · AI ${aiConfigured() ? `on (${AI_MODEL})` : "off (set ANTHROPIC_API_KEY)"}`));
