import { useState } from "react";
import { ArrowLeft, CalendarClock, FolderKanban, Plus } from "lucide-react";
import { PageHeader, Empty, Bar, Tabs, cx, AddInline, Check } from "../components/ui";
import { useCollection, useStore, createItem, updateItem, type Item } from "../lib/store";
import { ItemMenu } from "../components/ItemMenu";
import { ItemForm } from "../components/ItemForm";
import type { Field } from "../modules/defs";
import { pct } from "../lib/stats";
import { countdown, todayKey } from "../lib/dates";

const STATUS = [{ value: "planning", label: "Planning" }, { value: "active", label: "Active" }, { value: "paused", label: "Paused" }, { value: "done", label: "Done" }];
const COLORS = [{ value: "#ff4fc8", label: "Pink" }, { value: "#a78bfa", label: "Lavender" }, { value: "#7dd3fc", label: "Sky" }, { value: "#fde68a", label: "Gold" }, { value: "#86efac", label: "Mint" }, { value: "#fb923c", label: "Peach" }];
export const PROJECT_FIELDS: Field[] = [
  { key: "status", label: "Status", type: "select", options: STATUS, default: "active" },
  { key: "priority", label: "Priority", type: "select", options: [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }] },
  { key: "deadline", label: "Deadline", type: "date" },
  { key: "color", label: "Colour", type: "select", options: COLORS, default: "#ff4fc8" },
  { key: "description", label: "Description", type: "textarea" },
];
export const PROJECT_TASK_FIELDS: Field[] = [
  { key: "status", label: "Column", type: "select", options: [{ value: "todo", label: "To do" }, { value: "doing", label: "In progress" }, { value: "done", label: "Done" }], default: "todo" },
  { key: "due", label: "Due", type: "date" },
  { key: "notes", label: "Notes", type: "textarea" },
];
const COLS = [{ value: "todo", label: "To do" }, { value: "doing", label: "In progress" }, { value: "done", label: "Done" }];

