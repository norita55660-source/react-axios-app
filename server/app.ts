import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import multer from "multer";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { db, stmt, migrate } from "./db.js";
import { requireAuth, setSession, clearSession, rateLimit, loadSecret, type AuthedRequest } from "./auth.js";
import { aiConfigured, aiProvider, aiModel, streamChat, sortBrainDump, organize } from "./ai.js";
import { geminiAllModels, geminiTranscribe, GeminiError } from "./gemini.js";

/** Resolves once the database is migrated and the session secret is loaded; retried on the next request if it failed. */
let init: Promise<void> | null = null;
export const ensureReady = () => (init ??= migrate().then(loadSecret).catch((e) => { init = null; throw e; }));
export const app = express();
app.use((_req, _res, next) => { ensureReady().then(() => next(), next); });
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
  if (await db.get(`SELECT 1 FROM users WHERE email = ?`, email)) return res.status(409).json({ error: "An account with this email already exists" });
  const id = uid();
  await db.run(`INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)`, id, email, name ?? email.split("@")[0], await bcrypt.hash(password, 12));
  setSession(req, res, id);
  res.json({ user: publicUser((await db.get<UserRow>(`SELECT * FROM users WHERE id = ?`, id))!) });
}));
app.post("/api/auth/login", rateLimit(20, 10 * 60_000), h(async (req, res) => {
  const { email, password } = Creds.omit({ name: true }).extend({ password: z.string().min(1).max(200) }).parse(req.body);
  const u = await db.get<UserRow>(`SELECT * FROM users WHERE email = ?`, email);
  if (!u || !(await bcrypt.compare(password, u.password_hash))) return res.status(401).json({ error: "Wrong email or password" });
  setSession(req, res, u.id);
  res.json({ user: publicUser(u) });
}));
app.post("/api/auth/logout", (_req, res) => { clearSession(res); res.json({ ok: true }); });

