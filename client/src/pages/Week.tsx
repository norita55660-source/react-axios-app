import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus, Sparkles } from "lucide-react";
import { PageHeader, Check, cx, Card } from "../components/ui";
import { useCollection, useSettings, updateItem, createItem, deleteItem, toast, type Item } from "../lib/store";
import { occurrences, CATEGORIES, catColor, type Occurrence } from "../lib/recur";
import { addDays, fmt, fmtTime, fromMinutes, minutes, nowMinutes, range, startOfWeek, todayKey } from "../lib/dates";
import { EventForm, type EventDraft } from "../components/EventForm";
import { BrainDump } from "../components/QuickAdd";

const HOUR = 52;

type Placed = Occurrence & { top: number; height: number; col: number; cols: number };
function layout(list: Occurrence[], startHour: number): Placed[] {
  const timed = list.filter((o) => o.time).map((o) => {
    const s = minutes(o.time)!; const e = Math.max(s + 20, minutes(o.end) ?? s + 60);
    // Events before the first visible hour are pinned to the top instead of being drawn off-screen.
    const vs = Math.max(s, startHour * 60), ve = Math.max(e, vs + 20);
    return { ...o, s, e, top: ((vs - startHour * 60) / 60) * HOUR, height: ((ve - vs) / 60) * HOUR, col: 0, cols: 1 };
  }).sort((a, b) => a.s - b.s);
  // greedy column packing within overlap clusters
  let cluster: typeof timed = [];
  const flush = () => { const n = Math.max(...cluster.map((c) => c.col)) + 1; cluster.forEach((c) => (c.cols = n)); cluster = []; };
  let clusterEnd = -1;
  for (const ev of timed) {
    if (ev.s >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((c) => c.e > ev.s).map((c) => c.col));
    let col = 0; while (used.has(col)) col++;
    ev.col = col; cluster.push(ev); clusterEnd = Math.max(clusterEnd, ev.e);
  }
  if (cluster.length) flush();
  return timed;
}

