import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Droplet, Moon, Flame, CloudSun, Plus, Minus, ArrowRight, Quote, Wallet, Dumbbell, GraduationCap, FolderKanban, Target, Pill, MoonStar, CalendarDays, ListChecks, Sparkles, Zap, Repeat } from "lucide-react";
import { Card, Check, Ring, Bar, cx } from "../components/ui";
import { useStore, useSettings, setLog, updateItem, toggleLog, useLogs, type Item } from "../lib/store";
import { useToday } from "../lib/today";
import { todayKey, addDays, fmt, fmtTime, relDay, countdown, startOfWeek, range, monthKey, minutes, nowMinutes } from "../lib/dates";
import { occurrences, catColor } from "../lib/recur";
import { has, pct, streak, scheduledOn } from "../lib/stats";
import { money, sum } from "../lib/money";
import { BrainDump } from "../components/QuickAdd";
import { IS_ARTIFACT } from "../lib/api";

const useItems = (c: string) => { const items = useStore((s) => s.items); return useMemo(() => items.filter((i) => i.collection === c && !i.parent_id), [items, c]); };
const More = ({ to }: { to: string }) => <Link to={to} className="text-xs font-semibold text-accent-soft hover:underline">Open <ArrowRight size={11} className="inline" /></Link>;

export function PrioritiesWidget() {
  const tasks = useItems("tasks");
  const today = todayKey();
  const list = tasks.filter((t) => !t.done || t.done_at?.slice(0, 10) === today).filter((t) => t.data.priority === "high" || t.data.pinned).sort((a, b) => Number(a.done) - Number(b.done) || String(a.data.due ?? "9").localeCompare(String(b.data.due ?? "9"))).slice(0, 3);
  return (
    <Card title="Today's priorities" icon={<Zap size={13} />} action={<More to="/tasks" />}>
      {list.length ? <div className="space-y-2">{list.map((t, i) => (
        <div key={t.id} className="flex items-center gap-3"><span className="h-display w-5 text-lg text-accent-soft">{i + 1}</span><Check checked={t.done} onChange={(v) => updateItem(t.id, { done: v })} label={t.title} /><span className={cx("flex-1 text-sm font-medium", t.done && "text-white/40 line-through")}>{t.title}</span>{t.data.due && <span className="text-xs text-white/45">{relDay(t.data.due)}</span>}</div>
      ))}</div> : <p className="text-sm text-white/50">Mark a task as <b>High</b> priority to see it here.</p>}
    </Card>
  );
}

export function ChecklistWidget() {
  const t = useToday();
  const logs = useLogs();
  const rows: { id: string; title: string; done: boolean; sub?: string; toggle: (v: boolean) => void }[] = [
    ...t.overdue.map((x) => ({ id: x.id, title: x.title, done: x.done, sub: `overdue · ${relDay(x.data.due)}`, toggle: (v: boolean) => updateItem(x.id, { done: v }) })),
    ...t.tasks.map((x) => ({ id: x.id, title: x.title, done: x.done, sub: "task", toggle: (v: boolean) => updateItem(x.id, { done: v }) })),
    ...t.routine.map((x) => ({ id: x.id, title: x.title, done: has(logs, x.id, t.day), sub: x.data.slot ?? "routine", toggle: () => toggleLog(x.id) })),
    ...t.habits.map((x) => ({ id: x.id, title: x.title, done: has(logs, x.id, t.day), sub: "habit", toggle: () => toggleLog(x.id) })),
  ];
  return (
    <Card title="Today's checklist" icon={<ListChecks size={13} />} action={<span className="text-xs text-white/50">{rows.filter((r) => r.done).length} of {rows.length}</span>}>
      {rows.length ? <div className="max-h-[320px] space-y-1 overflow-y-auto pr-1">{rows.map((r) => (
        <div key={r.id} className="flex items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-white/[.04]"><Check size={20} checked={r.done} onChange={r.toggle} label={r.title} />
          <div className="min-w-0 flex-1"><div className={cx("truncate text-sm font-medium", r.done && "text-white/40 line-through")}>{r.title}</div><div className={cx("text-[11px]", r.sub?.startsWith("overdue") ? "text-rose-300" : "text-white/40")}>{r.sub}</div></div></div>
      ))}</div> : <p className="text-sm text-white/50">Nothing planned yet. Add tasks with a due date of today, or set up routines & habits.</p>}
    </Card>
  );
}

