import "./env.js";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { app, ensureReady } from "./app.js";
import { aiConfigured, AI_MODEL } from "./ai.js";

// Long-running server (local dev, Render, any VPS). On Vercel, api/server.ts uses the same app instead.
const dist = path.resolve("dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

await ensureReady();
const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`My Life OS server on http://localhost:${port} · AI ${aiConfigured() ? `on (${AI_MODEL})` : "off (set ANTHROPIC_API_KEY)"}`));
