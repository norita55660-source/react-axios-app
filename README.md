# My Life OS

**Plan your life. Build your future. Become your best self.**

A personal life operating system with a deep purple, neon-pink glassmorphism look, built as a real full-stack app: accounts, a database, persistent checklists with history, and an AI assistant that runs server-side.

---

## Quick start

```bash
npm install
cp .env.example .env        # optional: add ANTHROPIC_API_KEY to turn on the AI features
npm run dev                 # API on :3001 + web on http://localhost:5173
```

Production:

```bash
npm run build               # builds the web app into dist/
npm start                   # serves API + web on http://localhost:3001
```

Requires Node 20.12 or newer. The SQLite database is created automatically in `data/` on first run; migrations are applied at startup.

| Script | What it does |
|---|---|
| `npm run dev` | API (auto-reload) + Vite dev server with `/api` proxy |
| `npm run build` | Production build of the client |
| `npm start` | Production server (serves `dist/` and the API) |
| `npm test` | Unit tests (parser, recurrence, streaks, money, prayer times) + API integration tests |
| `npm run typecheck` | TypeScript check across server, client and tests |

### Environment variables

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Turns on the AI features with Google Gemini (free tier available) when no Anthropic key is set. `GEMINI_MODEL` overrides the model (default: newest stable flash model the key can use). On the free tier Google may use prompts to improve its products. |
| `ANTHROPIC_API_KEY` | Turns on the AI assistant, AI brain-dump sorting and "Plan my day". Stays on the server and is never sent to the browser. Without it, those features say so and the app uses its built-in parser. |
| `AI_MODEL` | Optional model override (default `claude-opus-5-5`). |
| `JWT_SECRET` | Signs session cookies. If it isn't set, a random secret is generated once and kept in the database. |
| `DATA_DIR` | Database and uploads folder (default `./data`). |
| `PORT` | Server port (default `3001`). |
| `FORCE_SECURE_COOKIES` | `1` always marks the session cookie `Secure`. By default the flag follows the request protocol (`X-Forwarded-Proto` is trusted behind one proxy). |

### Deploying

Any Node host with a persistent disk works (a VPS, Render or Railway with a volume, Fly.io with a volume):

1. Set `JWT_SECRET`, plus `ANTHROPIC_API_KEY` if you want the AI features.
2. Mount a persistent volume and point `DATA_DIR` at it.
3. Run `npm ci && npm run build && npm start` behind HTTPS.

Back up the `DATA_DIR` folder, or have users export their data from Settings.

---

## What's inside

All 35 sidebar modules are working pages with real create, read, update and delete, saved to the database.

