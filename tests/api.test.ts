import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}/api`;
let srv: ChildProcess; let dir: string;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "lifeos-test-"));
  srv = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", DISABLE_RATE_LIMIT: "1" }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)); }
  throw new Error("server did not start");
});
after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

async function client(email: string) {
  let cookie = "";
  const call = async (p: string, method = "GET", body?: unknown) => {
    const r = await fetch(BASE + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    return { status: r.status, json: await r.json().catch(() => null) as any };
  };
  const reg = await call("/auth/register", "POST", { name: "T", email, password: "password123" });
  assert.equal(reg.status, 200);
  return Object.assign(call, { cookie: () => cookie });
}

test("session survives a fresh /auth/me call (page reload)", async () => {
  const c = await client("a@test.dev");
  const me = await c("/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, "a@test.dev");
});

test("unauthenticated requests are refused", async () => {
  const r = await fetch(`${BASE}/items`); assert.equal(r.status, 401);
  const m = await fetch(`${BASE}/auth/me`); assert.equal(m.status, 401);
});

test("PATCH only changes the fields sent (title kept when toggling done)", async () => {
  const c = await client("b@test.dev");
  const { json } = await c("/items", "POST", { collection: "tasks", title: "Write essay", data: { due: "2026-12-18", priority: "high" } });
  const id = json.item.id;
  const p = await c(`/items/${id}`, "PATCH", { done: true });
  assert.equal(p.json.item.title, "Write essay");
  assert.equal(p.json.item.done, true);
  assert.ok(p.json.item.done_at);
  const p2 = await c(`/items/${id}`, "PATCH", { data: { notes: "intro first" } });
  assert.deepEqual(p2.json.item.data, { due: "2026-12-18", priority: "high", notes: "intro first" });
  const p3 = await c(`/items/${id}`, "PATCH", { done: false });
  assert.equal(p3.json.item.done_at, null);
});

test("daily checkbox history: logs set, read and cleared", async () => {
  const c = await client("c@test.dev");
  await c("/logs", "PUT", { key: "habit-1", day: "2026-12-18", value: 1 });
  await c("/logs", "PUT", { key: "water", day: "2026-12-18", value: 6 });
  let l = (await c("/logs")).json.logs;
  assert.equal(l.length, 2);
  await c("/logs", "PUT", { key: "habit-1", day: "2026-12-18", value: null });
  l = (await c("/logs")).json.logs;
  assert.deepEqual(l.map((x: any) => x.key), ["water"]);
});

test("users are isolated from each other", async () => {
  const a = await client("d@test.dev"); const b = await client("e@test.dev");
  const { json } = await a("/items", "POST", { collection: "journal", title: "secret", data: { body: "private" } });
  assert.equal((await b("/items")).json.items.length, 0);
  assert.equal((await b(`/items/${json.item.id}`, "PATCH", { title: "hacked" })).status, 404);
  assert.equal((await b(`/items/${json.item.id}`, "DELETE")).status, 404);
  assert.equal((await a("/items")).json.items[0].title, "secret");
});

test("deleting a parent removes its children", async () => {
  const c = await client("f@test.dev");
  const g = (await c("/items", "POST", { collection: "goals", title: "Run 10k" })).json.item;
  await c("/items", "POST", { collection: "milestones", title: "5k", parent_id: g.id });
  await c(`/items/${g.id}`, "DELETE");
  assert.equal((await c("/items")).json.items.length, 0);
});

test("export → import round-trip re-maps ids and log keys", async () => {
  const c = await client("g@test.dev");
  const h = (await c("/items", "POST", { collection: "habits", title: "Read" })).json.item;
  await c("/items", "POST", { collection: "study_sessions", title: "s", data: { subject_id: h.id, minutes: 25 } });
  await c("/logs", "PUT", { key: h.id, day: "2026-12-17", value: 1 });
  await c("/logs", "PUT", { key: `relapse:${h.id}`, day: "2026-12-10", value: 1 });
  const backup = (await c("/export")).json;
  const d = await client("h@test.dev");
  const r = await d("/import", "POST", backup);
  assert.equal(r.status, 200);
  const items = (await d("/items")).json.items;
  const nh = items.find((i: any) => i.collection === "habits");
  assert.notEqual(nh.id, h.id);
  assert.equal(items.find((i: any) => i.collection === "study_sessions").data.subject_id, nh.id);
  const keys = (await d("/logs?from=2026-01-01")).json.logs.map((l: any) => l.key).sort();
  assert.deepEqual(keys, [nh.id, `relapse:${nh.id}`].sort());
});

test("AI endpoints say so honestly when no key is configured", async () => {
  const c = await client("i@test.dev");
  assert.equal((await c("/ai/status")).json.configured, false);
  const r = await c("/ai/chat", "POST", { today: "2026-12-18", messages: [{ role: "user", content: "hi" }] });
  assert.equal(r.status, 503);
});

test("bulk insert accepts a parent created in the same request", async () => {
  const c = await client("bulk@test.dev");
  const pid = "11111111-1111-4111-8111-111111111111";
  const r = await c("/items/bulk", "POST", { items: [{ id: pid, collection: "goals", title: "G" }, { collection: "milestones", parent_id: pid, title: "M" }] });
  assert.equal(r.status, 200);
  assert.equal(r.json.items[1].parent_id, pid);
  const bad = await c("/items/bulk", "POST", { items: [{ collection: "milestones", parent_id: "22222222-2222-4222-8222-222222222222", title: "X" }] });
  assert.equal(bad.status, 400);
});

test("images are stored in the database and private to their owner", async () => {
  const cookie = (await client("img@test.dev")).cookie();
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000200d1e0b6a70000000049454e44ae426082", "hex");
  const fd = new FormData(); fd.append("file", new Blob([png], { type: "image/png" }), "dot.png");
  const up = await fetch(`${BASE}/files`, { method: "POST", headers: { Cookie: cookie }, body: fd });
  assert.equal(up.status, 200);
  const { url } = await up.json() as { url: string };
  const got = await fetch(`http://127.0.0.1:${PORT}${url}`, { headers: { Cookie: cookie } });
  assert.equal(got.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), png);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}${url}`)).status, 401);
  const del = await fetch(`${BASE}/me`, { method: "DELETE", headers: { Cookie: cookie } });
  assert.equal(del.status, 200);
  const login = await fetch(`${BASE}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "img@test.dev", password: "password123" }) });
  assert.equal(login.status, 401);
});