export function UpcomingWidget() {
  const events = useItems("events");
  const today = todayKey();
  const occ = occurrences(events, today, addDays(today, 6)).filter((o) => o.date > today || (minutes(o.end ?? o.time) ?? 1440) >= nowMinutes()).slice(0, 6);
  return (
    <Card title="Upcoming" icon={<CalendarDays size={13} />} action={<More to="/week" />}>
      {occ.length ? <div className="space-y-2">{occ.map((o) => (
        <div key={o.item.id + o.date} className="flex items-center gap-3"><span className="h-9 w-1 rounded-full" style={{ background: catColor(o.item.data.category) }} /><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{o.item.title}</div><div className="text-xs text-white/50">{relDay(o.date)}{o.time ? ` · ${fmtTime(o.time)}` : ""}</div></div></div>
      ))}</div> : <p className="text-sm text-white/50">No events in the next 7 days.</p>}
    </Card>
  );
}

export function WeekWidget() {
  const s = useSettings();
  const events = useItems("events");
  const tasks = useItems("tasks");
  const habits = useItems("habits");
  const logs = useLogs();
  const days = range(startOfWeek(todayKey(), s.weekStart ?? 1), 7);
  return (
    <Card title="This week" icon={<CalendarDays size={13} />} action={<More to="/week" />}>
      <div className="grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const ev = occurrences(events, d, d).length;
          const tk = tasks.filter((t) => t.data.due === d);
          const hs = habits.filter((h) => scheduledOn(h, d));
          const p = pct(tk.filter((t) => t.done).length + hs.filter((h) => has(logs, h.id, d)).length, tk.length + hs.length);
          return (
            <div key={d} className={cx("flex flex-col items-center gap-1.5 rounded-2xl py-2", d === todayKey() && "bg-white/10 shadow-glow")}>
              <span className="text-[10px] font-semibold uppercase text-white/50">{fmt(d, { weekday: "narrow" })}</span>
              <span className="text-sm font-bold">{fmt(d, { day: "numeric" })}</span>
              <div className="relative h-14 w-2.5 overflow-hidden rounded-full bg-white/10"><div className="absolute bottom-0 w-full rounded-full bg-gradient-to-t from-accent-2 to-accent" style={{ height: `${p}%` }} /></div>
              <span className="text-[10px] text-white/45">{ev ? `${ev} ev` : "—"}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function HabitsWidget() {
  const habits = useItems("habits").filter((h) => scheduledOn(h, todayKey()));
  const logs = useLogs();
  return (
    <Card title="Habits" icon={<Repeat size={13} />} action={<More to="/habits" />}>
      {habits.length ? <div className="space-y-2">{habits.slice(0, 6).map((h) => {
        const on = has(logs, h.id, todayKey()); const s = streak(logs, h.id, h);
        return <div key={h.id} className="flex items-center gap-3"><Check checked={on} onChange={() => toggleLog(h.id)} label={h.title} /><span className="text-base">{h.data.icon}</span><span className={cx("flex-1 text-sm font-medium", on && "text-white/45 line-through")}>{h.title}</span>
          <div className="flex gap-0.5">{range(addDays(todayKey(), -4), 5).map((d) => <span key={d} className={cx("h-1.5 w-1.5 rounded-full", has(logs, h.id, d) ? "bg-accent" : "bg-white/15")} />)}</div>
          {s > 0 && <span className="flex w-9 items-center justify-end gap-0.5 text-xs text-orange-200"><Flame size={11} />{s}</span>}</div>;
      })}</div> : <p className="text-sm text-white/50">No habits for today. <Link className="link" to="/habits">Browse the habit library</Link>.</p>}
    </Card>
  );
}

export function PrayersWidget() {
  const t = useToday();
  if (!t.prayers.length) return <Card title="Prayers" icon={<MoonStar size={13} />}><p className="text-sm text-white/50">Prayer tracking is off. <Link to="/prayers" className="link">Turn it on</Link>.</p></Card>;
  return (
    <Card title="Prayers" icon={<MoonStar size={13} />} action={<span className="text-xs text-white/50">{t.prayers.filter((p) => p.done).length}/5</span>}>
      <div className="grid grid-cols-5 gap-2">{t.prayers.map((p) => (
        <button key={p.id} onClick={() => toggleLog(`prayer:${p.id}`)} aria-pressed={p.done} className={cx("flex flex-col items-center gap-1 rounded-2xl border py-2.5 text-xs transition", p.done ? "border-accent/50 bg-accent/20 shadow-glow" : "border-white/10 bg-white/[.04] hover:bg-white/10")}>
          <span className="font-semibold">{p.name}</span><span className="text-[10px] text-white/50">{p.time ? fmtTime(p.time) : "—"}</span><span className={cx("h-1.5 w-1.5 rounded-full", p.done ? "bg-accent" : "bg-white/20")} />
        </button>
      ))}</div>
      {!t.prayers[0].time && <Link to="/prayers" className="mt-3 block text-xs text-accent-soft">Set your location for prayer times →</Link>}
    </Card>
  );
}

export function SupplementsWidget() {
  const t = useToday(); const logs = useLogs();
  return (
    <Card title="Supplements" icon={<Pill size={13} />} action={<More to="/supplements" />}>
      {t.supplements.length ? <div className="flex flex-wrap gap-2">{t.supplements.map((s) => { const on = has(logs, s.id, t.day); return (
        <button key={s.id} onClick={() => toggleLog(s.id)} aria-pressed={on} className={cx("rounded-full border px-3 py-1.5 text-xs font-semibold transition", on ? "border-accent/50 bg-accent/25 text-white" : "border-white/15 bg-white/5 text-white/70")}>{on ? "✓ " : ""}{s.title}{s.data.dose ? ` · ${s.data.dose}` : ""}</button>); })}</div>
        : <p className="text-sm text-white/50">Add your own supplements to track them.</p>}
    </Card>
  );
}

export function WaterWidget() {
  const logs = useLogs(); const goal = useSettings().waterGoal ?? 8; const d = todayKey();
  const v = logs.get(`water|${d}`) ?? 0;
  return (
    <Card title="Water" icon={<Droplet size={13} />}>
      <div className="flex items-center gap-4">
        <div className="relative h-24 w-16 overflow-hidden rounded-b-2xl rounded-t-md border-2 border-white/25 bg-white/5">
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-accent-2 to-accent/80 transition-all duration-700" style={{ height: `${Math.min(100, (v / goal) * 100)}%` }} />
        </div>
        <div className="flex-1"><div className="h-display text-4xl">{v}<span className="text-lg text-white/50">/{goal}</span></div><div className="text-xs text-white/50">glasses today</div>
          <div className="mt-2 flex gap-2"><button className="btn-icon h-8 w-8 bg-white/10" aria-label="Remove a glass" onClick={() => setLog("water", d, v > 1 ? v - 1 : null)}><Minus size={14} /></button><button className="btn-primary h-8 px-3" onClick={() => setLog("water", d, v + 1)}><Plus size={14} />glass</button></div></div>
      </div>
    </Card>
  );
}

export function SleepWidget() {
  const logs = useLogs(); const d = todayKey();
  const days = range(addDays(d, -6), 7);
  const vals = days.map((k) => logs.get(`sleep|${k}`) ?? 0);
  const v = logs.get(`sleep|${d}`) ?? 0;
  const avg = vals.filter(Boolean).length ? (vals.reduce((a, b) => a + b, 0) / vals.filter(Boolean).length).toFixed(1) : "—";
  return (
    <Card title="Sleep" icon={<Moon size={13} />} action={<span className="text-xs text-white/50">7-night avg {avg}h</span>}>
      <div className="flex items-end justify-between gap-3">
        <div><div className="h-display text-4xl">{v || "—"}<span className="text-lg text-white/50">h</span></div>
          <div className="mt-2 flex gap-2"><button className="btn-icon h-8 w-8 bg-white/10" aria-label="Less sleep" onClick={() => setLog("sleep", d, v > 0.5 ? v - 0.5 : null)}><Minus size={14} /></button><button className="btn-icon h-8 w-8 bg-accent/80" aria-label="More sleep" onClick={() => setLog("sleep", d, (v || 6.5) + 0.5)}><Plus size={14} /></button></div></div>
        <div className="flex h-16 items-end gap-1.5">{vals.map((x, i) => <div key={i} title={`${days[i]}: ${x}h`} className={cx("w-3.5 rounded-md", i === 6 ? "bg-accent" : "bg-white/25")} style={{ height: `${Math.max(6, (x / 10) * 100)}%` }} />)}</div>
      </div>
    </Card>
  );
}

export function StudyWidget() {
  const subjects = useItems("subjects"); const items = useStore((s) => s.items); const exams = useItems("exams");
  const next = exams.filter((e) => e.data.date >= todayKey()).sort((a, b) => a.data.date.localeCompare(b.data.date))[0];
  const minutesWeek = sum(items.filter((i) => i.collection === "study_sessions" && i.data.date >= addDays(todayKey(), -6)).map((i) => i.data.minutes ?? 0));
  return (
    <Card title="Studies" icon={<GraduationCap size={13} />} action={<More to="/studies" />}>
      {next && <div className="mb-3 rounded-2xl bg-accent/15 px-3 py-2 text-sm"><b>{next.title}</b> · {countdown(next.data.date)}</div>}
      <div className="space-y-2.5">{subjects.slice(0, 4).map((s) => { const ch = items.filter((c) => c.parent_id === s.id && c.collection === "chapters"); const p = pct(ch.filter((c) => c.done).length, ch.length);
        return <div key={s.id}><div className="mb-1 flex justify-between text-xs"><span className="font-semibold">{s.title}</span><span className="text-white/50">{p}%</span></div><Bar thin value={p} /></div>; })}</div>
      {!subjects.length && <p className="text-sm text-white/50">Add subjects to follow chapter progress.</p>}
      <div className="mt-3 text-xs text-white/50">{Math.round(minutesWeek / 6) / 10}h studied in the last 7 days</div>
    </Card>
  );
}

export function FitnessWidget() {
  const w = useItems("workouts"); const logs = useLogs();
  const week = w.filter((x) => x.data.date >= addDays(todayKey(), -6) && x.done).length;
  const weights = [...logs.entries()].filter(([k]) => k.startsWith("weight|")).sort(([a], [b]) => a.localeCompare(b));
  const last = weights.at(-1)?.[1];
  const nextW = w.filter((x) => !x.done && x.data.date >= todayKey()).sort((a, b) => a.data.date.localeCompare(b.data.date))[0];
  return (
    <Card title="Fitness" icon={<Dumbbell size={13} />} action={<More to="/fitness" />}>
      <div className="grid grid-cols-2 gap-3"><div><div className="h-display text-3xl">{week}</div><div className="text-xs text-white/50">workouts this week</div></div><div><div className="h-display text-3xl">{last ?? "—"}<span className="text-base text-white/50">{last ? " kg" : ""}</span></div><div className="text-xs text-white/50">latest weight</div></div></div>
      {nextW && <div className="mt-3 text-sm">Next: <b>{nextW.title}</b> · {relDay(nextW.data.date)}</div>}
    </Card>
  );
}

export function FinanceWidget() {
  const tx = useItems("transactions"); const cur = useSettings().currency ?? "MAD"; const m = monthKey(todayKey());
  const mt = tx.filter((t) => String(t.data.date ?? "").startsWith(m));
  const inc = sum(mt.filter((t) => t.data.type === "income").map((t) => t.data.amount)); const exp = sum(mt.filter((t) => t.data.type !== "income").map((t) => t.data.amount));
  const budgets = useItems("budgets"); const limit = sum(budgets.map((b) => b.data.limit ?? 0));
  return (
    <Card title="Finance · this month" icon={<Wallet size={13} />} action={<More to="/finance" />}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div><div className="text-[11px] text-white/50">In</div><div className="font-bold text-emerald-300">{money(inc, cur, true)}</div></div>
        <div><div className="text-[11px] text-white/50">Out</div><div className="font-bold text-rose-300">{money(exp, cur, true)}</div></div>
        <div><div className="text-[11px] text-white/50">Left</div><div className="font-bold">{money(inc - exp, cur, true)}</div></div>
      </div>
      {limit > 0 && <div className="mt-3"><Bar thin value={pct(exp, limit)} /><div className="mt-1 text-[11px] text-white/50">{pct(exp, limit)}% of {money(limit, cur, true)} budget</div></div>}
    </Card>
  );
}

export function ProjectsWidget() {
  const projects = useItems("projects").filter((p) => p.data.status !== "done"); const items = useStore((s) => s.items);
  return (
    <Card title="Current projects" icon={<FolderKanban size={13} />} action={<More to="/projects" />}>
      {projects.length ? <div className="space-y-3">{projects.slice(0, 4).map((p) => { const t = items.filter((i) => i.parent_id === p.id); const v = pct(t.filter((x) => x.data.status === "done").length, t.length);
        return <div key={p.id}><div className="mb-1 flex justify-between text-sm"><span className="font-semibold">{p.title}</span><span className="text-xs text-white/50">{v}%</span></div><Bar thin value={v} /></div>; })}</div> : <p className="text-sm text-white/50">No active projects.</p>}
    </Card>
  );
}

export function GoalsWidget() {
  const goals = useItems("goals").filter((g) => !g.done); const items = useStore((s) => s.items);
  return (
    <Card title="Goals" icon={<Target size={13} />} action={<More to="/goals" />}>
      {goals.length ? <div className="flex flex-wrap gap-4">{goals.slice(0, 4).map((g) => { const ms = items.filter((i) => i.parent_id === g.id); const v = ms.length ? pct(ms.filter((m) => m.done).length, ms.length) : g.data.progress ?? 0;
        return <div key={g.id} className="flex w-[calc(50%-.5rem)] items-center gap-3"><Ring value={v} size={52} stroke={6}><span className="text-[11px] font-bold">{v}%</span></Ring><span className="line-clamp-2 text-sm font-semibold">{g.title}</span></div>; })}</div> : <p className="text-sm text-white/50">Set a goal and break it into steps.</p>}
    </Card>
  );
}

const QUOTES = ["Small steps every day.", "You are your biggest project.", "Discipline is choosing what you want most over what you want now.", "Done is better than perfect.", "Today, I choose to live — not only to succeed.", "Be the energy you want to attract.", "Consistency beats intensity."];
export function MotivationWidget() {
  const vision = useItems("vision").filter((v) => v.data.kind === "quote");
  const pool = vision.length ? vision.map((v) => v.title) : QUOTES;
  const [i, setI] = useState(() => new Date().getDate() % pool.length);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % pool.length), 12000); return () => clearInterval(t); }, [pool.length]);
  return (
    <Card className="overflow-hidden" title="Motivation" icon={<Quote size={13} />}>
      <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-accent/30 blur-2xl" />
      <p className="h-display text-2xl italic leading-snug">“{pool[i % pool.length]}”</p>
    </Card>
  );
}

