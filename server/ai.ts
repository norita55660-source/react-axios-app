import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "./db.js";
import { geminiConfigured, geminiModel, geminiStream, geminiJson, type InlineImage } from "./gemini.js";

/**
 * Real AI integration. The key never leaves the server.
 * Claude when ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) is set, otherwise Google Gemini when GEMINI_API_KEY is set.
 */
export const AI_MODEL = process.env.AI_MODEL ?? "claude-opus-5-5";
let client: Anthropic | null = null;
const anthropicConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
export function aiProvider(): "anthropic" | "gemini" | null {
  return anthropicConfigured() ? "anthropic" : geminiConfigured() ? "gemini" : null;
}
export function aiConfigured() { return aiProvider() !== null; }
/** The model answers come from, for the status endpoint (null when AI is off or the Gemini model can't be listed). */
export async function aiModel(): Promise<string | null> {
  const p = aiProvider();
  if (p === "anthropic") return AI_MODEL;
  if (p === "gemini") return geminiModel().catch(() => null);
  return null;
}
function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

type Row = { collection: string; title: string; data: string; done: number; parent_id: string | null; id: string };

/** Build a compact, factual snapshot of the user's planner for grounding the assistant. */
export async function buildContext(userId: string, today: string): Promise<string> {
  const rows = await db.all<Row>(`SELECT id, collection, title, data, done, parent_id FROM items WHERE user_id = ? AND collection IN
     ('tasks','events','habits','goals','milestones','exams','subjects','chapters','routine','supplements','projects','assignments')`, userId);
  const parse = (r: Row) => ({ ...r, d: JSON.parse(r.data || "{}") as Record<string, unknown> });
  const all = rows.map(parse);
  const by = (c: string) => all.filter((r) => r.collection === c);
  const logs = await db.all<{ key: string; day: string; value: number }>(`SELECT key, day, value FROM logs WHERE user_id = ? AND day >= date(?, '-7 day')`, userId, today);
  const lines: string[] = [`Today is ${today}.`];
  const openTasks = by("tasks").filter((t) => !t.done).slice(0, 60);
  lines.push(`Open tasks (${openTasks.length}):`, ...openTasks.map((t) => `- ${t.title}${t.d.due ? ` (due ${t.d.due})` : ""}${t.d.priority ? ` [${t.d.priority}]` : ""}`));
  const events = by("events").filter((e) => typeof e.d.date === "string" && (e.d.date as string) >= today || e.d.repeat && e.d.repeat !== "none").slice(0, 60);
  lines.push(`Calendar events (upcoming / recurring):`, ...events.map((e) => `- ${e.title} on ${e.d.date}${e.d.time ? ` ${e.d.time}` : ""}${e.d.end ? `-${e.d.end}` : ""}${e.d.repeat && e.d.repeat !== "none" ? ` (repeats ${e.d.repeat})` : ""}`));
  const habits = by("habits");
  lines.push(`Habits:`, ...habits.map((h) => {
    const n = logs.filter((l) => l.key === h.id).length;
    return `- ${h.title}: done ${n}/7 of the last 7 days`;
  }));
  const goals = by("goals");
  lines.push(`Goals:`, ...goals.map((g) => {
    const ms = by("milestones").filter((m) => m.parent_id === g.id);
    return `- ${g.title}${g.d.deadline ? ` (deadline ${g.d.deadline})` : ""}: ${ms.filter((m) => m.done).length}/${ms.length} milestones`;
  }));
  const exams = by("exams").filter((e) => typeof e.d.date === "string" && (e.d.date as string) >= today);
  if (exams.length) lines.push(`Upcoming exams:`, ...exams.map((e) => `- ${e.title} on ${e.d.date}`));
  const subjects = by("subjects");
  if (subjects.length) lines.push(`Study subjects:`, ...subjects.map((s) => {
    const ch = by("chapters").filter((c) => c.parent_id === s.id);
    return `- ${s.title}: ${ch.filter((c) => c.done).length}/${ch.length} chapters done`;
  }));
  const water = logs.filter((l) => l.key === "water");
  const sleep = logs.filter((l) => l.key === "sleep");
  if (water.length) lines.push(`Water (glasses, last 7 days): ${water.map((w) => `${w.day}: ${w.value}`).join(", ")}`);
  if (sleep.length) lines.push(`Sleep (hours, last 7 days): ${sleep.map((w) => `${w.day}: ${w.value}`).join(", ")}`);
  return lines.join("\n");
}

