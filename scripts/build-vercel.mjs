// Builds the app in Vercel's Build Output API format (.vercel/output): static client + one Node function for /api.
import { build } from "esbuild";
import { execSync } from "node:child_process";
import fs from "node:fs";

const out = ".vercel/output";
fs.rmSync(out, { recursive: true, force: true });
execSync("npx vite build", { stdio: "inherit" });
fs.cpSync("dist", `${out}/static`, { recursive: true });

const fn = `${out}/functions/api.func`;
await build({
  entryPoints: ["server/vercel.ts"],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  // The hosted (HTTP) libSQL client: no native binaries needed in the function.
  alias: { "@libsql/client": "@libsql/client/web" },
  banner: { js: `import { createRequire } from "node:module"; const require = createRequire(import.meta.url);` },
  logLevel: "info",
});
fs.writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({
  runtime: "nodejs22.x",
  handler: "index.mjs",
  launcherType: "Nodejs",
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
  maxDuration: 60,
}, null, 2));
fs.writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: "/assets/(.*)", headers: { "Cache-Control": "public, max-age=31536000, immutable" }, continue: true },
    { handle: "filesystem" },
    { src: "/api(/.*)?", dest: "/api" },
    { src: "/(.*)", dest: "/index.html" },
  ],
}, null, 2));
console.log("Vercel output ready in .vercel/output");
