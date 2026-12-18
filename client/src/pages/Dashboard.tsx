import { useEffect, useState } from "react";
import { Reorder, motion } from "framer-motion";
import { GripVertical, Eye, EyeOff, LayoutGrid, Check as CheckIcon } from "lucide-react";
import { Ring, cx } from "../components/ui";
import { useUser, useSettings, updateSettings } from "../lib/store";
import { useToday } from "../lib/today";
import { fmt, todayKey } from "../lib/dates";
import { Safe3D, ProgressOrb } from "../components/three/Lazy3D";
import { WIDGETS, DEFAULT_WIDGETS } from "./widgets";

function useClock() {
  const [d, setD] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setD(new Date()), 15_000); return () => clearInterval(t); }, []);
  return d;
}
const greet = (h: number) => (h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");

function Hero() {
  const user = useUser(); const t = useToday(); const now = useClock();
  const rings = t.parts.slice(0, 4).map((p) => ({ label: p.label, value: p.total ? (p.done / p.total) * 100 : 0 }));
  return (
    <section className="glass relative overflow-hidden p-6 sm:p-8 md:col-span-2 xl:col-span-3">
      <div className="pointer-events-none absolute -left-20 -top-24 h-72 w-72 rounded-full bg-accent/25 blur-3xl" />
      <div className="relative grid items-center gap-6 md:grid-cols-[1.2fr_1fr]">
        <div>
          <div className="label">{fmt(todayKey(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
          <div className="mt-1 flex items-baseline gap-3"><span className="h-display bg-gradient-to-br from-white to-accent-soft bg-clip-text text-7xl text-transparent sm:text-8xl">{now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</span></div>
          <h1 className="h-display mt-2 text-3xl sm:text-4xl">{greet(now.getHours())}, {user?.name} <span className="inline-block animate-floaty">✨</span></h1>
          <p className="mt-2 max-w-md text-white/60">{t.total ? `${t.done} of ${t.total} things done today. ${t.progress >= 100 ? "Everything's done — proud of you." : t.progress >= 50 ? "You're more than halfway there." : "One checkbox at a time."}` : "Plan your day: add tasks, habits or routines."}</p>
          <div className="mt-5 flex flex-wrap gap-2">{t.parts.map((p) => <span key={p.label} className="chip text-xs">{p.label} {p.done}/{p.total}</span>)}</div>
        </div>
        <div className="relative mx-auto h-[260px] w-full max-w-[340px]">
          <Safe3D heavy fallback={<div className="grid h-full place-items-center"><Ring value={t.progress} size={190} stroke={14}><div><div className="h-display text-5xl">{t.progress}%</div><div className="text-xs text-white/50">today</div></div></Ring></div>}>
            <ProgressOrb rings={rings.length ? rings : [{ label: "Today", value: 0 }]} value={t.progress} />
            <div className="pointer-events-none absolute inset-0 grid place-items-center"><div className="text-center"><div className="h-display text-4xl drop-shadow-[0_2px_12px_rgba(0,0,0,.6)]">{t.progress}%</div><div className="text-[11px] text-white/70">today</div></div></div>
          </Safe3D>
        </div>
      </div>
    </section>
  );
}

export default function Dashboard() {
  const s = useSettings();
  const [edit, setEdit] = useState(false);
  const saved: { id: string; hidden?: boolean }[] = s.widgets?.length ? s.widgets : DEFAULT_WIDGETS.map((id) => ({ id }));
  const all: { id: string; hidden?: boolean }[] = [...saved.filter((w) => WIDGETS[w.id]), ...DEFAULT_WIDGETS.filter((id) => !saved.some((w) => w.id === id)).map((id) => ({ id, hidden: true }))];
  const [order, setOrder] = useState(all);
  useEffect(() => { if (!edit) setOrder(all); }, [edit, JSON.stringify(s.widgets)]); // eslint-disable-line
  const save = () => { updateSettings({ widgets: order }); setEdit(false); };
  return (
    <div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Hero />
        <div className="flex items-center justify-between md:col-span-2 xl:col-span-3">
          <h2 className="label">Your widgets</h2>
          {edit ? <button className="btn-primary" onClick={save}><CheckIcon size={15} />Done</button> : <button className="btn-ghost" onClick={() => setEdit(true)}><LayoutGrid size={15} />Customize</button>}
        </div>
        {!edit && order.filter((w) => !w.hidden).map((w, i) => {
          const W = WIDGETS[w.id];
          return <motion.div key={w.id} className={cx(W.span)} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }}><W.C /></motion.div>;
        })}
      </div>
      {edit && (
        <Reorder.Group axis="y" values={order} onReorder={setOrder} className="mt-2 grid gap-2">
          {order.map((w) => (
            <Reorder.Item key={w.id} value={w} className={cx("glass flex cursor-grab items-center gap-3 rounded-2xl px-4 py-3 active:cursor-grabbing", w.hidden && "opacity-50")}>
              <GripVertical size={16} className="text-white/40" /><span className="flex-1 font-semibold">{WIDGETS[w.id].label}</span>
              <button className="btn-ghost h-8" onClick={() => setOrder(order.map((x) => (x.id === w.id ? { ...x, hidden: !x.hidden } : x)))}>{w.hidden ? <><EyeOff size={14} />Hidden</> : <><Eye size={14} />Shown</>}</button>
            </Reorder.Item>
          ))}
          <p className="mt-2 text-center text-xs text-white/45">Drag to reorder · tap to show or hide</p>
        </Reorder.Group>
      )}
    </div>
  );
}
