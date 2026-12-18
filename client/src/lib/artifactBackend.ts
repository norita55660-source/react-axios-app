/**
 * Backend used when My Life OS runs as a Claude artifact (a claude.ai link that opens on phone or desktop).
 * It answers the same routes as the Express server, but stores everything in the artifact's `db`
 * under data/users/<id>/ — private to the signed-in person, synced across their devices.
 * Images go to `assets`; the AI features use `sample` (Claude answers through the viewer's own account).
 */
import { ApiError } from "./api";

type Data = Record<string, unknown>;
type ItemRec = { id: string; collection: string; parent_id: string | null; title: string; data: Data; done: boolean; done_at: string | null; position: number; created_at: string; updated_at: string };
type Profile = { name: string; avatar: string | null; settings: Data; created_at: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
type Claude = { use(name: string): Promise<any> };
const claude = (): Claude | undefined => (window as unknown as { claude?: Claude }).claude;
const use = (name: string) => claude()?.use(name) ?? Promise.resolve(null);

const withTimeout = <T,>(p: Promise<T>, ms: number, msg: string) => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new ApiError(503, msg)), ms))]);

let ready: Promise<void> | null = null;
let db: any = null; let uid = ""; let fallbackName = "";
const items = new Map<string, ItemRec>();
const logs = new Map<string, number>(); // "key|day" -> value
const monthsLoaded = new Set<string>();
let profile: Profile = { name: "", avatar: null, settings: {}, created_at: new Date().toISOString() };

const base = () => db.doc(`data/users/${uid}/profile`);
const itemsCol = () => base().collection("items");
const logsCol = () => base().collection("logs");

// One write at a time per document (platform rule): chain writes by path.
const chains = new Map<string, Promise<unknown>>();
function serial(path: string, fn: () => Promise<unknown>) {
  const prev = chains.get(path) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  chains.set(path, next);
  return next.catch((e: any) => { throw new ApiError(500, e?.code === "quota_exceeded" ? "Storage is full — delete some items or photos." : e?.message ?? "Could not save"); });
}

async function init() {
  const [d, u] = await withTimeout(Promise.all([use("db"), use("user")]), 30000, "Couldn't reach your Claude storage. Check your connection and reopen the link.");
  if (!d || !u) throw new ApiError(401, "Open this link while signed in to Claude to use your planner.");
  const id = await u.id();
  if (!id) throw new ApiError(401, "Open this link while signed in to Claude to use your planner.");
  db = d; uid = id;
  try { const me = await u.me(); fallbackName = String(me?.name ?? "").split(" ")[0] ?? ""; } catch { /* name optional */ }
  const [p, its, lg] = await Promise.all([base().get(), itemsCol().get(), logsCol().get()]);
  if (p.exists) profile = { ...profile, ...(p.data() as Partial<Profile>) };
  for (const s of its.docs) items.set(s.id, { ...(s.data() as ItemRec), id: s.id });
  for (const s of lg.docs) { monthsLoaded.add(s.id); const e = (s.data() as { e?: Record<string, number> }).e ?? {}; for (const [k, v] of Object.entries(e)) logs.set(k, v); }
}
const ensure = () => (ready ??= init().catch((e) => { ready = null; throw e; }));

const saveProfile = () => serial("profile", () => base().set(JSON.parse(JSON.stringify(profile))));
const saveItem = (it: ItemRec) => serial(`i/${it.id}`, () => itemsCol().doc(it.id).set(JSON.parse(JSON.stringify(it))));
const dropItem = (id: string) => serial(`i/${id}`, () => itemsCol().doc(id).delete());
function saveMonth(m: string) {
  return serial(`l/${m}`, () => {
    const e: Record<string, number> = {};
    for (const [k, v] of logs) if (k.slice(k.lastIndexOf("|") + 1, k.lastIndexOf("|") + 8) === m) e[k] = v;
    monthsLoaded.add(m);
    return Object.keys(e).length ? logsCol().doc(m).set({ e }) : logsCol().doc(m).delete();
  });
}