const SYSTEM = `You are the personal assistant inside "My Life OS", a life planner. You help the user plan days and weeks, prioritise, organise studies, plan goals, reflect and optimise their schedule.
Ground every answer in the planner snapshot you are given; when something is not in it, say so rather than inventing it. Be warm, concise and practical. Use short headings and bullet lists when planning. Times are 24h local time.
Never prescribe supplements or medication or invent dosages; for health questions, suggest talking to a professional.
The app itself adds to the planner what the user explicitly asks for in their latest message (tasks, events, workouts, habits, notes) and shows them what it added. You are told below exactly what it added. Confirm only those items, in one short sentence (what and when). Never say something was added if it is not in that list: if the user asked to add something that is missing from it, say plainly that it was not added and ask them to say it again more precisely (or use the + button).
Always reply in the language and script of the user's latest message: Moroccan Darija written in Latin letters (e.g. "zid", "ghedda", "bghit") gets a reply in Darija with Latin letters, Arabic script gets Arabic, French gets French, English gets English.`;

export type ChatMessage = { role: "user" | "assistant"; content: string };

export async function streamChat(userId: string, today: string, messages: ChatMessage[], onText: (t: string) => void, added?: string[] | null, voice = false) {
  const context = await buildContext(userId, today)
    + (added === undefined || added === null ? "" : (added.length
      ? `\n\nAdded to the planner by the app for the latest message:${added.map((a) => `\n- ${a}`).join("")}\n(The app added these just now, because of this message; that is why they already appear in the snapshot above. Confirm them to the user as added now.)`
      : `\n\nAdded to the planner by the app for the latest message: nothing.`));
  if (voice && messages.length) {
    const last = messages[messages.length - 1];
    messages = [...messages.slice(0, -1), { ...last, content: `${last.content}\n\n[Note from the app: the user is speaking by voice and your reply will be read aloud. Answer in 1 to 3 short spoken sentences, no lists, no markdown, no emojis. If they speak Moroccan Darija, write your Darija reply in Arabic script so it can be read aloud.]` }];
  }
  // Also attach the add report to the latest message itself, where the model weighs it most.
  if (added && messages.length) {
    const last = messages[messages.length - 1];
    const note = added.length
      ? `[Note from the app, not written by the user: because of this message the app has JUST NOW added: ${added.join("; ")}. These are new, not old. Confirm them as added.]`
      : `[Note from the app, not written by the user: nothing was added to the planner for this message.]`;
    messages = [...messages.slice(0, -1), { ...last, content: `${last.content}\n\n${note}` }];
  }
  if (aiProvider() === "gemini") return geminiStream(`${SYSTEM}\n\nPlanner snapshot:\n${context}`, messages.slice(-30), onText);
  const stream = getClient().beta.messages.stream({
    model: AI_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium" },
    system: [{ type: "text", text: SYSTEM }, { type: "text", text: `Planner snapshot:\n${context}` }],
    messages: messages.slice(-30),
  } as never);
  for await (const event of stream as AsyncIterable<{ type: string; delta?: { type: string; text?: string } }>) {
    if (event.type === "content_block_delta" && event.delta?.type === "text_delta" && event.delta.text) onText(event.delta.text);
  }
  const final = await (stream as unknown as { finalMessage(): Promise<{ stop_reason: string }> }).finalMessage();
  if (final.stop_reason === "refusal") onText("\n\n_I can't help with that request._");
  if (final.stop_reason === "max_tokens") onText("\n\n_(Reply cut short.)_");
}

