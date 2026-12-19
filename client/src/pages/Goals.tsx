import { useMemo, useState } from "react";
import { Plus, Target, Trophy, ChevronDown, Calendar } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, Radar, PolarRadiusAxis } from "recharts";
import { PageHeader, Card, Check, Tabs, Ring, Empty, cx, Bar, PhotoFrame } from "../components/ui";
import { useCollection, useChildren, updateItem, createItem, useStore, useLogs, setLog, type Item } from "../lib/store";
import { countdown, fmt, todayKey, monthKey } from "../lib/dates";
import { pct } from "../lib/stats";
import { achievements } from "../lib/achievements";
import { ItemForm } from "../components/ItemForm";
import { ItemMenu } from "../components/ItemMenu";
import { Safe3D, BadgeWall } from "../components/three/Lazy3D";
import type { Field } from "../modules/defs";

const AREAS = ["Body", "Mind", "Love", "Family & friends", "Money", "Career", "Studies", "Spirituality", "Fun", "Home"];
export const GOAL_FIELDS: Field[] = [
  { key: "term", label: "Horizon", type: "select", options: [{ value: "short", label: "Short-term (≤ 3 months)" }, { value: "medium", label: "Medium-term (this year)" }, { value: "long", label: "Long-term (1–5 years)" }], default: "medium" },
  { key: "area", label: "Life area", type: "select", options: AREAS.map((a) => ({ value: a.toLowerCase(), label: a })) },
  { key: "deadline", label: "Deadline", type: "date" },
  { key: "progress", label: "Manual progress % (used when no steps)", type: "number" },
  { key: "image", label: "Image", type: "image" },
  { key: "why", label: "Why this matters", type: "textarea" },
];

function GoalCard({ g, onEdit }: { g: Item; onEdit: () => void }) {
  const ms = useChildren(g.id).filter((m) => m.collection === "milestones");
  const [open, setOpen] = useState(false);
  const [t, setT] = useState(""); const [due, setDue] = useState("");
  const v = ms.length ? pct(ms.filter((m) => m.done).length, ms.length) : g.data.progress ?? 0;
  return (
    <motion.div layout className={cx("glass overflow-hidden", g.done && "border-amber-300/40")}>
      {g.data.image && <PhotoFrame src={g.data.image} className="aspect-[16/10] w-full" />}
      <div className="p-5">
        <div className="flex items-start gap-4">
          <Ring value={g.done ? 100 : v} size={68} stroke={7}><span className="text-sm font-bold">{g.done ? "🏆" : `${v}%`}</span></Ring>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1.5">{g.data.area && <span className="chip">{AREAS.find((a) => a.toLowerCase() === g.data.area) ?? g.data.area}</span>}{g.data.deadline && <span className="chip"><Calendar size={10} />{countdown(g.data.deadline)}</span>}</div>
            <h3 className={cx("h-display mt-1.5 text-xl", g.done && "text-amber-100")}>{g.title}</h3>
          </div>
          <ItemMenu id={g.id} onEdit={onEdit} extra={[{ label: g.done ? "Mark as not achieved" : "Mark achieved 🏆", run: () => updateItem(g.id, { done: !g.done }) }]} />
        </div>
        {g.data.why && <p className="mt-3 text-sm italic text-white/55">“{g.data.why}”</p>}
        <button className="mt-3 flex items-center gap-1 text-xs font-semibold text-accent-soft" onClick={() => setOpen(!open)} aria-expanded={open}>{ms.length} step{ms.length === 1 ? "" : "s"} <ChevronDown size={13} className={cx("transition", open && "rotate-180")} /></button>
        <AnimatePresence>{open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-2 space-y-1">{ms.map((m) => (
              <div key={m.id} className="flex items-center gap-3 rounded-xl px-1 py-1 hover:bg-white/[.04]"><Check size={18} checked={m.done} onChange={(val) => updateItem(m.id, { done: val })} label={m.title} /><span className={cx("flex-1 text-sm", m.done && "text-white/45 line-through")}>{m.title}</span>{m.data.due && <span className="text-[11px] text-white/40">{fmt(m.data.due, { day: "numeric", month: "short" })}</span>}</div>
            ))}</div>
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (t.trim()) { createItem({ collection: "milestones", title: t.trim(), parent_id: g.id, data: { due: due || null } }); setT(""); setDue(""); } }}>
              <input className="input py-2 text-sm" placeholder="Add a step" value={t} onChange={(e) => setT(e.target.value)} aria-label="New step" />
              <input type="date" className="input w-auto py-2 text-sm" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Step due date" />
              <button className="btn-primary" disabled={!t.trim()}><Plus size={15} /></button>
            </form>
          </motion.div>
        )}</AnimatePresence>
        {!g.done && v === 100 && ms.length > 0 && <button className="btn-primary mt-3 w-full" onClick={() => updateItem(g.id, { done: true })}>All steps done — mark achieved 🏆</button>}
      </div>
    </motion.div>
  );
}