const publicUser = () => ({ id: uid, email: "", name: profile.name || fallbackName || "", avatar: profile.avatar, settings: profile.settings, created_at: profile.created_at });
const now = () => new Date().toISOString();
const newId = () => crypto.randomUUID();

function makeItem(raw: any): ItemRec {
  if (!raw || typeof raw.collection !== "string" || !/^[a-z_]+$/.test(raw.collection)) throw new ApiError(400, "Invalid item");
  if (raw.parent_id && !items.has(raw.parent_id)) throw new ApiError(400, "parent not found");
  const t = now();
  return { id: typeof raw.id === "string" ? raw.id : newId(), collection: raw.collection, parent_id: raw.parent_id ?? null, title: String(raw.title ?? "").slice(0, 2000), data: raw.data ?? {}, done: !!raw.done, done_at: raw.done ? t : null, position: typeof raw.position === "number" ? raw.position : Date.now(), created_at: t, updated_at: t };
}
function descendants(id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const it of items.values()) if (it.parent_id === out[i]) out.push(it.id);
  return out;
}

async function wipeAll() {
  const ids = [...items.keys()]; items.clear();
  const months = [...monthsLoaded]; logs.clear();
  await Promise.all([...ids.map(dropItem), ...months.map((m) => serial(`l/${m}`, () => logsCol().doc(m).delete()))]);
  monthsLoaded.clear();
}

// ── AI (Claude via the viewer's account) ──
export function planContext(today: string) {
  const all = [...items.values()];
  const by = (c: string) => all.filter((r) => r.collection === c);
  const d = (r: ItemRec, k: string) => r.data[k] as string | undefined;
  const weekAgo = (() => { const x = new Date(today + "T00:00"); x.setDate(x.getDate() - 7); return x.toISOString().slice(0, 10); })();
  const recent = [...logs].map(([k, v]) => { const i = k.lastIndexOf("|"); return { key: k.slice(0, i), day: k.slice(i + 1), value: v }; }).filter((l) => l.day >= weekAgo);
  const lines: string[] = [`Today is ${today}.`];
  const open = by("tasks").filter((t) => !t.done).slice(0, 60);
  lines.push(`Open tasks (${open.length}):`, ...open.map((t) => `- ${t.title}${d(t, "due") ? ` (due ${d(t, "due")})` : ""}${d(t, "priority") ? ` [${d(t, "priority")}]` : ""}`));
  const ev = by("events").filter((e) => (d(e, "date") ?? "") >= today || (d(e, "repeat") && d(e, "repeat") !== "none")).slice(0, 60);
  lines.push("Calendar events (upcoming / recurring):", ...ev.map((e) => `- ${e.title} on ${d(e, "date")}${d(e, "time") ? ` ${d(e, "time")}` : ""}${d(e, "end") ? `-${d(e, "end")}` : ""}${d(e, "repeat") && d(e, "repeat") !== "none" ? ` (repeats ${d(e, "repeat")})` : ""}`));
  lines.push("Habits:", ...by("habits").map((h) => `- ${h.title}: done ${recent.filter((l) => l.key === h.id).length}/7 of the last 7 days`));
  lines.push("Goals:", ...by("goals").map((g) => { const ms = by("milestones").filter((m) => m.parent_id === g.id); return `- ${g.title}${d(g, "deadline") ? ` (deadline ${d(g, "deadline")})` : ""}: ${ms.filter((m) => m.done).length}/${ms.length} milestones`; }));
  const ex = by("exams").filter((e) => (d(e, "date") ?? "") >= today);
  if (ex.length) lines.push("Upcoming exams:", ...ex.map((e) => `- ${e.title} on ${d(e, "date")}`));
  const subj = by("subjects");
  if (subj.length) lines.push("Study subjects:", ...subj.map((s) => { const ch = by("chapters").filter((c) => c.parent_id === s.id); return `- ${s.title}: ${ch.filter((c) => c.done).length}/${ch.length} chapters done`; }));
  const w = recent.filter((l) => l.key === "water"), sl = recent.filter((l) => l.key === "sleep");
  if (w.length) lines.push(`Water (glasses, last 7 days): ${w.map((x) => `${x.day}: ${x.value}`).join(", ")}`);
  if (sl.length) lines.push(`Sleep (hours, last 7 days): ${sl.map((x) => `${x.day}: ${x.value}`).join(", ")}`);
  return lines.join("\n");
}