export const SortedItem = z.object({
  kind: z.enum(["task", "event", "workout", "habit", "note"]),
  title: z.string().min(1),
  date: z.string().nullable(),
  time: z.string().nullable(),
  end: z.string().nullable(),
  repeat: z.enum(["none", "daily", "weekly", "weekdays"]),
  category: z.enum(["work", "study", "sport", "family", "social", "self", "health", "other"]),
  priority: z.enum(["high", "medium", "low"]).nullable(),
  duration: z.number().int().positive().max(1440).nullable().optional(),
});
const SortResult = z.object({ items: z.array(SortedItem) });
// Gemini's JSON mode doesn't enforce the schema: fill missing optional fields before validating.
const LenientResult = z.object({ items: z.array(z.preprocess((v) => (v && typeof v === "object" ? { date: null, time: null, end: null, repeat: "none", category: "other", priority: null, ...v } : v), SortedItem)) });

const SORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "title", "date", "time", "end", "duration", "repeat", "category", "priority"],
        properties: {
          kind: { type: "string", enum: ["task", "event", "workout", "habit", "note"] },
          title: { type: "string" },
          date: { type: ["string", "null"], description: "YYYY-MM-DD" },
          time: { type: ["string", "null"], description: "HH:MM 24h start" },
          end: { type: ["string", "null"], description: "HH:MM 24h end" },
          duration: { type: ["integer", "null"], description: "minutes, workouts only" },
          repeat: { type: "string", enum: ["none", "daily", "weekly", "weekdays"] },
          category: { type: "string", enum: ["work", "study", "sport", "family", "social", "self", "health", "other"] },
          priority: { type: ["string", "null"], enum: ["high", "medium", "low", null] },
        },
      },
    },
  },
};

/** Turn a free-form brain dump (or a planning request) into structured planner items. */
export const ACT_INSTRUCTIONS = `Read the user's chat message and extract ONLY the things they explicitly ask to add, schedule, plan, remember or track (for example "add", "remind me", "I have a meeting tomorrow at 3", "zid", "ajoute", "ذكرني", "عندي موعد"). Questions, feelings and requests for advice are not items. If nothing should be added, return {"items":[]}. Gym sessions, sport, training, running, yoga, pilates and other workouts are "workout" (date, optional time, duration in minutes if said; category "sport"). Anything else with a day and time is an "event"; to-dos are "task" (due date in "date" if mentioned); repeating routines are "habit"; ideas to keep are "note". Resolve relative dates against today. Keep titles short, in the user's language.`;

/** The next days spelled out, so "tomorrow" / "ghedda" / "demain" / "غدا" / "lundi" never land on the wrong date. */
function dateTable(today: string) {
  const base = new Date(`${today}T12:00:00Z`);
  const rows = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(base.getTime() + i * 86_400_000);
    const iso = d.toISOString().slice(0, 10), name = d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
    return `${iso} = ${name}${i === 0 ? " (today; lyoum, aujourd'hui, اليوم)" : i === 1 ? " (tomorrow; ghedda/ghda, demain, غدا)" : i === 2 ? " (day after tomorrow; ba3d ghedda, après-demain, بعد غدا)" : ""}`;
  });
  return `Dates to use:\n${rows.join("\n")}\n`;
}

export async function sortBrainDump(userId: string, today: string, weekday: string, text: string, mode: "sort" | "plan" | "act") {
  const instructions = mode === "act" ? ACT_INSTRUCTIONS : mode === "sort"
    ? `Sort each thought from this brain dump into planner items. Anything with a specific day/time is an "event"; to-dos without a time are "task" (put a due date in "date" if one is mentioned); things that repeat ("every day", "3x a week") are "habit" or a repeating event when they have a time; the rest are "note". Resolve relative dates against today. Keep titles short and in the user's language.`
    : `Using the planner snapshot, propose time blocks for the request below. Return "event" items with date, time and end for each block, plus "task" items for anything that should simply be done. Avoid clashing with existing events. Keep it realistic, with breaks.`;
  const snapshot = mode === "plan" ? await buildContext(userId, today) : "";
  const system = `${instructions}\nToday is ${weekday} ${today}.\n${dateTable(today)}${snapshot ? `\nPlanner snapshot:\n${snapshot}` : ""}`;
  if (aiProvider() === "gemini") return (await geminiJson(system, text, JSON.stringify(SORT_SCHEMA), LenientResult)).items;
  const res = await getClient().beta.messages.create({
    model: AI_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: SORT_SCHEMA } },
    system,
    messages: [{ role: "user", content: text }],
  } as never) as unknown as { stop_reason: string; content: { type: string; text?: string }[] };
  if (res.stop_reason === "refusal") throw new Error("The assistant declined this request.");
  const txt = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let json: unknown;
  try { json = JSON.parse(txt); } catch { throw new Error("AI returned an unreadable answer, please try again."); }
  return SortResult.parse(json).items;
}

