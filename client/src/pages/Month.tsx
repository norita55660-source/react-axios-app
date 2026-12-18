import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Target, Flag } from "lucide-react";
import { PageHeader, Card, Stat, cx, AddInline, Check } from "../components/ui";
import { useCollection, useSettings, useStore, createItem, updateItem, type Item } from "../lib/store";
import { occurrences, catColor } from "../lib/recur";
import { addDays, fmt, fmtTime, monthKey, range, startOfWeek, todayKey, fromKey, toKey } from "../lib/dates";
import { EventForm, type EventDraft } from "../components/EventForm";
import { pct } from "../lib/stats";

export default function Month() {
  const s = useSettings();
  const [m, setM] = useState(monthKey(todayKey()));
  const first = `${m}-01`;
  const start = startOfWeek(first, s.weekStart ?? 1);
  const days = range(start, 42);
  const events = useCollection("events", null);
  const tasks = useCollection("tasks", null);
  const all = useStore((x) => x.items);
  const occ = useMemo(() => occurrences(events, days[0], days[41]), [events, days[0]]); // eslint-disable-line
  const deadlines = useMemo(() => all.filter((i) => !i.parent_id && ((i.collection === "goals" && i.data.deadline) || (i.collection === "exams" && i.data.date) || (i.collection === "assignments" && i.data.due))).map((i) => ({ item: i, date: i.data.deadline ?? i.data.date ?? i.data.due })), [all]);
  const [sel, setSel] = useState(todayKey());
  const [edit, setEdit] = useState<{ item?: Item | null; draft?: EventDraft; date?: string } | null>(null);
  const goals = useCollection("monthly_goals", null).filter((g) => g.data.month === m);
  const shift = (n: number) => { const d = fromKey(first); d.setMonth(d.getMonth() + n); setM(monthKey(toKey(d))); };
  const inMonth = (d: string) => d.startsWith(m);
  const mt = tasks.filter((t) => String(t.data.due ?? "").startsWith(m));
  const mo = occ.filter((o) => inMonth(o.date));
  const selOcc = occ.filter((o) => o.date === sel);
  const selTasks = tasks.filter((t) => t.data.due === sel);
  const selDead = deadlines.filter((d) => d.date === sel);

  return (
    <div>
      <PageHeader title={fmt(first, { month: "long", year: "numeric" })} tagline="Events, deadlines and monthly goals"
        actions={<><button className="btn-icon" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft /></button><button className="btn-ghost" onClick={() => { setM(monthKey(todayKey())); setSel(todayKey()); }}>Today</button><button className="btn-icon" aria-label="Next month" onClick={() => shift(1)}><ChevronRight /></button><button className="btn-primary" onClick={() => setEdit({ draft: { date: sel } })}><Plus size={16} />Event</button></>} />
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="glass p-3 sm:p-4">
          <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider text-white/45">{days.slice(0, 7).map((d) => <div key={d}>{fmt(d, { weekday: "short" })}</div>)}</div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d) => {
              const o = occ.filter((x) => x.date === d); const dl = deadlines.filter((x) => x.date === d); const tk = tasks.filter((t) => t.data.due === d);
              return (
                <button key={d} onClick={() => setSel(d)} onDoubleClick={() => setEdit({ draft: { date: d } })}
                  className={cx("flex min-h-[64px] flex-col rounded-xl border p-1 text-left transition sm:min-h-[96px] sm:p-1.5", inMonth(d) ? "border-white/[.07] bg-white/[.03]" : "border-transparent opacity-35", sel === d && "border-accent/60 bg-white/10 shadow-glow", d === todayKey() && "ring-1 ring-accent")}>
                  <span className={cx("text-xs font-bold", d === todayKey() && "text-accent-soft")}>{fmt(d, { day: "numeric" })}</span>
                  <div className="mt-0.5 hidden space-y-0.5 sm:block">
                    {dl.slice(0, 1).map((x) => <div key={x.item.id} className="truncate rounded bg-amber-300/20 px-1 text-[10px] text-amber-100">⚑ {x.item.title}</div>)}
                    {o.slice(0, 3).map((x) => <div key={x.item.id + d} className="truncate rounded px-1 text-[10px] font-semibold text-ink-950" style={{ background: catColor(x.item.data.category) }}>{x.item.title}</div>)}
                    {o.length + dl.length > 4 && <div className="text-[10px] text-white/50">+{o.length + dl.length - 4}</div>}
                  </div>
                  <div className="mt-auto flex gap-0.5 sm:hidden">{o.slice(0, 3).map((x) => <span key={x.item.id} className="h-1.5 w-1.5 rounded-full" style={{ background: catColor(x.item.data.category) }} />)}{dl.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />}{tk.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-white/50" />}</div>
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-4">
          <Card title={fmt(sel, { weekday: "long", day: "numeric", month: "long" })} action={<button className="btn-icon h-8 w-8" aria-label="Add event this day" onClick={() => setEdit({ draft: { date: sel } })}><Plus size={15} /></button>}>
            <div className="space-y-2">
              {selDead.map((d) => <div key={d.item.id} className="flex items-center gap-2 rounded-xl bg-amber-300/10 px-3 py-2 text-sm"><Flag size={14} className="text-amber-200" />{d.item.title}<span className="ml-auto text-[11px] text-white/45">{d.item.collection}</span></div>)}
              {selOcc.map((o) => <button key={o.item.id} onClick={() => setEdit({ item: o.item, date: o.date })} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-white/5"><span className="h-8 w-1 rounded-full" style={{ background: catColor(o.item.data.category) }} /><span className="flex-1 text-sm font-semibold">{o.item.title}</span><span className="text-xs text-white/50">{o.time ? fmtTime(o.time) : "all day"}</span></button>)}
              {selTasks.map((t) => <div key={t.id} className="flex items-center gap-3 px-2"><Check size={18} checked={t.done} onChange={(v) => updateItem(t.id, { done: v })} label={t.title} /><span className={cx("text-sm", t.done && "line-through opacity-50")}>{t.title}</span></div>)}
              {!selOcc.length && !selTasks.length && !selDead.length && <p className="text-sm text-white/50">Free day. Double-click a date to add an event.</p>}
            </div>
          </Card>
          <Card title="Monthly goals" icon={<Target size={13} />}>
            <div className="space-y-1.5">{goals.map((g) => <div key={g.id} className="flex items-center gap-3"><Check size={18} checked={g.done} onChange={(v) => updateItem(g.id, { done: v })} label={g.title} /><span className={cx("text-sm", g.done && "line-through opacity-50")}>{g.title}</span></div>)}</div>
            <AddInline className="mt-2" placeholder={`Goal for ${fmt(first, { month: "long" })}`} onAdd={(title) => createItem({ collection: "monthly_goals", title, data: { month: m } })} />
          </Card>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Events" value={mo.length} />
            <Stat label="Tasks done" value={`${pct(mt.filter((t) => t.done).length, mt.length)}%`} sub={`${mt.filter((t) => t.done).length}/${mt.length}`} />
            <Stat label="Goals" value={`${goals.filter((g) => g.done).length}/${goals.length}`} />
          </div>
        </div>
      </div>
      <EventForm open={!!edit} onClose={() => setEdit(null)} item={edit?.item} draft={edit?.draft} occurrenceDate={edit?.date} />
      <span hidden>{addDays(sel, 0)}</span>
    </div>
  );
}