const SYSTEM = `You are the personal assistant inside "My Life OS", a life planner. You help the user plan days and weeks, prioritise, organise studies, plan goals, reflect and optimise their schedule.
Ground every answer in the planner snapshot you are given; when something is not in it, say so rather than inventing it. Be warm, concise and practical. Reply in the language the user writes in (including Moroccan Darija). Use short headings and bullet lists when planning. Times are 24h local time.
Never prescribe supplements or medication or invent dosages; for health questions, suggest talking to a professional.
The app itself adds to the planner every task, event, habit or note the user explicitly asks for in their latest message, and shows them what it added. So when they ask to add, schedule or remember something, confirm it in one short sentence (what and when) and never say you cannot add things. Do not claim to add things they did not ask for.`;

export async function aiAvailable() { try { return !!(await withTimeout(use("sample"), 20000, "")); } catch { return false; } }

export async function artifactChat(messages: { role: string; content: string }[], onText: (t: string) => void, signal: AbortSignal, today: string) {
  await ensure();
  const sample = await use("sample");
  if (!sample) throw new ApiError(503, "Claude isn't available in this view.");
  const convo = messages.slice(-30).map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  convo[0] = { ...convo[0], content: `${SYSTEM}\n\nPlanner snapshot:\n${planContext(today)}\n\n---\n\n${convo[0].content}` };
  let last = "";
  try {
    const r = await sample(convo, { signal, cache: false, onText: ({ text }: { text: string }) => { if (text.startsWith(last)) onText(text.slice(last.length)); last = text; } });
    if (r.text.length > last.length && r.text.startsWith(last)) onText(r.text.slice(last.length));
    if (r.truncated) onText("\n\n_(Reply cut short.)_");
  } catch (e: any) {
    if (signal.aborted) { const err = new Error("aborted"); err.name = "AbortError"; throw err; }
    throw new Error(e?.code === "not_granted" ? "Allow Claude for this page to use the assistant." : e?.code === "rate_limited" ? "Claude is busy — try again in a minute." : e?.message ?? "AI request failed");
  }
}

const ACT = `Read the user's chat message and extract ONLY the things they explicitly ask to add, schedule, plan, remember or track (for example "add", "remind me", "I have a meeting tomorrow at 3", "zid", "ajoute", "ذكرني", "عندي موعد"). Questions, feelings and requests for advice are not items. If nothing should be added, return {"items":[]}. Anything with a day and time is an "event"; to-dos are "task" (due date in "date" if mentioned); repeating routines are "habit"; ideas to keep are "note". Resolve relative dates against today. Keep titles short, in the user's language.`;

