import { useState } from "react";
import { Plus, Flame, Trophy, RotateCcw, BookOpen } from "lucide-react";
import { PageHeader, Card, Check, Tabs, cx, Empty, Modal, askConfirm } from "../components/ui";
import { useCollection, useLogs, toggleLog, setLog, createItem, updateItem, type Item } from "../lib/store";
import { addDays, diffDays, fmt, todayKey, startOfWeek } from "../lib/dates";
import { streak, bestStreak, rate, has, scheduledOn } from "../lib/stats";
import { HABIT_LIBRARY } from "../lib/presets";
import { ItemForm } from "../components/ItemForm";
import { ItemMenu } from "../components/ItemMenu";
import type { Field } from "../modules/defs";
import { CATEGORIES } from "../lib/recur";

export const HABIT_FIELDS: Field[] = [
  { key: "icon", label: "Emoji", type: "text", placeholder: "💧" },
  { key: "type", label: "Type", type: "select", options: [{ value: "build", label: "Build a habit" }, { value: "quit", label: "Quit (days without)" }], default: "build" },
  { key: "category", label: "Area", type: "select", options: Object.entries(CATEGORIES).map(([value, v]) => ({ value, label: v.label })) },
  { key: "reminder", label: "Reminder time", type: "time" },
  { key: "days", label: "Days (empty = every day)", type: "days" },
  { key: "since", label: "Quit since (for quit habits)", type: "date" },
  { key: "notes", label: "Why it matters", type: "textarea" },
];
const MEDALS = [1, 3, 7, 14, 30, 60, 90, 180, 365];

function Heatmap({ h, weeks = 12 }: { h: Item; weeks?: number }) {
  const logs = useLogs();
  const start = startOfWeek(addDays(todayKey(), -(weeks - 1) * 7), 1);
  return (
    <div className="grid grid-flow-col grid-rows-7 gap-[3px]" aria-label={`${weeks}-week history`}>
      {Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)).map((d) => {
        const on = has(logs, h.id, d); const future = d > todayKey();
        return <button key={d} disabled={future} title={fmt(d, { weekday: "short", day: "numeric", month: "short" })} aria-label={`${fmt(d, { day: "numeric", month: "short" })} ${on ? "done" : "not done"}`}
          onClick={() => setLog(h.id, d, on ? null : 1)} className={cx("aspect-square w-full min-w-[9px] rounded-[3px] transition hover:scale-125", future ? "bg-transparent" : on ? "bg-accent shadow-[0_0_6px_rgb(var(--accent)/.7)]" : scheduledOn(h, d) ? "bg-white/[.12]" : "bg-white/[.04]")} />;
      })}
    </div>
  );
}

