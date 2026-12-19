import { MODULES, type Field } from "../modules/defs";
import { CATEGORIES } from "./recur";
import { GOAL_FIELDS } from "../pages/Goals";
import { BOOK_FIELDS } from "../pages/Books";
import { PROJECT_FIELDS, PROJECT_TASK_FIELDS } from "../pages/Projects";
import { EXPENSE_CATS, INCOME_CATS } from "../pages/Finance";
import { VISION_CATS } from "../pages/Vision";
import { todayKey } from "./dates";

/**
 * Every place in the app the assistant may add to, with the fields each one keeps. The assistant reads this list
 * (as text) to decide where each thing in a message belongs; its answer is then checked against it here.
 */
export interface Target {
  collection: string; label: string; item: string; fields: Field[];
  /** fixed data every new item gets */
  base?: Record<string, unknown>;
  /** this collection holds sub-items of another one (needs a parent) */
  parentOf?: string;
}

const sel = (key: string, label: string, values: string[]): Field => ({ key, label, type: "select", options: values.map((v) => ({ value: v, label: v })) });
const optsOf = (xs: string[]) => xs.map((x) => ({ value: x, label: x }));
const CATS: Field = { key: "category", label: "Category", type: "select", options: Object.entries(CATEGORIES).map(([value, c]) => ({ value, label: c.label })) };
const D = (key = "date", label = "Date"): Field => ({ key, label, type: "date" });
const T: Field = { key: "time", label: "Start time", type: "time" };
const NOTES: Field = { key: "notes", label: "Notes", type: "textarea" };

const CUSTOM: Target[] = [
  { collection: "tasks", label: "Tasks", item: "to-do", fields: [D("due", "Due date"), sel("priority", "Priority", ["high", "medium", "low"]), CATS, NOTES] },
  { collection: "events", label: "Calendar events", item: "appointment / event with a day", fields: [D(), T, { key: "end", label: "End time", type: "time" }, sel("repeat", "Repeat", ["none", "daily", "weekly", "weekdays"]), CATS], base: { repeat: "none", reminder: 10 } },
  { collection: "workouts", label: "Fitness › Workouts", item: "gym session / sport / training", fields: [D(), T, sel("type", "Type", ["strength", "cardio", "pilates", "yoga", "hiit", "mobility", "sport", "walk"]), { key: "duration", label: "Duration (min)", type: "number" }, NOTES], base: { category: "sport" } },
  { collection: "habits", label: "Habits", item: "habit repeated every day", fields: [CATS, { key: "reminder", label: "Reminder time", type: "time" }], base: { type: "build" } },
  { collection: "vision", label: "Vision board", item: "dream picture, quote or intention", fields: [sel("kind", "Kind (image needs a photo)", ["image", "quote", "goal"]), { key: "image", label: "Photo", type: "image" }, { key: "category", label: "Category", type: "select", options: optsOf(VISION_CATS) }, { key: "author", label: "Quote author", type: "text" }] },
  { collection: "goals", label: "Goals", item: "goal", fields: GOAL_FIELDS },
  { collection: "milestones", label: "Goals › Steps of a goal", item: "step", parentOf: "goals", fields: [D("due", "Due")] },
  { collection: "savings_goals", label: "Savings › Savings goals", item: "thing to save money for", fields: [{ key: "target", label: "Target amount", type: "money" }, D("deadline", "Deadline"), { key: "image", label: "Photo", type: "image" }, NOTES] },
  { collection: "deposits", label: "Savings › Money already saved for a savings goal", item: "deposit (amount; negative = withdrawal)", parentOf: "savings_goals", fields: [{ key: "amount", label: "Amount", type: "money" }, D()] },
  { collection: "transactions", label: "Finance › Income & expenses", item: "money in or out", fields: [sel("type", "Type", ["expense", "income"]), { key: "amount", label: "Amount", type: "money" }, D(), { key: "category", label: "Category", type: "select", options: optsOf([...new Set([...EXPENSE_CATS, ...INCOME_CATS])]) }, { key: "method", label: "Payment method", type: "text" }, NOTES] },
  { collection: "budgets", label: "Finance › Monthly budget per category", item: "spending limit", fields: [{ key: "category", label: "Category", type: "select", options: optsOf(EXPENSE_CATS) }, { key: "limit", label: "Monthly limit", type: "money" }] },
  { collection: "projects", label: "Projects", item: "project", fields: PROJECT_FIELDS },
  { collection: "project_tasks", label: "Projects › Tasks of a project", item: "project task", parentOf: "projects", fields: PROJECT_TASK_FIELDS },
  { collection: "books", label: "Books", item: "book", fields: BOOK_FIELDS },
];