async function aiSort(body: any) {
  const sample = await use("sample");
  if (!sample) throw new ApiError(503, "Claude isn't available in this view.");
  const mode = body.mode === "plan" ? "plan" : body.mode === "act" ? "act" : "sort";
  const instructions = mode === "act" ? ACT : mode === "sort"
    ? `Sort each thought from this brain dump into planner items. Anything with a specific day/time is an "event"; to-dos without a time are "task" (put a due date in "date" if one is mentioned); things that repeat ("every day", "3x a week") are "habit" or a repeating event when they have a time; the rest are "note". Resolve relative dates against today. Keep titles short and in the user's language.`
    : `Using the planner snapshot, propose time blocks for the request below. Return "event" items with date, time and end for each block, plus "task" items for anything that should simply be done. Avoid clashing with existing events. Keep it realistic, with breaks.`;
  const prompt = `${instructions}
Today is ${body.weekday} ${body.today}.${mode === "plan" ? `\nPlanner snapshot:\n${planContext(body.today)}` : ""}

Answer with JSON only: {"items":[{"kind":"task|event|habit|note","title":string,"date":"YYYY-MM-DD"|null,"time":"HH:MM"|null,"end":"HH:MM"|null,"repeat":"none|daily|weekly|weekdays","category":"work|study|sport|family|social|self|health|other","priority":"high|medium|low"|null}]}

Input:
${String(body.text).slice(0, 8000)}`;
  let v: any;
  try { v = await sample.json(prompt, { modelTier: "quick" }); }
  catch (e: any) { throw new ApiError(502, e?.code === "not_granted" ? "Allow Claude for this page to use AI sorting." : "AI returned an unreadable answer, please try again."); }
  const K = ["task", "event", "habit", "note"], R = ["none", "daily", "weekly", "weekdays"], C = ["work", "study", "sport", "family", "social", "self", "health", "other"];
  const ok = (s: unknown, re: RegExp) => (typeof s === "string" && re.test(s) ? s : null);
  const list = Array.isArray(v?.items) ? v.items : [];
  return list.filter((i: any) => i && typeof i.title === "string" && i.title.trim()).map((i: any) => ({
    kind: K.includes(i.kind) ? i.kind : "task", title: i.title.trim().slice(0, 200),
    date: ok(i.date, /^\d{4}-\d{2}-\d{2}$/), time: ok(i.time, /^\d{2}:\d{2}$/), end: ok(i.end, /^\d{2}:\d{2}$/),
    repeat: R.includes(i.repeat) ? i.repeat : "none", category: C.includes(i.category) ? i.category : "other",
    priority: ["high", "medium", "low"].includes(i.priority) ? i.priority : null,
  }));
}

