import { useMemo, useState } from "react";
import { Plus, Dumbbell, Scale, Ruler, Calendar as Cal, ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { PageHeader, Card, Check, Tabs, Empty, cx, Stat } from "../components/ui";
import { useCollection, useChildren, createItem, updateItem, deleteItem, useLogs, setLog, type Item } from "../lib/store";
import { addDays, fmt, todayKey, relDay, range, startOfWeek, monthKey, fromKey } from "../lib/dates";
import { pct } from "../lib/stats";
import { ItemForm } from "../components/ItemForm";
import { ItemMenu } from "../components/ItemMenu";
import { CollectionView } from "../components/CollectionView";
import { AreaTrend, Bars, Lines } from "../components/charts";
import type { CollectionDef, Field } from "../modules/defs";

const WORKOUT_FIELDS: Field[] = [
  { key: "date", label: "Date", type: "date" }, { key: "time", label: "Time", type: "time" },
  { key: "type", label: "Type", type: "select", options: ["Strength", "Cardio", "Pilates", "Yoga", "HIIT", "Mobility", "Sport", "Walk"].map((x) => ({ value: x.toLowerCase(), label: x })) },
  { key: "duration", label: "Duration (min)", type: "number" }, { key: "notes", label: "Notes", type: "textarea" },
];
const EXERCISES: CollectionDef = { id: "exercises", label: "Exercise library", item: "exercise", mode: "cards", groupBy: "muscle",
  fields: [{ key: "muscle", label: "Muscle group", type: "select", options: ["Legs", "Glutes", "Back", "Chest", "Shoulders", "Arms", "Core", "Full body", "Cardio"].map((x) => ({ value: x.toLowerCase().replace(" ", "_"), label: x })) }, { key: "equipment", label: "Equipment", type: "text" }, { key: "link", label: "Video / how-to", type: "url" }, { key: "notes", label: "Cues", type: "textarea" }],
  presets: [{ title: "Hip thrust", data: { muscle: "glutes" } }, { title: "Squat", data: { muscle: "legs" } }, { title: "Romanian deadlift", data: { muscle: "legs" } }, { title: "Lat pulldown", data: { muscle: "back" } }, { title: "Shoulder press", data: { muscle: "shoulders" } }, { title: "Plank", data: { muscle: "core" } }] };
const MEASURE: CollectionDef = { id: "measurements", label: "Body measurements", item: "measurement", mode: "list", sortBy: "date", titleLabel: "Label (e.g. Monthly check-in)",
  fields: [{ key: "date", label: "Date", type: "date" }, ...["waist", "hips", "chest", "arm", "thigh"].map((k) => ({ key: k, label: `${k[0].toUpperCase()}${k.slice(1)} (cm)`, type: "number" as const, step: 0.1 }))] };

function SetRow({ e }: { e: Item }) {
  const u = (k: string, v: string) => updateItem(e.id, { data: { [k]: v === "" ? null : Number(v) } });
  return (
    <div className="group grid grid-cols-[auto_1fr_repeat(3,56px)_auto] items-center gap-2 rounded-xl px-1 py-1 hover:bg-white/[.04]">
      <Check size={18} checked={e.done} onChange={(v) => updateItem(e.id, { done: v })} label={e.title} />
      <span className={cx("truncate text-sm", e.done && "text-white/45 line-through")}>{e.title}</span>
      {(["sets", "reps", "weight"] as const).map((k) => <input key={k} type="number" inputMode="decimal" className="w-full rounded-lg bg-black/25 px-1.5 py-1 text-center text-sm outline-none focus:ring-1 focus:ring-accent" defaultValue={e.data[k] ?? ""} placeholder={k === "weight" ? "kg" : k} aria-label={`${e.title} ${k}`} onBlur={(ev) => ev.target.value !== String(e.data[k] ?? "") && u(k, ev.target.value)} />)}
      <button className="text-xs text-white/30 opacity-0 group-hover:opacity-100 hover:text-rose-300" onClick={() => deleteItem(e.id)} aria-label={`Remove ${e.title}`}>✕</button>
    </div>
  );
}

function WorkoutCard({ w, onEdit, library }: { w: Item; onEdit: () => void; library: Item[] }) {
  const ex = useChildren(w.id);
  const [open, setOpen] = useState(w.data.date === todayKey());
  const [pick, setPick] = useState("");
  const volume = ex.reduce((a, e) => a + (e.data.sets ?? 0) * (e.data.reps ?? 0) * (e.data.weight ?? 0), 0);
  return (
    <Card className={cx(w.done && "border-accent/40")}>
      <div className="flex items-start gap-3">
        <Check size={26} checked={w.done} onChange={(v) => updateItem(w.id, { done: v })} label={`${w.title} completed`} />
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <div className={cx("font-semibold", w.done && "line-through decoration-accent")}>{w.title}</div>
          <div className="mt-1 flex flex-wrap gap-1.5"><span className="chip">{relDay(w.data.date)}</span>{w.data.type && <span className="chip">{w.data.type}</span>}{w.data.duration && <span className="chip">{w.data.duration} min</span>}{ex.length > 0 && <span className="chip">{ex.filter((e) => e.done).length}/{ex.length} exercises</span>}{volume > 0 && <span className="chip">{Math.round(volume)} kg volume</span>}</div>
        </button>
        <button className="btn-icon h-8 w-8" onClick={() => setOpen(!open)} aria-label="Toggle exercises"><ChevronDown size={15} className={cx("transition", open && "rotate-180")} /></button>
        <ItemMenu id={w.id} onEdit={onEdit} />
      </div>
      <AnimatePresence>{open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
          {ex.length > 0 && <div className="mb-1 mt-3 grid grid-cols-[auto_1fr_repeat(3,56px)_auto] gap-2 px-1 text-[10px] uppercase tracking-wider text-white/40"><span className="w-[18px]" /><span>Exercise</span><span className="text-center">Sets</span><span className="text-center">Reps</span><span className="text-center">Kg</span><span className="w-3" /></div>}
          {ex.map((e) => <SetRow key={e.id} e={e} />)}
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (pick.trim()) { const lib = library.find((l) => l.title === pick); createItem({ collection: "workout_exercises", title: pick.trim(), parent_id: w.id, data: { exercise_id: lib?.id ?? null } }); setPick(""); } }}>
            <input list={`lib-${w.id}`} className="input py-2 text-sm" placeholder="Add exercise" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Add exercise" />
            <datalist id={`lib-${w.id}`}>{library.map((l) => <option key={l.id} value={l.title} />)}</datalist>
            <button className="btn-primary" disabled={!pick.trim()}><Plus size={15} /></button>
          </form>
        </motion.div>
      )}</AnimatePresence>
    </Card>
  );
}

