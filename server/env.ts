// Loads ./.env if present (Node's built-in loader, no dependency). Imported first by server/index.ts.
import fs from "node:fs";
if (fs.existsSync(".env")) process.loadEnvFile(".env");