export function WeatherWidget() {
  const p = useSettings().prayer;
  const [w, setW] = useState<{ t: number; code: number; max: number; min: number } | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (p?.lat == null) return;
    // Open-Meteo: free, no key; called from the browser only when a location is configured.
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lng}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`)
      .then((r) => r.json()).then((j) => setW({ t: j.current.temperature_2m, code: j.current.weather_code, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0] })).catch(() => setErr(true));
  }, [p?.lat, p?.lng]);
  const label = (c: number) => (c === 0 ? "Clear" : c < 3 ? "Partly cloudy" : c < 50 ? "Cloudy / fog" : c < 70 ? "Rain" : c < 80 ? "Snow" : "Showers / storm");
  return (
    <Card title={`Weather${p?.city ? ` · ${p.city}` : ""}`} icon={<CloudSun size={13} />}>
      {p?.lat == null ? <p className="text-sm text-white/50">Set your location on the <Link className="link" to="/prayers">Prayers</Link> page to see the weather.</p> : err ? <p className="text-sm text-white/50">Weather unavailable right now.</p> : !w ? <p className="text-sm text-white/50">Loading…</p> :
        <div className="flex items-center gap-4"><div className="h-display text-5xl">{Math.round(w.t)}°</div><div className="text-sm"><div className="font-semibold">{label(w.code)}</div><div className="text-white/50">{Math.round(w.min)}° / {Math.round(w.max)}°</div></div></div>}
    </Card>
  );
}

export function QuickActionsWidget({ onQuick }: { onQuick?: () => void }) {
  const acts = [["/tasks", "New task", ListChecks], ["/week", "Plan week", CalendarDays], ["/journal", "Journal", Sparkles], ["/finance", "Expense", Wallet], ["/fitness", "Workout", Dumbbell], ["/assistant", "Ask AI", Sparkles]] as const;
  return (
    <Card title="Quick actions" icon={<Zap size={13} />}>
      <div className="grid grid-cols-3 gap-2">{acts.map(([to, l, I]) => <Link key={to + l} to={to} className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[.04] py-3 text-xs font-semibold transition hover:-translate-y-0.5 hover:bg-white/10"><I size={18} className="text-accent-soft" />{l}</Link>)}</div>
      {onQuick && <button className="btn-ghost mt-3 w-full" onClick={onQuick}><Plus size={14} />Quick add anything</button>}
    </Card>
  );
}

export function BrainDumpWidget() {
  return <Card title="Clear your head" icon={<Sparkles size={13} />} action={<span className="text-[11px] text-white/45">one thought per line</span>}><BrainDump compact /></Card>;
}

export const WIDGETS: Record<string, { label: string; C: () => React.JSX.Element; span?: string }> = {
  braindump: { label: "Clear your head", C: BrainDumpWidget, span: "md:col-span-2" },
  priorities: { label: "Priorities", C: PrioritiesWidget },
  checklist: { label: "Today's checklist", C: ChecklistWidget, span: "md:row-span-2" },
  upcoming: { label: "Upcoming events", C: UpcomingWidget },
  week: { label: "Weekly overview", C: WeekWidget },
  habits: { label: "Habits", C: HabitsWidget },
  prayers: { label: "Prayers", C: PrayersWidget },
  supplements: { label: "Supplements", C: SupplementsWidget },
  water: { label: "Water", C: WaterWidget },
  sleep: { label: "Sleep", C: SleepWidget },
  study: { label: "Studies", C: StudyWidget },
  fitness: { label: "Fitness", C: FitnessWidget },
  finance: { label: "Finance", C: FinanceWidget },
  projects: { label: "Projects", C: ProjectsWidget },
  goals: { label: "Goals", C: GoalsWidget },
  motivation: { label: "Motivation", C: MotivationWidget },
  // The artifact build can't reach outside services (the page's network is sandboxed), so no weather there.
  ...(IS_ARTIFACT ? {} : { weather: { label: "Weather", C: WeatherWidget } }),
  actions: { label: "Quick actions", C: () => <QuickActionsWidget /> },
};
export const DEFAULT_WIDGETS = ["braindump", "checklist", "priorities", "prayers", "upcoming", "habits", "water", "sleep", "week", "goals", "study", "supplements", "finance", "fitness", "projects", "motivation", "weather", "actions"].filter((id) => !IS_ARTIFACT || id !== "weather");
export type { Item };