const PUBLIC = new Set(["/auth/register", "/auth/login", "/auth/logout", "/health"]);
app.use("/api", (req, res, next) => (PUBLIC.has(req.path) ? next() : requireAuth(req, res, next)));
app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/auth/me", h(async (req, res) => {
  const u = await db.get<UserRow>(`SELECT * FROM users WHERE id = ?`, uidOf(req));
  if (!u) { clearSession(res); return res.status(401).json({ error: "Account not found" }); }
  res.json({ user: publicUser(u) });
}));
app.patch("/api/me", h(async (req, res) => {
  const body = z.object({ name: z.string().min(1).max(80).optional(), settings: z.record(z.string(), z.unknown()).optional(), avatar: z.string().max(100).nullable().optional() }).parse(req.body);
  const u = (await db.get<UserRow>(`SELECT * FROM users WHERE id = ?`, uidOf(req)))!;
  const settings = body.settings ? { ...JSON.parse(u.settings), ...body.settings } : JSON.parse(u.settings);
  await db.run(`UPDATE users SET name = ?, settings = ?, avatar = ? WHERE id = ?`, body.name ?? u.name, JSON.stringify(settings), body.avatar === undefined ? u.avatar : body.avatar, u.id);
  res.json({ user: publicUser((await db.get<UserRow>(`SELECT * FROM users WHERE id = ?`, u.id))!) });
}));
app.post("/api/me/password", rateLimit(10, 10 * 60_000), h(async (req, res) => {
  const { current, next } = z.object({ current: z.string(), next: z.string().min(8).max(200) }).parse(req.body);
  const u = (await db.get<UserRow>(`SELECT * FROM users WHERE id = ?`, uidOf(req)))!;
  if (!(await bcrypt.compare(current, u.password_hash))) return res.status(401).json({ error: "Current password is wrong" });
  await db.run(`UPDATE users SET password_hash = ? WHERE id = ?`, await bcrypt.hash(next, 12), u.id);
  res.json({ ok: true });
}));
app.delete("/api/me", h(async (req, res) => {
  const id = uidOf(req);
  // Explicit deletes: foreign-key cascades are not guaranteed on every libSQL connection.
  await db.batch(["files", "logs", "items"].map((t) => stmt(`DELETE FROM ${t} WHERE user_id = ?`, id)).concat(stmt(`DELETE FROM users WHERE id = ?`, id)));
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
const ownsItem = async (userId: string, id: string | null | undefined) => !id || !!(await db.get(`SELECT 1 FROM items WHERE id = ? AND user_id = ?`, id, userId));
const parentMissing = (id: unknown) => new z.ZodError([{ code: "custom", message: "parent not found", path: ["parent_id"], input: id }]);
const INSERT_ITEM = `INSERT INTO items (id, user_id, collection, parent_id, title, data, done, done_at, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

/** Validates and inserts several items in one transaction; a parent may be an existing item or one earlier in the list. */
async function insertItems(userId: string, raws: unknown[]) {
  const list = raws.map((r) => ItemIn.parse(r));
  const ids = list.map((it) => it.id ?? uid());
  const seen = new Set<string>();
  for (const [n, it] of list.entries()) {
    if (it.parent_id && !seen.has(it.parent_id) && !(await ownsItem(userId, it.parent_id))) throw parentMissing(it.parent_id);
    seen.add(ids[n]);
  }
  const now = new Date().toISOString();
  await db.batch(list.map((it, n) => stmt(INSERT_ITEM, ids[n], userId, it.collection, it.parent_id ?? null, it.title, JSON.stringify(it.data), it.done ? 1 : 0, it.done ? now : null, it.position ?? Date.now() + n)));
  const rows = new Map<string, ItemRow>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    for (const r of await db.all<ItemRow>(`SELECT * FROM items WHERE id IN (${chunk.map(() => "?").join(",")})`, ...chunk)) rows.set(r.id, r);
  }
  return ids.map((id) => outItem(rows.get(id)!));
}

app.get("/api/items", h(async (req, res) => {
  const rows = await db.all<ItemRow>(`SELECT * FROM items WHERE user_id = ? ORDER BY position`, uidOf(req));
  res.json({ items: rows.map(outItem) });
}));
app.post("/api/items", h(async (req, res) => res.json({ item: (await insertItems(uidOf(req), [req.body]))[0] })));
app.post("/api/items/bulk", h(async (req, res) => {
  const list = z.array(z.unknown()).max(2000).parse(req.body.items);
  res.json({ items: await insertItems(uidOf(req), list) });
}));
app.patch("/api/items/:id", h(async (req, res) => {
  const userId = uidOf(req);
  const cur = await db.get<ItemRow>(`SELECT * FROM items WHERE id = ? AND user_id = ?`, req.params.id, userId);
  if (!cur) return res.status(404).json({ error: "Not found" });
  const p = ItemPatch.parse(req.body);
  if (p.parent_id !== undefined && !(await ownsItem(userId, p.parent_id))) return res.status(400).json({ error: "parent not found" });
  const data = p.data ? (p.replaceData ? p.data : { ...JSON.parse(cur.data), ...p.data }) : JSON.parse(cur.data);
  const done = p.done === undefined ? cur.done : p.done ? 1 : 0;
  const doneAt = p.done === undefined ? cur.done_at : p.done ? (cur.done ? cur.done_at : new Date().toISOString()) : null;
  await db.run(`UPDATE items SET title = ?, data = ?, done = ?, done_at = ?, position = ?, parent_id = ?, updated_at = datetime('now') WHERE id = ?`,
    p.title ?? cur.title, JSON.stringify(data), done, doneAt, p.position ?? cur.position, p.parent_id === undefined ? cur.parent_id : p.parent_id, cur.id);
  res.json({ item: outItem((await db.get<ItemRow>(`SELECT * FROM items WHERE id = ?`, cur.id))!) });
}));
app.delete("/api/items/:id", h(async (req, res) => {
  const userId = uidOf(req);
  // recursive delete of descendants
  const ids = await db.all<{ id: string }>(`WITH RECURSIVE t(id) AS (SELECT id FROM items WHERE id = ? AND user_id = ? UNION SELECT i.id FROM items i JOIN t ON i.parent_id = t.id) SELECT id FROM t`, req.params.id, userId);
  if (!ids.length) return res.status(404).json({ error: "Not found" });
  // Daily logs keyed by the item id are kept so "Undo" restores the full completion history.
  await db.batch(ids.map(({ id }) => stmt(`DELETE FROM items WHERE id = ? AND user_id = ?`, id, userId)));
  res.json({ deleted: ids.map((r) => r.id) });
}));

// ───────── Daily logs: checkbox history & metrics (water, sleep, weight…) ─────────
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
app.get("/api/logs", h(async (req, res) => {
  const from = Day.optional().parse(req.query.from) ?? "0000-01-01";
  res.json({ logs: await db.all(`SELECT key, day, value FROM logs WHERE user_id = ? AND day >= ?`, uidOf(req), from) });
}));
app.put("/api/logs", h(async (req, res) => {
  const { key, day, value } = z.object({ key: z.string().min(1).max(80), day: Day, value: z.number().finite().nullable() }).parse(req.body);
  if (value === null) await db.run(`DELETE FROM logs WHERE user_id = ? AND key = ? AND day = ?`, uidOf(req), key, day);
  else await db.run(`INSERT INTO logs (user_id, key, day, value) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, key, day) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`, uidOf(req), key, day, value);
  res.json({ ok: true });
}));

// ───────── Files (images for vision board, avatar, memories), stored in the database ─────────
export const MAX_UPLOAD = 4 * 1024 * 1024; // serverless hosts cap request bodies at ~4.5 MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD },
  fileFilter: (_r, f, cb) => cb(null, /^image\/(png|jpe?g|webp|gif|avif)$/.test(f.mimetype)),
});
app.post("/api/files", (req, res, next) => upload.single("file")(req, res, (err: unknown) => {
  if (err) return void res.status(400).json({ error: "Please upload a PNG, JPG, WEBP, GIF or AVIF image under 4 MB" });
  next();
}), h(async (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: "Please upload a PNG, JPG, WEBP, GIF or AVIF image under 4 MB" });
  const id = uid();
  await db.run(`INSERT INTO files (id, user_id, filename, mime, size, data) VALUES (?, ?, ?, ?, ?, ?)`, id, uidOf(req), f.originalname.slice(0, 200), f.mimetype, f.size, new Uint8Array(f.buffer));
  res.json({ id, url: `/api/files/${id}` });
}));
app.get("/api/files/:id", h(async (req, res) => {
  const f = await db.get<{ mime: string; data: ArrayBuffer | null }>(`SELECT mime, data FROM files WHERE id = ? AND user_id = ?`, req.params.id, uidOf(req));
  if (!f?.data) return res.status(404).end();
  res.setHeader("Content-Type", f.mime);
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  res.end(Buffer.from(f.data));
}));
app.delete("/api/files/:id", h(async (req, res) => {
  await db.run(`DELETE FROM files WHERE id = ? AND user_id = ?`, req.params.id, uidOf(req));
  res.json({ ok: true });
}));

// ───────── Backup: export / import ─────────
app.get("/api/export", h(async (req, res) => {
  const id = uidOf(req);
  const u = (await db.get<UserRow>(`SELECT * FROM users WHERE id = ?`, id))!;
  const items = (await db.all<ItemRow>(`SELECT * FROM items WHERE user_id = ?`, id)).map(outItem);
  const logs = await db.all(`SELECT key, day, value FROM logs WHERE user_id = ?`, id);
  res.setHeader("Content-Disposition", `attachment; filename="my-life-os-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({ app: "my-life-os", version: 1, exported_at: new Date().toISOString(), profile: { name: u.name, settings: JSON.parse(u.settings) }, items, logs });
}));
app.post("/api/import", h(async (req, res) => {
  const id = uidOf(req);
  const body = z.object({
    app: z.literal("my-life-os"),
    items: z.array(z.object({ id: z.string(), collection: z.string(), parent_id: z.string().nullable(), title: z.string(), data: z.record(z.string(), z.unknown()), done: z.boolean(), done_at: z.string().nullable(), position: z.number() })).max(50000),
    logs: z.array(z.object({ key: z.string(), day: Day, value: z.number() })).max(200000),
    profile: z.object({ settings: z.record(z.string(), z.unknown()) }).optional(),
  }).parse(req.body);
  // Imported ids are re-mapped so a backup can be restored into any account without clashes.
  const map = new Map(body.items.map((i) => [i.id, uid()]));
  // References to other items inside data (e.g. subject_id) are re-mapped too.
  const remapData = (d: Record<string, unknown>) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === "string" && map.has(v) ? map.get(v) : v]));
  const remapKey = (k: string) => map.get(k) ?? k.replace(/^([a-z_]+):(.+)$/, (m, pre: string, rest: string) => (map.has(rest) ? `${pre}:${map.get(rest)}` : m));
  await db.batch([
    stmt(`DELETE FROM items WHERE user_id = ?`, id),
    stmt(`DELETE FROM logs WHERE user_id = ?`, id),
    ...body.items.map((i) => stmt(INSERT_ITEM, map.get(i.id), id, i.collection, i.parent_id ? map.get(i.parent_id) ?? null : null, i.title, JSON.stringify(remapData(i.data)), i.done ? 1 : 0, i.done_at, i.position)),
    ...body.logs.map((l) => stmt(`INSERT OR REPLACE INTO logs (user_id, key, day, value) VALUES (?, ?, ?, ?)`, id, remapKey(l.key), l.day, l.value)),
    ...(body.profile ? [stmt(`UPDATE users SET settings = ? WHERE id = ?`, JSON.stringify(body.profile.settings), id)] : []),
  ]);
  res.json({ ok: true, items: body.items.length, logs: body.logs.length });
}));