function WeightPanel() {
  const logs = useLogs();
  const [v, setV] = useState("");
  const [d, setD] = useState(todayKey());
  const data = useMemo(() => [...logs.entries()].filter(([k]) => k.startsWith("weight|")).map(([k, val]) => ({ day: k.slice(7), kg: val })).sort((a, b) => a.day.localeCompare(b.day)), [logs]);
  const first = data[0]?.kg, last = data.at(-1)?.kg;
  return (
    <Card title="Weight" icon={<Scale size={13} />}>
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v) { setLog("weight", d, Number(v)); setV(""); } }}>
        <input type="date" className="input w-auto" value={d} max={todayKey()} onChange={(e) => setD(e.target.value)} aria-label="Date" />
        <input type="number" step="0.1" inputMode="decimal" className="input" placeholder="kg" value={v} onChange={(e) => setV(e.target.value)} aria-label="Weight in kg" />
        <button className="btn-primary" disabled={!v}>Log</button>
      </form>
      {data.length > 1 ? <AreaTrend data={data.map((x) => ({ ...x, label: fmt(x.day, { day: "numeric", month: "short" }) }))} x="label" y="kg" unit=" kg" /> : <p className="text-sm text-white/50">Log your weight a few times to see the trend.</p>}
      {data.length > 1 && <div className="mt-2 text-sm text-white/60">{last} kg now · {(last! - first!).toFixed(1)} kg since {fmt(data[0].day, { day: "numeric", month: "short" })}</div>}
      {data.length > 0 && <div className="mt-3 max-h-40 space-y-1 overflow-y-auto">{[...data].reverse().map((x) => <div key={x.day} className="group flex justify-between rounded-lg px-2 py-1 text-sm hover:bg-white/5"><span className="text-white/60">{fmt(x.day, { day: "numeric", month: "short", year: "numeric" })}</span><span className="flex gap-3">{x.kg} kg<button className="opacity-0 group-hover:opacity-100 hover:text-rose-300" onClick={() => setLog("weight", x.day, null)} aria-label="Delete entry">✕</button></span></div>)}</div>}
    </Card>
  );
}

