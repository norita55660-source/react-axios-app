import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, ChevronDown, Flag, Search, ListChecks } from "lucide-react";
import { PageHeader, Check, Tabs, cx, Empty, AddInline, Bar } from "../components/ui";
import { useCollection, updateItem, createItem, useChildren, type Item } from "../lib/store";
import { addDays, relDay, todayKey, fmtTime } from "../lib/dates";
import { parseQuick } from "../lib/parse";
import { ItemForm } from "../components/ItemForm";
import { ItemMenu } from "../components/ItemMenu";
import { ChildList } from "../components/ChildList";
import type { Field } from "../modules/defs";
import { pct } from "../lib/stats";
import { CATEGORIES } from "../lib/recur";

export const TASK_FIELDS: Field[] = [
  { key: "due", label: "Deadline / due date", type: "date" },
  { key: "time", label: "Time", type: "time" },
  { key: "priority", label: "Priority", type: "select", options: [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }] },
  { key: "category", label: "Area", type: "select", options: Object.entries(CATEGORIES).map(([value, v]) => ({ value, label: v.label })) },
  { key: "reminder", label: "Reminder time", type: "time" },
  { key: "list", label: "List", type: "text", placeholder: "Personal, Uni, Groceries…" },
  { key: "notes", label: "Notes", type: "textarea" },
];
const PRI = { high: "text-rose-300", medium: "text-amber-200", low: "text-sky-200" } as Record<string, string>;

function TaskRow({ t, onEdit }: { t: Item; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const subs = useChildren(t.id);
  const overdue = !t.done && t.data.due && t.data.due < todayKey();
  return (
    <motion.div layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -20 }} className={cx("glass-inset transition", t.done && "opacity-70")}>
      <div className="flex items-start gap-3 p-3">
        <div className="pt-0.5"><Check checked={t.done} onChange={(v) => updateItem(t.id, { done: v })} label={t.title} /></div>
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <div className={cx("font-semibold transition", t.done && "text-white/45 line-through decoration-accent")}>{t.title}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {t.data.due && <span className={cx("chip", overdue && "border-rose-400/40 text-rose-200")}>{relDay(t.data.due)}{t.data.time ? ` · ${fmtTime(t.data.time)}` : ""}</span>}
            {t.data.priority && <span className={cx("chip", PRI[t.data.priority])}><Flag size={10} />{t.data.priority}</span>}
            {t.data.list && <span className="chip">{t.data.list}</span>}
            {subs.length > 0 && <span className="chip">{subs.filter((s) => s.done).length}/{subs.length} subtasks</span>}
            {t.data.notes && <span className="chip">note</span>}
          </div>
          {subs.length > 0 && !open && <Bar thin className="mt-2 max-w-[200px]" value={pct(subs.filter((s) => s.done).length, subs.length)} />}
        </button>
        <button className="btn-icon h-8 w-8" aria-label="Show subtasks and notes" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown size={15} className={cx("transition", open && "rotate-180")} /></button>
        <ItemMenu id={t.id} onEdit={onEdit} extra={[{ label: "Do tomorrow", run: () => updateItem(t.id, { data: { due: addDays(todayKey(), 1) } }) }]} />
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden border-t border-white/[.07]">
            <div className="p-3 pl-12">
              <ChildList parentId={t.id} collection="subtasks" placeholder="Add a subtask" />
              <textarea className="input mt-3 min-h-[70px] text-sm" placeholder="Notes for this task…" defaultValue={t.data.notes ?? ""} onBlur={(e) => e.target.value !== (t.data.notes ?? "") && updateItem(t.id, { data: { notes: e.target.value } })} aria-label="Task notes" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

type View = "today" | "upcoming" | "all" | "someday" | "done";
export default function Tasks() {
  const tasks = useCollection("tasks", null);
  const [view, setView] = useState<View>("today");
  const [q, setQ] = useState("");
  const [list, setList] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const today = todayKey();
  const lists = [...new Set(tasks.map((t) => t.data.list).filter(Boolean))] as string[];
  const shown = useMemo(() => {
    let l = tasks.filter((t) => (!q || t.title.toLowerCase().includes(q.toLowerCase())) && (!list || t.data.list === list));
    if (view === "today") l = l.filter((t) => (t.data.due && t.data.due <= today && (!t.done || t.done_at?.slice(0, 10) === today)) || (t.done && t.done_at?.slice(0, 10) === today && !t.data.due));
    if (view === "upcoming") l = l.filter((t) => !t.done && t.data.due > today);
    if (view === "someday") l = l.filter((t) => !t.done && !t.data.due);
    if (view === "all") l = l.filter((t) => !t.done);
    if (view === "done") l = l.filter((t) => t.done).sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)));
    const rank = (t: Item) => ({ high: 0, medium: 1, low: 2 } as Record<string, number>)[t.data.priority] ?? 3;
    if (view !== "done") l = [...l].sort((a, b) => Number(a.done) - Number(b.done) || String(a.data.due ?? "9999").localeCompare(String(b.data.due ?? "9999")) || rank(a) - rank(b));
    return l;
  }, [tasks, view, q, list, today]);
  const counts = { today: tasks.filter((t) => !t.done && t.data.due && t.data.due <= today).length, upcoming: tasks.filter((t) => !t.done && t.data.due > today).length, someday: tasks.filter((t) => !t.done && !t.data.due).length };
  const quick = (text: string) => {
    const p = parseQuick(text)[0];
    const due = p.date ?? (view === "today" ? today : null);
    createItem({ collection: "tasks", title: p.title, data: { due, time: p.time, list: list || undefined } });
  };
  return (
    <div>
      <PageHeader title="Tasks" tagline={`${counts.today} due today · ${counts.upcoming} upcoming · ${counts.someday} someday`} actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} />New task</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={view} onChange={setView} tabs={[{ value: "today", label: `Today${counts.today ? ` · ${counts.today}` : ""}` }, { value: "upcoming", label: "Upcoming" }, { value: "someday", label: "Someday" }, { value: "all", label: "All open" }, { value: "done", label: "Done" }]} />
        {lists.length > 0 && <select className="input w-auto py-2" value={list} onChange={(e) => setList(e.target.value)} aria-label="Filter by list"><option value="">All lists</option>{lists.map((l) => <option key={l}>{l}</option>)}</select>}
        <div className="relative ml-auto min-w-[200px]"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" /><input className="input pl-9" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" /></div>
      </div>
      {view !== "done" && <AddInline className="mb-3" placeholder={'Add a task — e.g. "essay friday", "pay rent 1st"'} onAdd={quick} />}
      <div className="space-y-2">
        <AnimatePresence initial={false}>{shown.map((t) => <TaskRow key={t.id} t={t} onEdit={() => setEditing(t)} />)}</AnimatePresence>
      </div>
      {!shown.length && <Empty icon={<ListChecks />} title={view === "today" ? "Nothing due today" : "No tasks here"} hint="Type above to add one — dates like “tomorrow” or “fri 3pm” are understood." />}
      <ItemForm open={adding} onClose={() => setAdding(false)} collection="tasks" fields={TASK_FIELDS} title="New task" defaults={{ due: view === "today" ? today : undefined }} />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="tasks" fields={TASK_FIELDS} item={editing} title="Edit task" />
    </div>
  );
}
