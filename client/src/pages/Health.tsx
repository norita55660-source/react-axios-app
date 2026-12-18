import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Droplet, Moon, Plus, Minus, Undo2, HeartPulse, Salad } from "lucide-react";
import { PageHeader, Card, Stat, cx } from "../components/ui";
import { useLogs, setLog, useSettings, updateSettings } from "../lib/store";
import { addDays, fmt, range, todayKey } from "../lib/dates";
import { Bars, AreaTrend } from "../components/charts";
import { CollectionView } from "../components/CollectionView";
import type { CollectionDef } from "../modules/defs";

const NOTES: CollectionDef = { id: "health_notes", label: "Health notes", item: "note", mode: "list", sortBy: "date", titleLabel: "What happened?",
  fields: [{ key: "date", label: "Date", type: "date" }, { key: "kind", label: "Type", type: "select", options: ["Symptom", "Appointment", "Cycle", "Medication", "Energy", "Other"].map((x) => ({ value: x.toLowerCase(), label: x })) }, { key: "notes", label: "Details", type: "textarea" }] };

export default function Health() {
  const logs = useLogs(); const s = useSettings();
  const goal = s.waterGoal ?? 8; const sleepGoal = s.sleepGoal ?? 8;
  const [day, setDay] = useState(todayKey());
  const water = logs.get(`water|${day}`) ?? 0;
  const sleep = logs.get(`sleep|${day}`) ?? 0;
  const quality = logs.get(`sleepq|${day}`) ?? 0;
  const [history, setHistory] = useState<number[]>([]);
  const addWater = (n: number) => { setHistory([...history, water]); setLog("water", day, water + n); };
  const days = range(addDays(todayKey(), -13), 14);
  const data = useMemo(() => days.map((d) => ({ d: fmt(d, { day: "numeric", month: "short" }), water: logs.get(`water|${d}`) ?? 0, sleep: logs.get(`sleep|${d}`) ?? null })), [logs]); // eslint-disable-line
  const avg = (k: "water" | "sleep") => { const v = data.map((x) => x[k]).filter((x): x is number => !!x); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "—"; };
  return (
    <div>
      <PageHeader title="Health" tagline="Not medical advice — just your own tracking." actions={<input type="date" className="input w-auto" value={day} max={todayKey()} onChange={(e) => setDay(e.target.value || todayKey())} aria-label="Day" />} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Food & water" icon={<Droplet size={13} />} action={<label className="flex items-center gap-2 text-xs text-white/50">Goal<input type="number" min={1} max={30} className="w-14 rounded-lg bg-black/25 px-2 py-1 text-center" value={goal} onChange={(e) => updateSettings({ waterGoal: Math.max(1, Number(e.target.value) || 8) })} />glasses</label>}>
          <div className="flex items-center gap-6">
            <div className="relative h-40 w-28 overflow-hidden rounded-b-[28px] rounded-t-lg border-2 border-white/30 bg-white/[.04] shadow-[inset_0_-10px_30px_rgba(255,255,255,.06)]">
              <div className="absolute inset-x-0 bottom-0 transition-all duration-700" style={{ height: `${Math.min(100, (water / goal) * 100)}%`, background: "linear-gradient(180deg, rgb(var(--accent-soft) / .9), rgb(var(--accent-2)))" }}>
                <div className="absolute -top-2 left-0 h-4 w-[200%] animate-[floaty_3s_ease-in-out_infinite] rounded-[40%] bg-white/30" />
              </div>
            </div>
            <div className="flex-1">
              <div className="h-display text-6xl">{water}<span className="ml-1 text-xl text-white/50">of {goal} glasses</span></div>
              <div className="text-sm text-white/50">{(water * 0.25).toFixed(2)} L of {(goal * 0.25).toFixed(1)} L</div>
              <div className="mt-2 flex gap-1">{Array.from({ length: goal }).map((_, i) => <span key={i} className={cx("h-2 flex-1 rounded-full", i < water ? "bg-accent" : "bg-white/15")} />)}</div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn-primary" onClick={() => addWater(1)}><Plus size={14} />glass</button>
                <button className="btn-ghost" onClick={() => addWater(2)}><Plus size={14} />bottle 0.5 L</button>
                <button className="btn-ghost" disabled={!history.length && !water} onClick={() => { const prev = history.length ? history[history.length - 1] : Math.max(0, water - 1); setHistory(history.slice(0, -1)); setLog("water", day, prev || null); }}><Undo2 size={14} />Undo</button>
              </div>
            </div>
          </div>
        </Card>
        <Card title="Sleep" icon={<Moon size={13} />} action={<span className="text-xs text-white/50">goal {sleepGoal}h</span>}>
          <div className="flex items-center gap-6">
            <div><div className="h-display text-6xl">{sleep || "—"}<span className="text-xl text-white/50">h</span></div>
              <div className="mt-3 flex gap-2"><button className="btn-icon bg-white/10" aria-label="Less" onClick={() => setLog("sleep", day, sleep > 0.5 ? sleep - 0.5 : null)}><Minus size={15} /></button><button className="btn-icon bg-accent/70" aria-label="More" onClick={() => setLog("sleep", day, (sleep || 6.5) + 0.5)}><Plus size={15} /></button></div></div>
            <div className="flex-1">
              <div className="label mb-2">Quality</div>
              <div className="flex gap-1.5">{["😫", "😕", "😐", "🙂", "😴"].map((e, i) => <button key={e} aria-label={`Quality ${i + 1}`} aria-pressed={quality === i + 1} onClick={() => setLog("sleepq", day, quality === i + 1 ? null : i + 1)} className={cx("grid h-10 w-10 place-items-center rounded-xl text-xl transition", quality === i + 1 ? "scale-110 bg-white/15 shadow-glow" : "opacity-55 hover:opacity-100")}>{e}</button>)}</div>
              <label className="mt-3 flex items-center gap-2 text-xs text-white/50">Sleep goal<input type="number" min={4} max={12} step={0.5} className="w-14 rounded-lg bg-black/25 px-2 py-1 text-center" value={sleepGoal} onChange={(e) => updateSettings({ sleepGoal: Number(e.target.value) || 8 })} />h</label>
            </div>
          </div>
        </Card>
        <Card title="Water · last 14 days"><Bars data={data} x="d" ys={[{ key: "water", label: "Glasses" }]} height={190} /></Card>
        <Card title="Sleep · last 14 days"><AreaTrend data={data} x="d" y="sleep" unit="h" height={190} domain={[0, 12]} /></Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:col-span-2">
          <Stat label="Avg water" value={avg("water")} sub="glasses / day" /><Stat label="Avg sleep" value={`${avg("sleep")}h`} />
          <Stat label="Water goal hit" value={`${data.filter((x) => x.water >= goal).length}/14`} sub="days" /><Stat label="Sleep goal hit" value={`${data.filter((x) => (x.sleep ?? 0) >= sleepGoal).length}/14`} sub="nights" />
        </div>
        <Card className="lg:col-span-2" title="Health notes" icon={<HeartPulse size={13} />} action={<Link to="/nutrition" className="text-xs font-semibold text-accent-soft"><Salad size={12} className="inline" /> Nutrition & meal planner →</Link>}><CollectionView def={NOTES} /></Card>
      </div>
    </div>
  );
}
