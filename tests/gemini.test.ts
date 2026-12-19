import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// A stand-in for Google's Gemini REST API, so the integration is tested without a key or network.
const FAKE = 3998, PORT = 3997, BASE = `http://127.0.0.1:${PORT}/api`;
let fake: http.Server; let srv: ChildProcess; let dir: string;
const seen: { path: string; key?: string; body?: any }[] = [];
let overloaded = false; // when set, the newest model answers 503 like Google does under load

before(async () => {
  fake = http.createServer((req, res) => {
    let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => {
      seen.push({ path: req.url!, key: req.headers["x-goog-api-key"] as string, body: raw ? JSON.parse(raw) : undefined });
      if (req.url!.startsWith("/models?")) return res.end(JSON.stringify({ models: [
        { name: "models/gemini-2.0-flash", supportedGenerationMethods: ["generateContent"] },
        { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
        { name: "models/gemini-9.5-flash", supportedGenerationMethods: ["generateContent"] },
        { name: "models/gemini-9.9-flash-lite", supportedGenerationMethods: ["generateContent"] },
        { name: "models/gemini-9.5-pro", supportedGenerationMethods: ["generateContent"] },
      ] }));
      if (overloaded && req.url!.includes("gemini-2.5-flash:")) { res.statusCode = 503; return res.end(JSON.stringify({ error: { message: "The model is overloaded." } })); }
      if (req.url!.includes(":streamGenerateContent")) {
        res.setHeader("Content-Type", "text/event-stream");
        res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Safi, " }] } }] })}\r\n\r\n`);
        return res.end(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "zedt sport." }] }, finishReason: "STOP" }] })}\r\n\r\n`);
      }
      if (req.url!.includes(":generateContent") && raw.includes("You file things")) return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: [
        { ref: "t1", collection: "trips", title: "Istanbul", fields: [{ key: "start", value: "2027-05-01" }, { key: "budget", value: 8000 }], image: 0, parent: null, done: false },
      ] }) }] } }] }));
      if (req.url!.includes(":generateContent")) return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: [{ kind: "event", title: "Sport", date: "2026-12-19", time: "18:00" }] }) }] } }] }));
      res.statusCode = 404; res.end("{}");
    });
  }).listen(FAKE);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "lifeos-gemini-"));
  srv = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", GEMINI_API_KEY: "test-key", GEMINI_BASE_URL: `http://127.0.0.1:${FAKE}`, DISABLE_RATE_LIMIT: "1" }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)); }
  throw new Error("server did not start");
});
after(() => { srv.kill(); fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("Gemini: status, streamed chat and auto-add extraction", async () => {
  const reg = await fetch(`${BASE}/auth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "g@test.dev", password: "password123" }) });
  const Cookie = reg.headers.get("set-cookie")!.split(";")[0];
  const status = await (await fetch(`${BASE}/ai/status`, { headers: { Cookie } })).json();
  assert.deepEqual(status, { configured: true, provider: "gemini", model: "gemini-2.5-flash" }); // free-tier flash first, not lite/pro

  const chat = await fetch(`${BASE}/ai/chat`, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify({ today: "2026-12-18", messages: [{ role: "user", content: "zid sport ghedda 18h" }] }) });
  const sse = await chat.text();
  const text = sse.split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)).text ?? "").join("");
  assert.equal(text, "Safi, zedt sport.");
  const streamReq = seen.find((s) => s.path.includes(":streamGenerateContent"))!;
  assert.equal(streamReq.key, "test-key");
  assert.match(streamReq.body.systemInstruction.parts[0].text, /Planner snapshot/);
  assert.equal(streamReq.body.contents[0].role, "user");

  const sort = await (await fetch(`${BASE}/ai/sort`, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify({ today: "2026-12-18", weekday: "Friday", text: "zid sport ghedda 18h", mode: "act" }) })).json();
  assert.equal(sort.items.length, 1);
  assert.deepEqual(sort.items[0], { kind: "event", title: "Sport", date: "2026-12-19", time: "18:00", end: null, repeat: "none", category: "other", priority: null });
});

test("Gemini: an overloaded model falls back to the next one", async () => {
  const reg = await fetch(`${BASE}/auth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "g2@test.dev", password: "password123" }) });
  const Cookie = reg.headers.get("set-cookie")!.split(";")[0];
  overloaded = true; seen.length = 0;
  try {
    const chat = await fetch(`${BASE}/ai/chat`, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify({ today: "2026-12-18", messages: [{ role: "user", content: "salam" }] }) });
    const text = (await chat.text()).split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)).text ?? "").join("");
    assert.equal(text, "Safi, zedt sport.");
    const tried = seen.filter((s) => s.path.includes(":streamGenerateContent")).map((s) => s.path.split("/")[2].split(":")[0]);
    assert.deepEqual(tried, ["gemini-2.5-flash", "gemini-9.5-flash"]);
    const sort = await fetch(`${BASE}/ai/sort`, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify({ today: "2026-12-18", weekday: "Friday", text: "zid sport", mode: "act" }) });
    assert.equal(sort.status, 200);
  } finally { overloaded = false; }
});

test("Gemini: the reply is told exactly what the app added", async () => {
  const reg = await fetch(`${BASE}/auth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "g3@test.dev", password: "password123" }) });
  const Cookie = reg.headers.get("set-cookie")!.split(";")[0];
  for (const [added, expect] of [[["Workout: Lower body (2026-12-19)"], /Added to the planner by the app[^]*- Workout: Lower body \(2026-12-19\)/], [[], /Added to the planner by the app for the latest message: nothing\./]] as const) {
    seen.length = 0;
    await (await fetch(`${BASE}/ai/chat`, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify({ today: "2026-12-18", messages: [{ role: "user", content: "zid lower body ghedda" }], added }) })).text();
    const sys = seen.find((s) => s.path.includes(":streamGenerateContent"))!.body.systemInstruction.parts[0].text as string;
    assert.match(sys, expect);
    assert.match(sys, /Never say something was added if it is not in that list/);
  }
});

test("Gemini: organize sends photos inline and returns placed items", async () => {
  const reg = await fetch(`${BASE}/auth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "g4@test.dev", password: "password123" }) });
  const Cookie = reg.headers.get("set-cookie")!.split(";")[0];
  seen.length = 0;
  const r = await fetch(`${BASE}/ai/organize`, { method: "POST", headers: { Cookie, "Content-Type": "application/json" }, body: JSON.stringify({ today: "2026-12-19", weekday: "Saturday", text: "zid voyage l Istanbul f May, budget 8000", catalog: "trips — Travel › Trips (trip): start(date), budget(money), image(image)", images: [{ mime: "image/jpeg", data: "aGVsbG8=" }] }) });
  assert.equal(r.status, 200);
  const { items } = await r.json();
  assert.equal(items[0].collection, "trips");
  assert.deepEqual(items[0].fields, [{ key: "start", value: "2027-05-01" }, { key: "budget", value: "8000" }]); // numbers come back as text
  const req = seen.find((s) => s.path.includes(":generateContent"))!;
  const parts = req.body.contents[0].parts;
  assert.deepEqual(parts[2], { inlineData: { mimeType: "image/jpeg", data: "aGVsbG8=" } });
  assert.match(req.body.systemInstruction.parts[0].text, /Catalog[^]*trips — Travel/);
});