| Area | Modules |
|---|---|
| **Plan** | **Dashboard**: live clock and greeting; 3D progress orb on desktop and a flat ring on phones; 19 widgets you can reorder and hide. **My Day**: hour-by-hour time blocks, priorities, overdue tasks you can move into today, mood. **My Week**: 7-day time grid with drag-to-move (snaps to 15 minutes, works across days and with recurring events), click-to-create, category filters, brain dump. **Calendar**: month grid with deadlines from goals, exams and assignments, plus monthly goals. **Tasks**: today, upcoming, someday and done views; subtasks; notes; natural-language quick add. |
| **Rituals** | **Habits**: library, 12-week heatmap you can click to edit, streaks, best streak, 30-day rate, and "days without" quit habits with medals. **Routines**: morning, midday, evening and night steps with reminders. **Supplements**: your own list with your own doses (the app never suggests any), 7-day dots. **Prayers**: the five prayers with Arabic names, times calculated from your location with a method you choose (including a Morocco/Habous setting), madhab, per-prayer minute offsets, 30-day grid. |
| **Grow** | **Studies**: subjects, chapters with checkboxes, revision counts, a revision planner that spreads unfinished chapters before the exam, focus timer, timetable. **Exams**: countdowns, revision checklists, assignments, grades. **Career**: application kanban, objectives, skills, certificates, CV links. |
| **Body** | **Fitness**: workouts with sets, reps and kg; exercise library; gym calendar; weight and measurements; charts. **Health**: water glass and bottle, sleep hours and quality, 14-day charts. **Nutrition**: food diary, meal planner, recipes. **Beauty**: skincare and haircare routines, product library, hair log. **Self-Care**: appointments, maintenance, challenges, wishlist. |
| **Dream** | **Goals**: short, medium and long term; milestones with due dates; progress calculated from milestones; life wheel radar saved per month; 12 achievements computed from your data, shown in 3D. **Vision board**: photo upload, quotes, goals, categories, drag-to-reorder, CSS-3D coverflow. **Journal**: one page a day, autosaves, mood, 3 gratitudes, win and lesson, tags, search, optional private blur. **Notes**. |
| **Money** | **Finance**: income and expenses, categories, payment method, monthly budgets per category with over-budget alerts, 6-month comparison, category donut, cumulative spending. **Savings**: goals with deposits and withdrawals, history, the monthly amount needed to hit the deadline. All amounts use MAD by default (configurable) and are summed in integer cents. |
| **Create** | **Projects**: project cards with a kanban board each (drag on desktop, column picker on phones). **Business**: ideas, goals, work tasks, marketing, analytics log. **Content planner**: pipeline from idea to posted. |
| **Life** | **Travel**: trips with packing lists, dream destinations. **Outings**, **Social life**, **People I love** (with gift ideas), **Books** (reading status, page progress, yearly goal, ratings, quotes with page numbers), **Wishlist**, **Memories**. |
| **System** | **AI assistant**: streaming chat that can see your planner, saved conversations, "Plan my day" that proposes time blocks for you to approve. **Analytics**: 7, 30 or 90 days, all calculated from saved data. **Settings**: profile and avatar, password, 4 themes, animations and 3D toggles, widgets, hide sidebar modules, pin up to 4 modules to the mobile bar, notifications, week start, day start, currency, date format, water and sleep goals, prayer tracking, backup and restore, delete account. |

Across the app:

- **Search** (⌘K / Ctrl+K) across everything.
- **Quick add** (⌘J / Ctrl+J) in natural language, English and French: "Pilates thu 12pm", "dentiste demain 18h30", "walk every day 6pm". Includes dictation where the browser supports it.
- **Notification center** and reminders.
- **Undo** after any delete.
- Installable as a web app (PWA).
- Keyboard and screen-reader friendly: checkboxes use `role="checkbox"` and `aria-checked`.

### The checklist system

Every checkbox writes to the database:

- **One-off items** (tasks, chapters, milestones, packing lists) store `done` and `done_at`.
- **Daily items** (habits, routine steps, supplements, prayers, skincare) write one row per item per day to a `logs` table. That table drives the automatic daily reset, the per-day history, streaks, weekly dots, heatmaps, monthly stats and analytics.
- Unchecking deletes that day's row.
- History survives deleting and undoing an item.

---

## Architecture

```
server/            Express 5 + libSQL (local SQLite file, or Turso when TURSO_DATABASE_URL is set), run with tsx
  index.ts         REST API, auth, uploads, export/import, AI endpoints, static hosting
  db.ts            Schema + append-only migrations (schema_migrations table)
  auth.ts          bcrypt passwords, JWT in an httpOnly SameSite=Lax cookie, rate limiting
  ai.ts            Anthropic SDK: grounded system prompt, streaming chat, structured-output sorting
client/src/
  lib/             store (optimistic CRUD), dates, recurrence, NL parser, stats, money, prayer times, notifications
  modules/defs.ts  Module registry + schema-driven collections (used by Generic pages)
  components/      UI kit, CollectionView (checklist/daily/cards/list/kanban), forms, charts, 3D scenes
  pages/           One file per dedicated module
tests/             node:test unit + API integration tests
```

**Data model.** There are four tables:

- `users`: profile, plus settings stored as JSON.
- `items`: every record. Each row has a `collection`, an optional `parent_id` for sub-checklists, a `title`, `data` as JSON, `done`/`done_at` and a `position`.
- `logs`: `(user_id, key, day) → value`, used for daily checks and metrics such as `water`, `sleep`, `mood`, `prayer:fajr` and `wheel:career`.
- `files`: image uploads.

Every query is scoped to the signed-in user, and parent ownership is checked when an item is created or updated.