const GENERIC: Target[] = MODULES.flatMap((m) => (m.collections ?? []).filter((c) => !c.source).flatMap((c) => {
  const own: Target = { collection: c.id, label: m.label === c.label ? c.label : `${m.label} › ${c.label}`, item: c.item, fields: c.fields };
  if (!c.children) return [own];
  return [own, { collection: c.children.collection, label: `${own.label} › ${c.children.label}`, item: c.children.label.toLowerCase(), parentOf: c.id, fields: c.children.fields ?? [] }];
}));

export const TARGETS: Target[] = [...CUSTOM, ...GENERIC.filter((g) => !CUSTOM.some((c) => c.collection === g.collection))];
const byId = new Map(TARGETS.map((t) => [t.collection, t]));

/** The list, as compact text for the AI. */
export function catalogText() {
  const f = (x: Field) => `${x.key}${x.type === "select" ? `[${x.options!.map((o) => o.value).join("|")}]` : `(${x.type})`}`;
  return TARGETS.map((t) => `${t.collection} — ${t.label} (${t.item})${t.parentOf ? ` [needs parent in ${t.parentOf}]` : ""}: ${t.fields.filter((x) => x.type !== "days").map(f).join(", ") || "title only"}`).join("\n");
}

/** What the AI proposes, before checking. */
export interface Proposal { ref?: string | null; collection: string; title: string; fields?: { key: string; value: string }[]; image?: number | null; parent?: string | null; done?: boolean | null }

/**
 * Turn proposals into items the store can save: unknown places are dropped, only known fields are kept and each is
 * converted to its type, photos are attached by number, and sub-items are linked to the parent created with them.
 */
export function toItems(props: Proposal[], images: string[]) {
  const ids = new Map<string, string>();
  const out: { id: string; collection: string; title: string; data: Record<string, unknown>; parent_id: string | null; done: boolean }[] = [];
  const skipped: string[] = [];
  for (const raw of props) {
    // A shared view (e.g. Self-care › Beauty wishlist) stores its items in the main collection.
    const view = MODULES.flatMap((m) => m.collections ?? []).find((c) => c.id === raw.collection && c.source);
    const p = view ? { ...raw, collection: view.source!.collection, fields: [...(raw.fields ?? []).filter((f) => !(f.key in view.source!.data)), ...Object.entries(view.source!.data).map(([key, value]) => ({ key, value: value as string }))] } : raw;
    const t = byId.get(p.collection);
    const title = (p.title ?? "").trim().slice(0, 200);
    if (!t || !title) { skipped.push(title || p.collection); continue; }
    const data: Record<string, unknown> = { ...t.base };
    for (const { key, value } of p.fields ?? []) {
      const field = t.fields.find((x) => x.key === key);
      if (!field || value === null || value === undefined || String(value).trim() === "") continue;
      const v = String(value).trim();
      if (field.type === "number" || field.type === "money" || field.type === "rating") { const n = Number(v.replace(/[^\d.,-]/g, "").replace(",", ".")); if (Number.isFinite(n)) data[key] = n; }
      else if (field.type === "date") { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) data[key] = v; }
      else if (field.type === "time") { if (/^\d{1,2}:\d{2}$/.test(v)) data[key] = v.padStart(5, "0"); }
      else if (field.type === "select") { const o = field.options?.find((o) => o.value.toLowerCase() === v.toLowerCase() || o.label.toLowerCase() === v.toLowerCase()); if (o) data[key] = o.value; }
      else if (field.type === "tags") data[key] = v.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
      else if (field.type === "checkbox") data[key] = /^(true|yes|1)$/i.test(v);
      else if (field.type !== "image") data[key] = v.slice(0, 4000);
    }
    const img = typeof p.image === "number" ? images[p.image] : undefined;
    const imgField = t.fields.find((x) => x.type === "image");
    if (img && imgField) data[imgField.key] = img;
    if (t.collection === "vision") { data.kind = img ? (data.kind === "quote" ? "quote" : "image") : data.kind === "image" ? "goal" : data.kind ?? "goal"; }
    if (t.collection === "events" && !data.date) data.date = todayKey();
    if (t.collection === "workouts" && !data.date) data.date = todayKey();
    if (t.collection === "transactions") { data.type ??= "expense"; data.date ??= todayKey(); if (typeof data.amount !== "number") { skipped.push(title); continue; } }
    if (t.collection === "deposits") { data.date ??= todayKey(); if (typeof data.amount !== "number") { skipped.push(title); continue; } }
    for (const f of t.fields) if (f.default !== undefined && data[f.key] === undefined) data[f.key] = f.default;
    let parent_id: string | null = null;
    if (t.parentOf) {
      parent_id = p.parent ? ids.get(p.parent) ?? null : null;
      if (!parent_id) { skipped.push(title); continue; }
    }
    const id = crypto.randomUUID();
    if (p.ref) ids.set(p.ref, id);
    out.push({ id, collection: t.collection, title, data, parent_id, done: !!p.done });
  }
  return { items: out, skipped };
}

export const labelOf = (collection: string) => byId.get(collection)?.label ?? collection;
