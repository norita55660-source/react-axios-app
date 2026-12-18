import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Star } from "lucide-react";
import { PageHeader, Card, Check, Ring, cx, AddInline } from "../components/ui";
import { useToday } from "../lib/today";
import { createItem, updateItem, toggleLog, setLog, useLogs, useSettings, useCollection, type Item } from "../lib/store";
import { addDays, fmt, fmtTime, fromMinutes, minutes, nowMinutes, todayKey, relDay } from "../lib/dates";
import { catColor } from "../lib/recur";
import { has } from "../lib/stats";
import { EventForm, type EventDraft } from "../components/EventForm";

/** Hour-by-hour planner with time-blocking, priorities and the day's checklist. */
export default function MyDay() {
  const [day, setDay] = useState(todayKey());
  const t = useToday(day);
  const logs = useLogs();
  const s = useSettings();
  const start = s.dayStartHour ?? 6;
  const [edit, setEdit] = useState<{ item?: Item | null; draft?: EventDraft; date?: string } | null>(null);
  const allTasks = useCollection("tasks", null);
  const unscheduled = allTasks.filter((x) => !x.done && !x.data.due).slice(0, 8);
  const top3 = [...t.tasks, ...t.overdue].filter((x) => x.data.priority === "high");
  const hours = Array.from({ length: 24 - start }, (_, i) => start + i);
  const isToday = day === todayKey();
  const mood = logs.get(`mood|${day}`);
  return (
    <div>
      <PageHeader eyebrow={relDay(day)} title={fmt(day, { weekday: "long", day: "numeric", month: "long" })} tagline="Time-block your day, then check it off"
        actions={<><button className="btn-icon" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}><ChevronLeft /></button>{!isToday && <button className="btn-ghost" onClick={() => setDay(todayKey())}>Today</button>}<button className="btn-icon" aria-label="Next day" onClick={() => setDay(addDays(day, 1))}><ChevronRight /></button><button className="btn-primary" onClick={() => setEdit({ draft: { date: day } })}><Plus size={16} />Time block</button></>} />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="glass p-3 sm:p-5">
          <div className="relative">
            {hours.map((h) => {
              const evs = t.events.filter((o) => o.time && Math.floor(minutes(o.time)! / 60) === h);
              const tks = t.tasks.filter((x) => x.data.time && Math.floor(minutes(x.data.time)! / 60) === h);
              const now = isToday && Math.floor(nowMinutes() / 60) === h;
              return (
                <div key={h} className={cx("group flex min-h-[56px] gap-3 border-t border-white/[.06] py-1.5", now && "rounded-xl bg-accent/10")}>
                  <div className={cx("w-14 shrink-0 pt-1 text-right text-xs", now ? "font-bold text-accent-soft" : "text-white/40")}>{fmtTime(fromMinutes(h * 60))}</div>
                  <div className="flex-1 space-y-1.5">
                    {evs.map((o) => (
                      <button key={o.item.id} onClick={() => setEdit({ item: o.item, date: day })} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-ink-950 shadow-md" style={{ background: catColor(o.item.data.category) }}>
                        <span className="flex-1 font-bold">{o.item.title}</span><span className="text-xs font-semibold opacity-70">{fmtTime(o.time)}{o.end ? `–${fmtTime(o.end)}` : ""}</span>
                      </button>
                    ))}
                    {tks.map((x) => <div key={x.id} className="flex items-center gap-3 rounded-xl bg-white/[.06] px-3 py-2"><Check size={18} checked={x.done} onChange={(v) => updateItem(x.id, { done: v })} label={x.title} /><span className={cx("flex-1 text-sm", x.done && "line-through opacity-50")}>{x.title}</span><span className="text-xs text-white/45">{fmtTime(x.data.time)}</span></div>)}
                    {!evs.length && !tks.length && <button onClick={() => setEdit({ draft: { date: day, time: fromMinutes(h * 60) } })} className="h-full min-h-[40px] w-full rounded-xl text-left text-xs text-white/0 transition hover:bg-white/[.04] hover:text-white/40">+ block this hour</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="space-y-4">
          <Card className="flex items-center gap-5">
            <Ring value={t.progress} size={92} stroke={9}><div><div className="h-display text-2xl">{t.progress}%</div></div></Ring>
            <div><div className="label">Daily progress</div><div className="mt-1 text-sm text-white/70">{t.done} of {t.total} done</div><div className="mt-2 flex flex-wrap gap-1">{t.parts.map((p) => <span key={p.label} className="chip">{p.label} {p.done}/{p.total}</span>)}</div></div>
          </Card>
          <Card title="Top priorities" icon={<Star size={13} />}>
            {top3.length ? top3.map((x) => <div key={x.id} className="flex items-center gap-3 py-1"><Check checked={x.done} onChange={(v) => updateItem(x.id, { done: v })} label={x.title} /><span className={cx("text-sm font-semibold", x.done && "line-through opacity-50")}>{x.title}</span></div>) : <p className="text-sm text-white/50">No high-priority task for this day.</p>}
            <AddInline className="mt-2" placeholder="Add a priority for this day" onAdd={(title) => createItem({ collection: "tasks", title, data: { due: day, priority: "high" } })} />
          </Card>
          <Card title="Tasks" action={<span className="text-xs text-white/50">{t.tasks.filter((x) => x.done).length}/{t.tasks.length}</span>}>
            <div className="space-y-1">
              {t.overdue.map((x) => <div key={x.id} className="flex items-center gap-3 py-1"><Check size={19} checked={x.done} onChange={(v) => updateItem(x.id, { done: v })} label={x.title} /><span className="flex-1 text-sm">{x.title}</span><button className="text-[11px] text-rose-300 hover:underline" onClick={() => updateItem(x.id, { data: { due: day } })}>overdue · move here</button></div>)}
              {t.tasks.filter((x) => x.data.priority !== "high").map((x) => <div key={x.id} className="flex items-center gap-3 py-1"><Check size={19} checked={x.done} onChange={(v) => updateItem(x.id, { done: v })} label={x.title} /><span className={cx("flex-1 text-sm", x.done && "line-through opacity-50")}>{x.title}</span>{x.data.time && <span className="text-xs text-white/45">{fmtTime(x.data.time)}</span>}</div>)}
            </div>
            <AddInline className="mt-2" placeholder="Add a task to this day" onAdd={(title) => createItem({ collection: "tasks", title, data: { due: day } })} />
            {unscheduled.length > 0 && <div className="mt-4"><div className="label mb-1">Someday · tap to plan for this day</div>{unscheduled.map((x) => <button key={x.id} className="block w-full truncate rounded-lg px-2 py-1 text-left text-sm text-white/60 hover:bg-white/5" onClick={() => updateItem(x.id, { data: { due: day } })}>+ {x.title}</button>)}</div>}
          </Card>
          {(t.routine.length > 0 || t.habits.length > 0) && (
            <Card title="Rituals">
              {[...t.routine, ...t.habits].map((x) => <div key={x.id} className="flex items-center gap-3 py-1"><Check size={19} checked={has(logs, x.id, day)} onChange={() => toggleLog(x.id, day)} label={x.title} /><span className={cx("text-sm", has(logs, x.id, day) && "line-through opacity-50")}>{x.title}</span><span className="ml-auto text-[11px] text-white/40">{x.collection === "routine" ? x.data.slot : "habit"}</span></div>)}
            </Card>
          )}
          <Card title="How did today feel?">
            <div className="flex justify-between">{["😞", "😕", "😐", "🙂", "🤩"].map((e, i) => <button key={e} aria-label={`Mood ${i + 1} of 5`} aria-pressed={mood === i + 1} onClick={() => setLog("mood", day, mood === i + 1 ? null : i + 1)} className={cx("grid h-12 w-12 place-items-center rounded-2xl text-2xl transition", mood === i + 1 ? "scale-110 bg-white/15 shadow-glow" : "opacity-60 hover:opacity-100")}>{e}</button>)}</div>
          </Card>
        </div>
      </div>
      <EventForm open={!!edit} onClose={() => setEdit(null)} item={edit?.item} draft={edit?.draft} occurrenceDate={edit?.date} />
    </div>
  );
}