export default function Fitness() {
  const workouts = useCollection("workouts", null);
  const library = useCollection("exercises", null);
  const measures = useCollection("measurements", null);
  const [tab, setTab] = useState<"plan" | "progress" | "library" | "body">("plan");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const today = todayKey();
  const upcoming = workouts.filter((w) => w.data.date >= today || !w.done).sort((a, b) => String(a.data.date).localeCompare(String(b.data.date)));
  const history = workouts.filter((w) => w.done).sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
  const weekStart = startOfWeek(today, 1);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(weekStart, -7 * (7 - i)));
  const perWeek = weeks.map((w) => ({ week: fmt(w, { day: "numeric", month: "short" }), workouts: workouts.filter((x) => x.done && x.data.date >= w && x.data.date < addDays(w, 7)).length, minutes: workouts.filter((x) => x.done && x.data.date >= w && x.data.date < addDays(w, 7)).reduce((a, x) => a + (x.data.duration ?? 0), 0) }));
  const month = range(`${monthKey(today)}-01`, 31).filter((d) => d.startsWith(monthKey(today)));
  const thisWeek = workouts.filter((w) => w.done && w.data.date >= weekStart).length;
  return (
    <div>
      <PageHeader title="Fitness" tagline={`${thisWeek} workout${thisWeek === 1 ? "" : "s"} this week · ${history.length} total`} actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} />Plan workout</button>} />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: "plan", label: "Planner" }, { value: "progress", label: "Progress" }, { value: "library", label: "Exercise library" }, { value: "body", label: "Weight & body" }]} />
      {tab === "plan" && (
        <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            {upcoming.length ? upcoming.map((w) => <WorkoutCard key={w.id} w={w} onEdit={() => setEditing(w)} library={library} />) : <Empty icon={<Dumbbell />} title="No workout planned" hint="Plan your next session and add exercises with sets, reps and weight." action={<button className="btn-primary" onClick={() => setAdding(true)}>Plan workout</button>} />}
            {history.length > 0 && <><div className="label mt-6">History</div>{history.slice(0, 10).map((w) => <WorkoutCard key={w.id} w={w} onEdit={() => setEditing(w)} library={library} />)}</>}
          </div>
          <Card title="Gym calendar" icon={<Cal size={13} />}>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-white/40">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {Array.from({ length: (fromKey(month[0]).getDay() + 6) % 7 }).map((_, i) => <span key={`b${i}`} />)}
              {month.map((d) => { const ws = workouts.filter((w) => w.data.date === d); const done = ws.some((w) => w.done);
                return <button key={d} onClick={() => !ws.length && createItem({ collection: "workouts", title: "Workout", data: { date: d, type: "strength" } })} title={ws.map((w) => w.title).join(", ") || "Add workout"} className={cx("aspect-square rounded-lg text-xs font-semibold transition", done ? "bg-accent text-white shadow-glow" : ws.length ? "border border-accent/60 text-accent-soft" : "bg-white/5 text-white/50 hover:bg-white/10", d === today && "ring-1 ring-white")}>{Number(d.slice(8))}</button>; })}
            </div>
            <p className="mt-3 text-xs text-white/40">Filled = done · outlined = planned · tap an empty day to plan</p>
          </Card>
        </div>
      )}
      {tab === "progress" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Workouts per week"><Bars data={perWeek} x="week" ys={[{ key: "workouts", label: "Workouts" }]} /></Card>
          <Card title="Active minutes per week"><Bars data={perWeek} x="week" ys={[{ key: "minutes", label: "Minutes", color: "#a78bfa" }]} /></Card>
          <div className="grid grid-cols-2 gap-3 lg:col-span-2 md:grid-cols-4">
            <Stat label="Consistency" value={`${pct(perWeek.filter((w) => w.workouts > 0).length, perWeek.length)}%`} sub="weeks with a workout" />
            <Stat label="Avg / week" value={(perWeek.reduce((a, w) => a + w.workouts, 0) / perWeek.length).toFixed(1)} />
            <Stat label="Total time" value={`${Math.round(history.reduce((a, w) => a + (w.data.duration ?? 0), 0) / 60)}h`} />
            <Stat label="Exercises" value={library.length} sub="in library" />
          </div>
        </div>
      )}
      {tab === "library" && <CollectionView def={EXERCISES} />}
      {tab === "body" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <WeightPanel />
          <Card title="Measurements" icon={<Ruler size={13} />}>
            {measures.length > 1 && <Lines data={[...measures].sort((a, b) => String(a.data.date).localeCompare(String(b.data.date))).map((m) => ({ d: m.data.date ? fmt(m.data.date, { day: "numeric", month: "short" }) : m.title, waist: m.data.waist, hips: m.data.hips, chest: m.data.chest }))} x="d" ys={[{ key: "waist", label: "Waist" }, { key: "hips", label: "Hips" }, { key: "chest", label: "Chest" }]} />}
            <CollectionView def={MEASURE} />
          </Card>
        </div>
      )}
      <ItemForm open={adding} onClose={() => setAdding(false)} collection="workouts" fields={WORKOUT_FIELDS} defaults={{ date: today, type: "strength" }} title="Plan a workout" titleLabel="Workout name (e.g. Lower body)" />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="workouts" fields={WORKOUT_FIELDS} item={editing} title="Edit workout" />
    </div>
  );
}