// ───────── AI ─────────
const Today = z.object({ today: Day, weekday: z.string().max(20).default("") });
const geminiMsg = (e: GeminiError) =>
  e.status === 429 ? "The AI is busy or the free quota is used up, try again in a minute."
  : e.status === 400 || e.status === 403 ? "The AI key on the server is invalid."
  : e.status >= 500 ? "Google's AI is overloaded right now. Try again in a minute."
  : `AI error (${e.status}).`;
const aiError = (res: express.Response, e: unknown) => {
  if (e instanceof Anthropic.AuthenticationError) return res.status(502).json({ error: "The AI key on the server is invalid." });
  if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "The AI is busy, try again in a moment." });
  if (e instanceof Anthropic.APIError) return res.status(502).json({ error: `AI error (${e.status ?? "network"}).` });
  if (e instanceof GeminiError) return res.status(e.status === 429 ? 429 : 502).json({ error: geminiMsg(e), detail: e.message.slice(0, 300) });
  if (e instanceof z.ZodError) return res.status(502).json({ error: "AI returned an unexpected format, please retry." });
  return res.status(502).json({ error: e instanceof Error ? e.message : "AI request failed" });
};
app.get("/api/ai/status", h(async (_req, res) => res.json({ configured: aiConfigured(), provider: aiProvider(), model: await aiModel() })));
app.get("/api/ai/models", h(async (_req, res) => res.json(aiProvider() === "gemini" ? await geminiAllModels().catch((e) => ({ error: String(e?.message ?? e) })) : {})));
app.post("/api/ai/chat", rateLimit(30, 60_000), h(async (req, res) => {
  if (!aiConfigured()) return res.status(503).json({ error: "AI is not configured on the server (set GEMINI_API_KEY or ANTHROPIC_API_KEY)." });
  const { today, messages, added, voice } = Today.extend({ messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(20000) })).min(1).max(60), added: z.array(z.string().max(300)).max(50).nullable().optional(), voice: z.boolean().optional() }).parse(req.body);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.flushHeaders();
  const send = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  try {
    await streamChat(uidOf(req), today, messages, (text) => send({ text }), added, voice);
    send({ done: true });
  } catch (e) {
    console.error(e);
    send({ detail: e instanceof GeminiError ? e.message.slice(0, 300) : undefined, error: e instanceof GeminiError ? geminiMsg(e) : e instanceof Anthropic.APIError || e instanceof GeminiError ? `AI error (${e.status ?? "network"})` : "AI request failed" });
  }
  res.end();
}));
app.post("/api/ai/sort", rateLimit(20, 60_000), h(async (req, res) => {
  if (!aiConfigured()) return res.status(503).json({ error: "AI is not configured on the server (set GEMINI_API_KEY or ANTHROPIC_API_KEY)." });
  const { today, weekday, text, mode } = Today.extend({ text: z.string().min(1).max(8000), mode: z.enum(["sort", "plan", "act"]).default("sort") }).parse(req.body);
  try { res.json({ items: await sortBrainDump(uidOf(req), today, weekday, text, mode) }); } catch (e) { console.error(e); aiError(res, e); }
}));