**3D.** Three.js through react-three-fiber is used in three places: the floating glass background, the dashboard progress orb and the achievements wall. Each is loaded on demand and shown only when WebGL is available, 3D is enabled and reduced motion is off; the background and the orb also need a screen at least 768px wide. If anything fails, a flat version is shown instead. The vision board coverflow is pure CSS 3D.

**Security.**

- Passwords are hashed with bcrypt (cost 12).
- The session cookie is httpOnly with SameSite=Lax.
- Login, registration, password changes and AI calls are rate limited.
- Every input is validated with zod.
- Uploads accept images only, up to 4 MB, are stored in the database, and each file is served only to its owner.
- Security headers are set (`nosniff`, `X-Frame-Options`, `Referrer-Policy`).
- The AI key stays on the server.

---

## Deploy on Vercel

The repo builds in Vercel's Build Output API format (`npm run build:vercel`, set in `vercel.json`): the client is served from Vercel's CDN and the whole Express API runs as one Node function.

1. On vercel.com: **Add New → Project**, import this GitHub repository, keep the defaults, deploy.
2. In the project: **Storage → Create / Connect → Turso** (free plan) and connect it to the project. It adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Without them the API cannot start (Vercel has no persistent disk).
3. Optional: **Settings → Environment Variables → `ANTHROPIC_API_KEY`** for the AI features.
4. **Redeploy** so the variables are picked up.

Tables are created automatically on the first request; the session secret is generated once and kept in the database (or set `JWT_SECRET`). Images are stored in the database, max 4 MB each.

## Deploy on Render

`render.yaml` is a Render Blueprint. On render.com: **New → Blueprint**, pick this repository, then fill `ANTHROPIC_API_KEY` (optional, enables the AI features) and apply. It creates one web service on the *starter* plan with a 1 GB disk mounted at `/var/data` for the SQLite database and uploads; `JWT_SECRET` is generated for you. The free plan has no persistent disk, so data would be lost on every restart: don't use it for real data.

## Testing

- `npm test` runs 21 tests:
  - **Unit:** natural-language parsing (EN/FR), recurrence with exceptions, streaks that skip unscheduled days, completion rates, rounding-safe money, week math, and prayer-time ordering for Casablanca.
  - **API:** sessions survive a reload; unauthenticated requests get 401; PATCH changes only the fields sent; logs can be set and cleared; users are isolated from each other; deleting a parent removes its children; export and import re-map ids; AI endpoints answer honestly when no key is set.
- The app was also driven end-to-end in Chromium (desktop and an iPhone 13 profile). Checks covered:
  - registration and onboarding;
  - checkbox persistence after a reload, for tasks and daily habits;
  - natural-language quick add and the brain dump;
  - finance totals, journal autosave and project kanban;
  - prayer location and logging, savings deposits, vision board uploads and books;
  - theme persistence and export;
  - every one of the 36 routes rendering;
  - no horizontal overflow on mobile and no page errors.

## Known limitations

- **AI features need `ANTHROPIC_API_KEY`.** The assistant, AI sorting and "Plan my day" were tested only for their not-configured behaviour, because no key was available while building. The streaming and structured-output code follows the SDK documentation but has not been run against the live API.
- **Reminders fire while the app is open** in a tab or as an installed PWA, and they respect browser permission. Push notifications with the app fully closed would need a Web Push (VAPID) server, which isn't implemented.
- **The interface text is in English.** The "language" setting changes how dates, times and numbers are formatted (for example fr-FR or ar-MA). Natural-language quick add understands English and French.
- **Weather** is fetched from Open-Meteo, from the browser, and only once a location is set.
- **Backups** reference uploaded images but don't embed them, so back up `DATA_DIR/uploads` alongside the JSON. Restoring a backup replaces the account's current data, and the app asks for confirmation first.
- **The 3D background is turned off on phones** for battery life; the flat versions are used there.

## Ideas for next steps

1. Web Push (VAPID) so reminders arrive while the app is closed.
2. Full interface translations (FR/AR) using the existing locale setting.
3. AI tool use, so the assistant can create and edit items directly with a confirm step.
4. Recurring transactions and monthly fixed charges in Finance.
5. Playwright tests committed to the repo and run in CI.