export default function Week() {
  const s = useSettings();
  const startHour = s.dayStartHour ?? 6;
  const [anchor, setAnchor] = useState(todayKey());
  const days = range(startOfWeek(anchor, s.weekStart ?? 1), 7);
  const events = useCollection("events", null);
  const tasks = useCollection("tasks", null);
  const workouts = useCollection("workouts", null);
  const navigate = useNavigate();
  const [filter, setFilter] = useState<string[]>([]);
  // Workouts (from Gym or the assistant) sit in the week next to events; their length comes from "duration".
  const workoutOcc = useMemo<Occurrence[]>(() => workouts.filter((w) => w.data.date >= days[0] && w.data.date <= days[6]).map((w) => {
    const t = (w.data.time as string | null) || null;
    const end = t ? fromMinutes(Math.min(1439, minutes(t)! + (Number(w.data.duration) || 60))) : null;
    return { item: { ...w, data: { ...w.data, category: w.data.category ?? "sport" } }, date: w.data.date, time: t, end, recurring: false };
  }), [workouts, days[0]]); // eslint-disable-line
  const occ = useMemo(() => [...occurrences(events, days[0], days[6]), ...workoutOcc].filter((o) => !filter.length || filter.includes(o.item.data.category ?? "other")), [events, workoutOcc, days[0], filter]); // eslint-disable-line
  const isWorkout = (o: Occurrence) => o.item.collection === "workouts";
  const open = (o: Occurrence) => (isWorkout(o) ? navigate("/fitness") : setEdit({ item: o.item, date: o.date }));
  const [edit, setEdit] = useState<{ item?: Item | null; draft?: EventDraft; date?: string } | null>(null);
  const [dump, setDump] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // On a phone only ~3 days fit: start the week scrolled to today (or to Monday on other weeks).
  useEffect(() => {
    const el = scroller.current; if (!el || el.scrollWidth <= el.clientWidth) return;
    const i = days.indexOf(todayKey());
    const col = (el.scrollWidth - 52) / 7;
    el.scrollTo({ left: i < 0 ? 0 : Math.max(0, 52 + col * i - (el.clientWidth - col) / 2), behavior: "auto" });
  }, [days[0]]); // eslint-disable-line
  const drag = useRef<{ o: Occurrence; x: number; y: number; moved: boolean; el: HTMLElement; touch: boolean; armed: boolean; rect: DOMRect; dx: number; dy: number } | null>(null);

  // Drag to move. Mouse/pen: drag at once. Finger: press and hold ~0.35 s, then drag (a quick swipe still scrolls).
  // While dragging, the event can't leave the week grid: it stays inside the 7 days and the visible hours.
  const hold = useRef<number | null>(null);
  const bounds = (d: NonNullable<typeof drag.current>) => {
    const g = grid.current?.getBoundingClientRect(), r = d.rect;
    if (!g) return { minX: -1e4, maxX: 1e4, minY: -1e4, maxY: 1e4 };
    // Also stay inside what is visible on screen (the week scrolls sideways and the hours scroll up/down).
    const vy = grid.current!.parentElement!.getBoundingClientRect(), vx = scroller.current?.getBoundingClientRect() ?? g;
    const left = Math.max(g.left, vx.left), right = Math.min(g.right, vx.right);
    const top = Math.max(g.top, vy.top), bottom = Math.min(g.top + hours.length * HOUR, vy.bottom);
    return { minX: left - r.left, maxX: right - r.right, minY: top - r.top, maxY: bottom - r.bottom };
  };
  const onDown = (e: React.PointerEvent, o: Occurrence) => {
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    const touch = e.pointerType === "touch";
    drag.current = { o, x: e.clientX, y: e.clientY, moved: false, el, touch, armed: !touch, rect: el.getBoundingClientRect(), dx: 0, dy: 0 };
    if (!touch) { el.setPointerCapture(e.pointerId); return; }
    const id = e.pointerId;
    hold.current = window.setTimeout(() => {
      const d = drag.current; if (!d || d.moved) return;
      d.armed = true; d.rect = el.getBoundingClientRect();
      try { el.setPointerCapture(id); } catch { /* */ }
      el.style.zIndex = "30"; el.style.boxShadow = "0 12px 30px -6px rgb(0 0 0 / .6)"; el.style.scale = "1.04";
      navigator.vibrate?.(15);
    }, 350);
  };
  const endHold = () => { if (hold.current) { clearTimeout(hold.current); hold.current = null; } };
  // While a finger drag is on, stop the page from scrolling under it.
  useEffect(() => {
    const stop = (e: TouchEvent) => { if (drag.current?.armed && drag.current.touch) e.preventDefault(); };
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, []);
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    let dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;
    if (!d.armed) { if (d.moved) { endHold(); drag.current = null; } return; } // swipe before the hold: let it scroll
    const b = bounds(d);
    dx = Math.max(b.minX, Math.min(b.maxX, dx)); dy = Math.max(b.minY, Math.min(b.maxY, dy));
    d.dx = dx; d.dy = dy;
    if (d.moved) d.el.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const resetEl = (el: HTMLElement) => { el.style.transform = ""; el.style.zIndex = ""; el.style.boxShadow = ""; el.style.scale = ""; };
  const onUp = async () => {
    endHold();
    const d = drag.current; drag.current = null; if (!d) return;
    resetEl(d.el);
    if (!d.moved) { open(d.o); return; }
    if (!d.armed) return;
    const colW = (grid.current?.getBoundingClientRect().width ?? 700) / 7;
    const di = days.indexOf(d.o.date);
    const dDays = Math.max(-di, Math.min(6 - di, Math.round(d.dx / colW))); // stays in this week
    const dMin = Math.round((d.dy / HOUR) * 60 / 15) * 15;
    const s0 = minutes(d.o.time)!, dur = (minutes(d.o.end) ?? s0 + 60) - s0;
    const ns = Math.max(startHour * 60, Math.min(24 * 60 - 15, s0 + dMin)); // stay inside the visible hours
    const date = addDays(d.o.date, dDays), time = fromMinutes(ns), end = fromMinutes(Math.min(1439, ns + dur));
    if (date === d.o.date && time === d.o.time) return;
    const it = d.o.item;
    const label = `Moved “${it.title}” to ${fmt(date, { weekday: "short", day: "numeric" })} ${fmtTime(time)}`;
    if (isWorkout(d.o)) {
      const before = { date: it.data.date, time: it.data.time ?? null };
      await updateItem(it.id, { data: { date, time } });
      toast(label, "ok", { label: "Undo", run: () => updateItem(it.id, { data: before }) });
    } else if (d.o.recurring) {
      // move this occurrence only: exclude it from the series and create a one-off copy
      const exBefore = it.data.exdates ?? [];
      await updateItem(it.id, { data: { exdates: [...exBefore, d.o.date] } });
      const copy = await createItem({ collection: "events", title: it.title, data: { ...it.data, date, time, end, repeat: "none", exdates: [], until: null } });
      toast(label, "ok", { label: "Undo", run: async () => { await updateItem(it.id, { data: { exdates: exBefore } }); if (copy) await deleteItem(copy.id, { undo: false }); } });
    } else {
      const before = { date: it.data.date, time: it.data.time ?? null, end: it.data.end ?? null };
      await updateItem(it.id, { data: { date, time, end } });
      toast(label, "ok", { label: "Undo", run: () => updateItem(it.id, { data: before }) });
    }
  };
  const slotClick = (day: string, e: React.MouseEvent) => {
    const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top;
    const m = Math.floor(((y / HOUR) * 60) / 30) * 30 + startHour * 60;
    setEdit({ draft: { date: day, time: fromMinutes(m), end: fromMinutes(Math.min(1439, m + 60)) } });
  };
  const hours = range("2000-01-01", 24 - startHour).map((_, i) => startHour + i);
  const today = todayKey();

  return (
    <div>
      <PageHeader title="My week" tagline="Tap an event to edit it. Press and hold an event to drag it to another day or time."
        actions={<>
          <button className="btn-ghost" onClick={() => setDump(!dump)}><Sparkles size={15} />Clear your head</button>
          <button className="btn-primary" onClick={() => setEdit({ draft: { date: today } })}><Plus size={16} />Event</button>
        </>} />
      {dump && <Card className="mb-4"><BrainDump compact /></Card>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button className="btn-icon" aria-label="Previous week" onClick={() => setAnchor(addDays(anchor, -7))}><ChevronLeft size={18} /></button>
          <button className="btn-ghost h-9" onClick={() => setAnchor(today)}>This week</button>
          <button className="btn-icon" aria-label="Next week" onClick={() => setAnchor(addDays(anchor, 7))}><ChevronRight size={18} /></button>
        </div>
        <span className="h-display text-2xl">{fmt(days[0], { day: "numeric", month: "short" })} – {fmt(days[6], { day: "numeric", month: "short", year: "numeric" })}</span>
        <div className="no-scrollbar ml-auto flex gap-1.5 overflow-x-auto">
          {Object.entries(CATEGORIES).map(([k, v]) => {
            const on = filter.includes(k);
            return <button key={k} onClick={() => setFilter(on ? filter.filter((x) => x !== k) : [...filter, k])} aria-pressed={on} className={cx("chip whitespace-nowrap py-1 text-xs transition", on && "border-white/50 bg-white/15 text-white")}><span className="h-2 w-2 rounded-full" style={{ background: v.color }} />{v.label}</button>;
          })}
        </div>
      </div>

      <div className="glass overflow-hidden p-0">
        <div ref={scroller} className="no-scrollbar overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-[52px_repeat(7,1fr)] border-b border-white/10">
              <div />
              {days.map((d) => (
                <div key={d} className={cx("flex flex-col items-center py-3", d === today && "rounded-t-2xl bg-white/10")}>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">{fmt(d, { weekday: "short" })}</span>
                  <span className={cx("h-display text-2xl", d === today && "text-accent-soft")}>{fmt(d, { day: "numeric" })}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-[52px_repeat(7,1fr)] border-b border-white/10">
              <div className="py-2 pr-2 text-right text-[10px] text-white/40">all-day</div>
              {days.map((d) => (
                <div key={d} className="min-h-[38px] space-y-1 border-l border-white/[.06] p-1">
                  {occ.filter((o) => o.date === d && !o.time).map((o) => <button key={o.item.id} onClick={() => open(o)} className="block w-full truncate rounded-lg px-2 py-0.5 text-left text-[11px] font-semibold text-ink-950" style={{ background: catColor(o.item.data.category) }}>{o.item.title}</button>)}
                  {tasks.filter((t) => t.data.due === d).map((t) => <div key={t.id} className="flex items-center gap-1.5 rounded-lg bg-white/[.07] px-1.5 py-0.5"><Check size={13} checked={t.done} onChange={(v) => updateItem(t.id, { done: v })} label={t.title} /><span className={cx("truncate text-[11px]", t.done && "line-through opacity-50")}>{t.title}</span></div>)}
                </div>
              ))}
            </div>
            <div className="relative grid max-h-[68vh] grid-cols-[52px_repeat(7,1fr)] overflow-y-auto" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { endHold(); if (drag.current) resetEl(drag.current.el); drag.current = null; }}>
              <div>{hours.map((h) => <div key={h} style={{ height: HOUR }} className="pr-2 text-right text-[10px] text-white/40">{fmtTime(`${String(h).padStart(2, "0")}:00`)}</div>)}</div>
              <div ref={grid} className="col-span-7 grid grid-cols-7">
                {days.map((d) => (
                  <div key={d} className={cx("relative border-l border-white/[.06]", d === today && "bg-white/[.03]")} style={{ height: hours.length * HOUR }} onClick={(e) => slotClick(d, e)}>
                    {hours.map((h) => <div key={h} className="border-t border-white/[.05]" style={{ height: HOUR }} />)}
                    {d === today && nowMinutes() >= startHour * 60 && <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-accent shadow-glow" style={{ top: ((nowMinutes() - startHour * 60) / 60) * HOUR }}><span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-accent" /></div>}
                    {layout(occ.filter((o) => o.date === d), startHour).map((o) => (
                      <div key={o.item.id + o.date} onPointerDown={(e) => onDown(e, o)} onClick={(e) => e.stopPropagation()} role="button" tabIndex={0} aria-label={`${o.item.title} ${fmtTime(o.time)}`}
                        onKeyDown={(e) => e.key === "Enter" && open(o)}
                        className="absolute z-[5] cursor-grab touch-none select-none [-webkit-touch-callout:none] overflow-hidden rounded-xl border border-white/30 px-2 py-1 text-ink-950 shadow-lg transition-shadow hover:shadow-glow active:cursor-grabbing"
                        style={{ top: o.top, height: Math.max(22, o.height - 2), left: `calc(${(o.col / o.cols) * 100}% + 2px)`, width: `calc(${100 / o.cols}% - 4px)`, background: `linear-gradient(160deg, ${catColor(o.item.data.category)}, ${catColor(o.item.data.category)}cc)` }}>
                        <div className="truncate text-[12px] font-bold leading-tight">{isWorkout(o) ? "🏋 " : ""}{o.item.title}</div>
                        {o.height > 32 && <div className="truncate text-[10px] font-medium opacity-75">{fmtTime(o.time)}{o.end ? ` – ${fmtTime(o.end)}` : ""}{o.recurring ? " · ↻" : ""}</div>}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <EventForm open={!!edit} onClose={() => setEdit(null)} item={edit?.item} draft={edit?.draft} occurrenceDate={edit?.date} />
    </div>
  );
}
