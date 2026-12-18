import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "./db.js";

/**
 * Real AI integration (Claude). The key never leaves the server.
 * Credentials: ANTHROPIC_API_KEY (or any credential the SDK resolves from the environment).
 */
export const AI_MODEL = process.env.AI_MODEL ?? "claude-opus-5-5";
let client: Anthropic | null = null;
export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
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
Never prescribe supplements or medication or invent dosages; for health questions, suggest talking to a professional.`;

export type ChatMessage = { role: "user" | "assistant"; content: string };

export async function streamChat(userId: string, today: string, messages: ChatMessage[], onText: (t: string) => void) {
  const context = await buildContext(userId, today);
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
  kind: z.enum(["task", "event", "habit", "note"]),
  title: z.string().min(1),
  date: z.string().nullable(),
  time: z.string().nullable(),
  end: z.string().nullable(),
  repeat: z.enum(["none", "daily", "weekly", "weekdays"]),
  category: z.enum(["work", "study", "sport", "family", "social", "self", "health", "other"]),
  priority: z.enum(["high", "medium", "low"]).nullable(),
});
const SortResult = z.object({ items: z.array(SortedItem) });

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
        required: ["kind", "title", "date", "time", "end", "repeat", "category", "priority"],
        properties: {
          kind: { type: "string", enum: ["task", "event", "habit", "note"] },
          title: { type: "string" },
          date: { type: ["string", "null"], description: "YYYY-MM-DD" },
          time: { type: ["string", "null"], description: "HH:MM 24h start" },
          end: { type: ["string", "null"], description: "HH:MM 24h end" },
          repeat: { type: "string", enum: ["none", "daily", "weekly", "weekdays"] },
          category: { type: "string", enum: ["work", "study", "sport", "family", "social", "self", "health", "other"] },
          priority: { type: ["string", "null"], enum: ["high", "medium", "low", null] },
        },
      },
    },
  },
};

/** Turn a free-form brain dump (or a planning request) into structured planner items. */
export async function sortBrainDump(userId: string, today: string, weekday: string, text: string, mode: "sort" | "plan") {
  const instructions = mode === "sort"
    ? `Sort each thought from this brain dump into planner items. Anything with a specific day/time is an "event"; to-dos without a time are "task" (put a due date in "date" if one is mentioned); things that repeat ("every day", "3x a week") are "habit" or a repeating event when they have a time; the rest are "note". Resolve relative dates against today. Keep titles short and in the user's language.`
    : `Using the planner snapshot, propose time blocks for the request below. Return "event" items with date, time and end for each block, plus "task" items for anything that should simply be done. Avoid clashing with existing events. Keep it realistic, with breaks.`;
  const snapshot = mode === "plan" ? await buildContext(userId, today) : "";
  const res = await getClient().beta.messages.create({
    model: AI_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: SORT_SCHEMA } },
    system: `${instructions}\nToday is ${weekday} ${today}.${snapshot ? `\nPlanner snapshot:\n${snapshot}` : ""}`,
    messages: [{ role: "user", content: text }],
  } as never) as unknown as { stop_reason: string; content: { type: string; text?: string }[] };
  if (res.stop_reason === "refusal") throw new Error("The assistant declined this request.");
  const txt = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let json: unknown;
  try { json = JSON.parse(txt); } catch { throw new Error("AI returned an unreadable answer, please try again."); }
  return SortResult.parse(json).items;
}