app.post("/api/ai/transcribe", rateLimit(30, 60_000), h(async (req, res) => {
  if (aiProvider() !== "gemini") return res.status(501).json({ error: "Voice messages need the Gemini key on the server." });
  const { mime, data } = z.object({ mime: z.enum(["audio/wav", "audio/mp3", "audio/mpeg", "audio/aac", "audio/ogg", "audio/flac"]), data: z.string().min(10).max(3_500_000) }).parse(req.body);
  try { res.json({ text: await geminiTranscribe({ mime, data }) }); } catch (e) { console.error(e); aiError(res, e); }
}));
app.post("/api/ai/organize", rateLimit(20, 60_000), h(async (req, res) => {
  if (!aiConfigured()) return res.status(503).json({ error: "AI is not configured on the server (set GEMINI_API_KEY or ANTHROPIC_API_KEY)." });
  const { today, weekday, text, catalog, images } = Today.extend({
    text: z.string().max(8000).default(""),
    catalog: z.string().min(1).max(40000),
    images: z.array(z.object({ mime: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]), data: z.string().max(2_000_000) })).max(8).default([]),
  }).parse(req.body);
  if (!text.trim() && !images.length) return res.json({ items: [] });
  try { res.json({ items: await organize(today, weekday, text, catalog, images) }); } catch (e) { console.error(e); aiError(res, e); }
}));

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));