// ── router ──
export async function artifactApi<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body ? "POST" : "GET");
  const [p, qs] = path.split("?");
  const body = opts.body as any;
  const r = (x: unknown) => x as T;

  if (p === "/ai/status") return r({ configured: await aiAvailable(), model: "Claude (your account)" });
  await ensure();

  if (p === "/auth/me") return r({ user: publicUser() });
  if (p === "/auth/logout") return r({ ok: true });
  if (p === "/me" && method === "PATCH") {
    if (typeof body.name === "string" && body.name.trim()) profile.name = body.name.trim().slice(0, 80);
    if (body.settings) profile.settings = { ...profile.settings, ...body.settings };
    if (body.avatar !== undefined) profile.avatar = body.avatar;
    await saveProfile();
    return r({ user: publicUser() });
  }
  if (p === "/me" && method === "DELETE") { await wipeAll(); profile = { name: "", avatar: null, settings: {}, created_at: now() }; await serial("profile", () => base().delete()); return r({ ok: true }); }
  if (p === "/me/password") throw new ApiError(400, "Your planner is protected by your Claude sign-in.");

  if (p === "/items" && method === "GET") return r({ items: [...items.values()] });
  if (p === "/items" && method === "POST") { const it = makeItem(body); items.set(it.id, it); await saveItem(it); return r({ item: it }); }
  if (p === "/items/bulk") {
    const out = (body.items as unknown[]).slice(0, 500).map(makeItem);
    for (const it of out) items.set(it.id, it);
    await Promise.all(out.map(saveItem));
    return r({ items: out });
  }
  const m = p.match(/^\/items\/([\w-]+)$/);
  if (m) {
    const cur = items.get(m[1]);
    if (!cur) throw new ApiError(404, "Not found");
    if (method === "DELETE") {
      const ids = descendants(cur.id);
      for (const id of ids) items.delete(id);
      await Promise.all(ids.map(dropItem));
      return r({ ok: true, deleted: ids.length });
    }
    if (body.parent_id && !items.has(body.parent_id)) throw new ApiError(400, "parent not found");
    const data = body.data ? (body.replaceData ? body.data : { ...cur.data, ...body.data }) : cur.data;
    const done = body.done === undefined ? cur.done : !!body.done;
    const next: ItemRec = {
      ...cur, data, done,
      done_at: body.done === undefined ? cur.done_at : body.done ? (cur.done ? cur.done_at : now()) : null,
      title: typeof body.title === "string" ? body.title.slice(0, 2000) : cur.title,
      position: typeof body.position === "number" ? body.position : cur.position,
      parent_id: body.parent_id === undefined ? cur.parent_id : body.parent_id, updated_at: now(),
    };
    items.set(cur.id, next); await saveItem(next);
    return r({ item: next });
  }

  if (p === "/logs" && method === "GET") {
    const from = new URLSearchParams(qs ?? "").get("from") ?? "0000";
    return r({ logs: [...logs].map(([k, v]) => { const i = k.lastIndexOf("|"); return { key: k.slice(0, i), day: k.slice(i + 1), value: v }; }).filter((l) => l.day >= from) });
  }
  if (p === "/logs" && method === "PUT") {
    const { key, day, value } = body as { key: string; day: string; value: number | null };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !key) throw new ApiError(400, "Invalid log");
    if (value === null) logs.delete(`${key}|${day}`); else logs.set(`${key}|${day}`, Number(value));
    await saveMonth(day.slice(0, 7));
    return r({ ok: true });
  }

  if (p === "/files" && method === "POST") {
    const assets = await use("assets");
    if (!assets) throw new ApiError(403, "Photo uploads aren't available in this view.");
    const f = (body as FormData).get("file") as File;
    if (!f || !f.type.startsWith("image/")) throw new ApiError(400, "Images only");
    if (f.size > 8 * 1024 * 1024) throw new ApiError(400, "Image is larger than 8 MB");
    const a = await assets.upload(f);
    return r({ id: a.id, url: a.url ?? `/_blob/${a.id}` });
  }

  if (p === "/export") return r({ app: "my-life-os", version: 1, exported_at: now(), profile: { name: profile.name, settings: profile.settings }, items: [...items.values()], logs: (await artifactApi<{ logs: unknown[] }>("/logs")).logs });
  if (p === "/import") {
    if (body?.app !== "my-life-os" || !Array.isArray(body.items) || !Array.isArray(body.logs)) throw new ApiError(400, "That file isn't a My Life OS backup");
    const map = new Map<string, string>(body.items.map((i: ItemRec) => [i.id, newId()]));
    const remapData = (d: Data) => Object.fromEntries(Object.entries(d ?? {}).map(([k, v]) => [k, typeof v === "string" && map.has(v) ? map.get(v) : v]));
    const remapKey = (k: string) => map.get(k) ?? k.replace(/^([a-z_]+):(.+)$/, (mm, pre: string, rest: string) => (map.has(rest) ? `${pre}:${map.get(rest)}` : mm));
    await wipeAll();
    const t = now();
    const its: ItemRec[] = body.items.map((i: ItemRec) => ({ id: map.get(i.id)!, collection: i.collection, parent_id: i.parent_id ? map.get(i.parent_id) ?? null : null, title: i.title, data: remapData(i.data), done: !!i.done, done_at: i.done_at ?? null, position: i.position ?? Date.now(), created_at: i.created_at ?? t, updated_at: t }));
    for (const it of its) items.set(it.id, it);
    for (const l of body.logs as { key: string; day: string; value: number }[]) if (/^\d{4}-\d{2}-\d{2}$/.test(l.day)) logs.set(`${remapKey(l.key)}|${l.day}`, l.value);
    if (body.profile?.settings) profile.settings = body.profile.settings;
    await Promise.all([...its.map(saveItem), ...[...new Set([...logs.keys()].map((k) => k.slice(k.lastIndexOf("|") + 1, k.lastIndexOf("|") + 8)))].map(saveMonth), saveProfile()]);
    return r({ ok: true, items: its.length, logs: body.logs.length });
  }
  if (p.startsWith("/auth/")) throw new ApiError(400, "Sign-in is handled by Claude.");
  throw new ApiError(404, "Not found");
}

export async function artifactDownload(filename: string, text: string) {
  const dl = await use("downloads");
  if (!dl) throw new Error("Downloads aren't available in this view.");
  await dl.save({ filename, data: new Blob([text], { type: "application/json" }) });
}