function Board({ p, back }: { p: Item; back: () => void }) {
  const tasks = useStore((s) => s.items).filter((i) => i.parent_id === p.id && i.collection === "project_tasks").sort((a, b) => a.position - b.position);
  const [editing, setEditing] = useState<Item | null>(null);
  const [editP, setEditP] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const move = (id: string, status: string) => updateItem(id, { data: { status }, done: status === "done" });
  const done = tasks.filter((t) => t.data.status === "done").length;
  return (
    <div>
      <button className="btn-ghost mb-3" onClick={back}><ArrowLeft size={15} />All projects</button>
      <div className="glass mb-5 p-5" style={{ boxShadow: `inset 4px 0 0 ${p.data.color ?? "#ff4fc8"}` }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="h-display text-3xl">{p.title}</h1>{p.data.description && <p className="mt-1 max-w-2xl text-sm text-white/60">{p.data.description}</p>}</div>
          <div className="flex items-center gap-2">
            <select className="input w-auto" value={p.data.status ?? "active"} onChange={(e) => updateItem(p.id, { data: { status: e.target.value }, done: e.target.value === "done" })} aria-label="Project status">{STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
            <ItemMenu id={p.id} onEdit={() => setEditP(true)} />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3 text-sm text-white/60"><Bar value={pct(done, tasks.length)} className="flex-1" /><span>{done}/{tasks.length} tasks</span>{p.data.deadline && <span className="chip py-0.5 text-xs"><CalendarClock size={12} />{countdown(p.data.deadline)}</span>}</div>
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:grid md:grid-cols-3 md:px-0">
        {COLS.map((c) => {
          const col = tasks.filter((t) => (t.data.status ?? "todo") === c.value);
          return (
            <div key={c.value} onDragOver={(e) => { e.preventDefault(); setOver(c.value); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/item"); if (id) move(id, c.value); }}
              className={cx("glass-inset w-[80vw] shrink-0 snap-start p-3 md:w-auto", over === c.value && "ring-2 ring-accent")}>
              <div className="label mb-3 flex justify-between px-1">{c.label}<span className="text-white/30">{col.length}</span></div>
              <div className="space-y-2">
                {col.map((t) => (
                  <div key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/item", t.id)} className="group cursor-grab rounded-2xl border border-white/10 bg-white/[.06] p-3 active:cursor-grabbing">
                    <div className="flex items-start gap-2">
                      <Check size={18} checked={t.data.status === "done"} onChange={(v) => move(t.id, v ? "done" : "todo")} label={t.title} />
                      <div className={cx("flex-1 text-sm font-medium", t.data.status === "done" && "text-white/40 line-through")}>{t.title}</div>
                      <ItemMenu id={t.id} onEdit={() => setEditing(t)} />
                    </div>
                    {(t.data.due || t.data.notes) && <div className="mt-1 pl-7 text-xs text-white/45">{t.data.due && <span className={cx(t.data.due < todayKey() && t.data.status !== "done" && "text-rose-300")}>{countdown(t.data.due)}</span>}{t.data.notes && <p className="line-clamp-2">{t.data.notes}</p>}</div>}
                    <select className="input mt-2 py-1 text-xs md:hidden" value={t.data.status ?? "todo"} onChange={(e) => move(t.id, e.target.value)} aria-label="Move to column">{COLS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
                  </div>
                ))}
                <AddInline placeholder="Add task" onAdd={(title) => createItem({ collection: "project_tasks", parent_id: p.id, title, data: { status: c.value }, done: c.value === "done" })} />
              </div>
            </div>
          );
        })}
      </div>
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="project_tasks" fields={PROJECT_TASK_FIELDS} item={editing} title="Edit task" parentId={p.id} />
      <ItemForm open={editP} onClose={() => setEditP(false)} collection="projects" fields={PROJECT_FIELDS} item={p} title="Edit project" titleLabel="Project name" />
    </div>
  );
}

export default function Projects() {
  const projects = useCollection("projects", null);
  const items = useStore((s) => s.items);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<"current" | "done" | "all">("current");
  const current = open ? projects.find((p) => p.id === open) : undefined;
  if (current) return <Board p={current} back={() => setOpen(null)} />;
  const shown = projects.filter((p) => filter === "all" || (filter === "done" ? p.data.status === "done" : p.data.status !== "done"));
  return (
    <div>
      <PageHeader eyebrow="Projects" title="Everything you're building" tagline="Open a project for its kanban board."
        actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={15} />New project</button>} />
      <Tabs className="mb-4" value={filter} onChange={setFilter} tabs={[{ value: "current", label: "Current" }, { value: "done", label: "Completed" }, { value: "all", label: "All" }]} />
      {shown.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => {
            const t = items.filter((i) => i.parent_id === p.id && i.collection === "project_tasks");
            const d = t.filter((x) => x.data.status === "done").length; const doing = t.filter((x) => x.data.status === "doing").length;
            return (
              <div key={p.id} className="glass group relative cursor-pointer p-5 transition hover:-translate-y-0.5 hover:shadow-glow" onClick={() => setOpen(p.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(p.id)}>
                <div className="absolute inset-y-4 left-0 w-1 rounded-r-full" style={{ background: p.data.color ?? "#ff4fc8" }} />
                <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-semibold">{p.title}</h3><span className="chip py-0.5 text-[11px]">{STATUS.find((s) => s.value === (p.data.status ?? "active"))?.label}</span></div>
                {p.data.description && <p className="mt-1 line-clamp-2 text-sm text-white/55">{p.data.description}</p>}
                <div className="mt-4 flex items-center gap-3 text-xs text-white/55"><Bar thin value={pct(d, t.length)} className="flex-1" />{pct(d, t.length)}%</div>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-white/50"><span>{t.length} tasks</span><span>{doing} in progress</span>{p.data.deadline && <span>{countdown(p.data.deadline)}</span>}{p.data.priority && <span className="capitalize">{p.data.priority} priority</span>}</div>
              </div>
            );
          })}
        </div>
      ) : <Empty icon={<FolderKanban />} title={filter === "done" ? "No completed projects yet" : "No projects yet"} hint="A thesis, a launch, a home makeover — break it into tasks on a board." action={<button className="btn-primary" onClick={() => setAdding(true)}>Create a project</button>} />}
      <ItemForm open={adding} onClose={() => setAdding(false)} collection="projects" fields={PROJECT_FIELDS} title="New project" titleLabel="Project name" onSaved={(i) => i && setOpen(i.id)} />
    </div>
  );
}