// ───────── Organize: one message (with photos) → items anywhere in the app ─────────
const ORGANIZE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["ref", "collection", "title", "fields", "image", "parent", "done"],
        properties: {
          ref: { type: "string", description: "short id like a1, used by sub-items as parent" },
          collection: { type: "string" },
          title: { type: "string" },
          fields: { type: "array", items: { type: "object", additionalProperties: false, required: ["key", "value"], properties: { key: { type: "string" }, value: { type: "string" } } } },
          image: { type: ["integer", "null"], description: "number of the attached photo for this item" },
          parent: { type: ["string", "null"], description: "ref of the parent item created in this same answer" },
          done: { type: "boolean" },
        },
      },
    },
  },
};
const Proposal = z.object({
  ref: z.string().nullable().optional(), collection: z.string(), title: z.string(),
  fields: z.array(z.object({ key: z.string(), value: z.union([z.string(), z.number(), z.boolean()]).transform(String) })).default([]),
  image: z.number().int().nullable().optional(), parent: z.string().nullable().optional(), done: z.boolean().nullable().optional(),
});
const OrganizeResult = z.object({ items: z.array(Proposal) });

const ORGANIZE_INSTRUCTIONS = `You file things into the user's life planner app. Read their message (and the attached photos, numbered from 0) and return every item they explicitly ask to add, save, plan, track or remember, each in the best place from the catalog below. One message can hold many items for different places: split them.
Rules:
- Use only collections and field keys from the catalog; for [a|b|c] fields use one of those values exactly. Dates YYYY-MM-DD (resolve "ghedda", "demain", weekdays… against the date table), times HH:MM, amounts as plain numbers.
- Attach a photo with "image": its number, to the item it belongs to (wishlist item, trip, vision board picture, savings goal, recipe…). A photo the user just wants on their vision board goes to "vision" with kind image. Never invent photos.
- Put a description, link, price, budget, country etc. into the matching field; extra details go in notes/description if that field exists.
- A trip/voyage goes to "trips" (with its photo, dates, budget). If they also mention money saved for it or a savings target, ALSO add a "savings_goals" item for it (target = the budget) with a "deposits" child for the money already saved.
- Money already saved for something ("I already have 2000") → a "deposits" item whose parent is the savings goal (give the goal a ref).
- Sub-items (project tasks, goal steps, deposits, checklist entries) need "parent" = the ref of a parent item in this same answer.
- Questions, chit-chat, feelings and advice requests are not items. If nothing should be added, return {"items":[]}.
- Keep titles short, in the user's language. Never add things they did not ask for.`;

export async function organize(today: string, weekday: string, text: string, catalog: string, images: InlineImage[]) {
  const system = `${ORGANIZE_INSTRUCTIONS}\nToday is ${weekday} ${today}.\n${dateTable(today)}\nCatalog (collection — where (what): fields):\n${catalog}`;
  const prompt = `${text || "(no text)"}${images.length ? `\n\n${images.length} photo(s) attached, numbered 0 to ${images.length - 1}.` : ""}`;
  if (aiProvider() === "gemini") return (await geminiJson(system, prompt, JSON.stringify(ORGANIZE_SCHEMA), OrganizeResult, images)).items;
  const res = await getClient().beta.messages.create({
    model: AI_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: ORGANIZE_SCHEMA } },
    system,
    messages: [{ role: "user", content: [
      ...images.flatMap((im, i) => [{ type: "text", text: `Photo ${i}:` }, { type: "image", source: { type: "base64", media_type: im.mime, data: im.data } }]),
      { type: "text", text: prompt },
    ] }],
  } as never) as unknown as { stop_reason: string; content: { type: string; text?: string }[] };
  if (res.stop_reason === "refusal") throw new Error("The assistant declined this request.");
  const txt = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let json: unknown;
  try { json = JSON.parse(txt); } catch { throw new Error("AI returned an unreadable answer, please try again."); }
  return OrganizeResult.parse(json).items;
}