function HabitCard({ h, onEdit }: { h: Item; onEdit: () => void }) {
  const logs = useLogs();
  const today = todayKey();
  const on = has(logs, h.id, today);
  if (h.data.type === "quit") {
    const since = h.data.since ?? h.created_at.slice(0, 10);
    const n = Math.max(0, diffDays(today, since));
    const next = MEDALS.find((m) => m > n) ?? n + 1;
    return (
      <Card className="flex flex-col">
        <div className="flex items-start justify-between"><div className="flex items-center gap-2"><span className="text-2xl">{h.data.icon ?? "🚫"}</span><div><div className="font-semibold">{h.title}</div><div className="text-xs text-white/50">days without</div></div></div><ItemMenu id={h.id} onEdit={onEdit} /></div>
        <div className="h-display my-3 text-6xl">{n}<span className="ml-2 text-lg text-white/50">day{n === 1 ? "" : "s"}</span></div>
        <div className="flex flex-wrap gap-1.5">{MEDALS.slice(0, 7).map((m) => <span key={m} className={cx("chip", n >= m ? "border-amber-300/50 bg-amber-300/15 text-amber-100" : "opacity-50")}>{n >= m ? "🏅" : ""}{m}d</span>)}</div>
        <div className="mt-3 text-xs text-white/50">Next medal at {next} days</div>
        <button className="btn-ghost mt-3 self-start" onClick={async () => { if (await askConfirm("Reset the counter to today? Your previous run is kept in history.")) { setLog(`relapse:${h.id}`, today, 1); updateItem(h.id, { data: { since: today, best: Math.max(n, h.data.best ?? 0) } }); } }}><RotateCcw size={14} />Reset</button>
        {h.data.best ? <div className="mt-1 text-xs text-white/40">Best run: {Math.max(h.data.best, n)} days</div> : null}
      </Card>
    );
  }
  const s = streak(logs, h.id, h);
  return (
    <Card className={cx("flex flex-col transition", on && "shadow-glow")}>
      <div className="flex items-start gap-3">
        <Check size={28} checked={on} onChange={() => toggleLog(h.id)} label={h.title} />
        <div className="min-w-0 flex-1"><div className={cx("font-semibold", on && "text-white/60 line-through decoration-accent")}>{h.data.icon} {h.title}</div><div className="text-xs text-white/50">{scheduledOn(h, today) ? "Today" : "Rest day today"} · {rate(logs, [h], 30)}% last 30 days</div></div>
        <ItemMenu id={h.id} onEdit={onEdit} />
      </div>
      <div className="my-4"><Heatmap h={h} /></div>
      <div className="mt-auto flex items-center gap-4 text-sm"><span className="flex items-center gap-1 text-orange-200"><Flame size={15} />{s} day streak</span><span className="flex items-center gap-1 text-white/50"><Trophy size={14} />best {bestStreak(logs, h.id, 365, h)}</span></div>
    </Card>
  );
}

export default function Habits() {
  const habits = useCollection("habits", null);
  const logs = useLogs();
  const [tab, setTab] = useState<"all" | "build" | "quit">("all");
  const [adding, setAdding] = useState(false);
  const [lib, setLib] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const today = todayKey();
  const shown = habits.filter((h) => tab === "all" || (h.data.type ?? "build") === tab);
  const build = habits.filter((h) => h.data.type !== "quit");
  const due = build.filter((h) => scheduledOn(h, today));
  const doneToday = due.filter((h) => has(logs, h.id, today)).length;
  return (
    <div>
      <PageHeader title="My habits" tagline={`${doneToday}/${due.length} today · ${rate(logs, build, 7)}% this week · ${rate(logs, build, 30)}% this month`}
        actions={<><button className="btn-ghost" onClick={() => setLib(true)}><BookOpen size={15} />Habit library</button><button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} />New habit</button></>} />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: "all", label: "All" }, { value: "build", label: "Build" }, { value: "quit", label: "Days without" }]} />
      {shown.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown.map((h) => <HabitCard key={h.id} h={h} onEdit={() => setEditing(h)} />)}</div> :
        <Empty icon={<Flame />} title="No habits yet" hint="Pick 1 to 3 to start, not 10." action={<button className="btn-primary" onClick={() => setLib(true)}>Open the habit library</button>} />}
      <Modal open={lib} onClose={() => setLib(false)} title="Habit library">
        <p className="mb-3 text-sm text-white/55">Tap + to add a habit to your Today. Take 1 to 3, not 10.</p>
        <div className="space-y-1.5">{HABIT_LIBRARY.map((h) => {
          const added = habits.some((x) => x.title === h.title);
          return <div key={h.title} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/5"><span className="text-xl">{h.icon}</span><span className="flex-1 text-sm font-semibold">{h.title}<span className="ml-2 text-xs font-normal text-white/40">{h.type === "quit" ? "days without" : CATEGORIES[h.category]?.label}</span></span>
            <button className={cx("btn h-8 px-3", added ? "btn-ghost" : "btn-primary")} disabled={added} onClick={() => createItem({ collection: "habits", title: h.title, data: { icon: h.icon, category: h.category, type: h.type ?? "build", ...(h.type === "quit" ? { since: today } : {}) } })}>{added ? "Added" : <Plus size={14} />}</button></div>;
        })}</div>
      </Modal>
      <ItemForm open={adding} onClose={() => setAdding(false)} collection="habits" fields={HABIT_FIELDS} title="New habit" />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="habits" fields={HABIT_FIELDS} item={editing} title="Edit habit" />
    </div>
  );
}