function LifeWheel() {
  const logs = useLogs(); const m = `${monthKey(todayKey())}-01`;
  const data = AREAS.slice(0, 8).map((a) => ({ area: a, score: logs.get(`wheel:${a.toLowerCase()}|${m}`) ?? 0 }));
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Card title={`Your life wheel · ${fmt(m, { month: "long", year: "numeric" })}`}>
        <ResponsiveContainer width="100%" height={360}>
          <RadarChart data={data} outerRadius="75%">
            <defs><linearGradient id="wheel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff4fc8" stopOpacity={0.7} /><stop offset="1" stopColor="#a78bfa" stopOpacity={0.5} /></linearGradient></defs>
            <PolarGrid stroke="rgba(255,255,255,.15)" />
            <PolarAngleAxis dataKey="area" tick={{ fill: "rgba(255,255,255,.75)", fontSize: 12 }} />
            <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
            <Radar dataKey="score" stroke="#ff7ad9" strokeWidth={2} fill="url(#wheel)" />
          </RadarChart>
        </ResponsiveContainer>
      </Card>
      <Card title="Rate each area (0–10)">
        <div className="space-y-3">{data.map((d) => (
          <label key={d.area} className="block"><div className="mb-1 flex justify-between text-sm"><span>{d.area}</span><span className="font-bold text-accent-soft">{d.score}</span></div>
            <input type="range" min={0} max={10} value={d.score} onChange={(e) => setLog(`wheel:${d.area.toLowerCase()}`, m, Number(e.target.value))} className="w-full accent-pink-400" aria-label={d.area} /></label>
        ))}</div>
        <p className="mt-3 text-xs text-white/45">Scores are saved per month so you can see how your balance evolves. The lowest area is a good place for your next goal.</p>
      </Card>
    </div>
  );
}

function Achievements() {
  const items = useStore((s) => s.items); const logs = useLogs();
  const list = useMemo(() => achievements(items, logs), [items, logs]);
  const [sel, setSel] = useState<string | null>(null);
  const cur = list.find((a) => a.id === sel);
  const Flat = () => (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">{list.map((a) => (
      <button key={a.id} onClick={() => setSel(a.id)} className={cx("flex flex-col items-center gap-1 rounded-2xl p-3 transition", a.unlocked ? "bg-white/10" : "opacity-45")}>
        <span className="grid h-16 w-16 place-items-center rounded-full text-3xl shadow-glow" style={{ background: a.unlocked ? `radial-gradient(circle at 35% 30%, #fff8, ${a.color})` : "#3b2d52" }}>{a.glyph}</span><span className="text-center text-xs font-semibold">{a.title}</span>
      </button>))}</div>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card title={`Achievements · ${list.filter((a) => a.unlocked).length}/${list.length} unlocked`} icon={<Trophy size={13} />}>
        <Safe3D fallback={<Flat />}><BadgeWall badges={list} onSelect={setSel} /></Safe3D>
        <p className="mt-2 text-center text-xs text-white/40">Click a badge to spin it and see how to unlock it.</p>
      </Card>
      <Card title="Details">
        {cur ? <div><div className="text-4xl">{cur.glyph}</div><h3 className="h-display mt-2 text-2xl">{cur.title}</h3><p className="text-sm text-white/60">{cur.desc}</p><Bar className="mt-4" value={cur.progress} /><p className="mt-1 text-xs text-white/50">{cur.unlocked ? "Unlocked ✨" : `${cur.progress}% there`}</p></div> : <p className="text-sm text-white/50">Select a badge.</p>}
        <div className="mt-5 space-y-2">{list.map((a) => <button key={a.id} onClick={() => setSel(a.id)} className="flex w-full items-center gap-2 text-left text-xs"><span className={cx("w-5", !a.unlocked && "opacity-40")}>{a.glyph}</span><span className="flex-1">{a.title}</span><span className="text-white/45">{a.progress}%</span></button>)}</div>
      </Card>
    </div>
  );
}

export default function Goals() {
  const goals = useCollection("goals", null);
  const [tab, setTab] = useState<"all" | "short" | "medium" | "long" | "achieved" | "wheel" | "badges">("all");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const items = useStore((s) => s.items);
  const shown = goals.filter((g) => (tab === "achieved" ? g.done : !g.done && (tab === "all" || (g.data.term ?? "medium") === tab)));
  const avg = goals.length ? Math.round(goals.reduce((a, g) => { const ms = items.filter((i) => i.parent_id === g.id); return a + (g.done ? 100 : ms.length ? pct(ms.filter((m) => m.done).length, ms.length) : g.data.progress ?? 0); }, 0) / goals.length) : 0;
  return (
    <div>
      <PageHeader title="My goals" tagline={`Steps, not resolutions · ${goals.filter((g) => g.done).length}/${goals.length} achieved · average progress ${avg}%`} actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} />New goal</button>} />
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: "all", label: "Active" }, { value: "short", label: "Short" }, { value: "medium", label: "Medium" }, { value: "long", label: "Long" }, { value: "achieved", label: "Achieved" }, { value: "wheel", label: "Life wheel" }, { value: "badges", label: "Badges" }]} />
      {tab === "wheel" ? <LifeWheel /> : tab === "badges" ? <Achievements /> : shown.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown.map((g) => <GoalCard key={g.id} g={g} onEdit={() => setEditing(g)} />)}</div>
      ) : <Empty icon={<Target />} title={tab === "achieved" ? "No goals achieved yet — soon!" : "No goals here yet"} hint="Write the goal, then break it into small steps. Progress updates automatically." action={tab !== "achieved" ? <button className="btn-primary" onClick={() => setAdding(true)}>Add a goal</button> : undefined} />}
      <ItemForm open={adding} onClose={() => setAdding(false)} collection="goals" fields={GOAL_FIELDS} defaults={{ term: ["short", "medium", "long"].includes(tab) ? tab : "medium" }} title="New goal" titleLabel="Goal" />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="goals" fields={GOAL_FIELDS} item={editing} title="Edit goal" titleLabel="Goal" />
    </div>
  );
}
