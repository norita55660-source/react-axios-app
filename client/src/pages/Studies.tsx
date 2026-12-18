import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Play, Pause, Square, RotateCcw, BookMarked, CalendarPlus, Timer, ChevronDown, Link2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { PageHeader, Card, Check, Tabs, Bar, Ring, Empty, cx, FieldWrap, AddInline, Modal, Stat } from "../components/ui";
import { useCollection, useChildren, createItem, createItems, updateItem, deleteItem, toast, type Item } from "../lib/store";
import { addDays, countdown, diffDays, fmt, fmtTime, todayKey, weekday, range } from "../lib/dates";
import { occurrences } from "../lib/recur";
import { pct } from "../lib/stats";
import { sum } from "../lib/money";
import { ItemForm } from "../components/ItemForm";
import { ItemMenu } from "../components/ItemMenu";
import type { Field } from "../modules/defs";

const SUBJECT_FIELDS: Field[] = [
  { key: "teacher", label: "Teacher", type: "text" }, { key: "examDate", label: "Exam date", type: "date" },
  { key: "coefficient", label: "Coefficient / credits", type: "number" }, { key: "color", label: "Colour", type: "select", options: [{ value: "#c084fc", label: "Lilac" }, { value: "#f472b6", label: "Pink" }, { value: "#7dd3fc", label: "Blue" }, { value: "#fde68a", label: "Yellow" }, { value: "#86efac", label: "Green" }] },
  { key: "resources", label: "Resources (one link per line)", type: "textarea" }, { key: "notes", label: "Notes", type: "textarea" },
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Chapter({ c }: { c: Item }) {
  return (
    <div className="group flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[.04]">
      <Check size={18} checked={c.done} onChange={(v) => updateItem(c.id, { done: v })} label={c.title} />
      <span className={cx("flex-1 text-sm", c.done && "text-white/45 line-through")}>{c.title}</span>
      <button className="chip hover:border-accent/50" title="Log a revision" onClick={() => updateItem(c.id, { data: { revisions: (c.data.revisions ?? 0) + 1, lastRevised: todayKey() } })}>↻ {c.data.revisions ?? 0}</button>
      <button className="text-xs text-white/30 opacity-0 transition hover:text-rose-300 group-hover:opacity-100" aria-label={`Delete ${c.title}`} onClick={() => deleteItem(c.id)}>✕</button>
    </div>
  );
}

function SubjectCard({ s, onEdit, onPlan }: { s: Item; onEdit: () => void; onPlan: () => void }) {
  const kids = useChildren(s.id);
  const ch = kids.filter((k) => k.collection === "chapters");
  const [open, setOpen] = useState(false);
  const p = pct(ch.filter((c) => c.done).length, ch.length);
  const revised = ch.filter((c) => (c.data.revisions ?? 0) > 0).length;
  const links = String(s.data.resources ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <Card className="flex flex-col">
      <div className="flex items-start gap-4">
        <Ring value={p} size={64} stroke={7}><span className="text-xs font-bold">{p}%</span></Ring>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: s.data.color ?? "#c084fc" }} /><h3 className="h-display truncate text-xl">{s.title}</h3></div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <span className="chip">{ch.filter((c) => c.done).length}/{ch.length} chapters</span><span className="chip">{revised} revised</span>
            {s.data.examDate && <span className={cx("chip", diffDays(s.data.examDate, todayKey()) <= 14 && diffDays(s.data.examDate, todayKey()) >= 0 && "border-accent/50 text-accent-soft")}>Exam {countdown(s.data.examDate)}</span>}
            {s.data.teacher && <span className="chip">{s.data.teacher}</span>}
          </div>
        </div>
        <ItemMenu id={s.id} onEdit={onEdit} extra={[{ label: "Plan revisions", icon: <CalendarPlus size={14} />, run: onPlan }]} />
      </div>
      <button className="mt-3 flex items-center gap-1 text-xs font-semibold text-accent-soft" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide" : "Show"} chapters <ChevronDown size={13} className={cx("transition", open && "rotate-180")} /></button>
      <AnimatePresence>{open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
          <div className="mt-2 space-y-0.5">{ch.map((c) => <Chapter key={c.id} c={c} />)}</div>
          <AddInline className="mt-2" placeholder="Add chapter / lesson" onAdd={(title) => createItem({ collection: "chapters", title, parent_id: s.id })} />
          {links.length > 0 && <div className="mt-3 space-y-1">{links.map((l) => <a key={l} href={/^https?:/.test(l) ? l : undefined} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1.5 truncate text-xs text-accent-soft hover:underline"><Link2 size={11} />{l}</a>)}</div>}
          {s.data.notes && <p className="mt-2 whitespace-pre-wrap text-xs text-white/55">{s.data.notes}</p>}
        </motion.div>
      )}</AnimatePresence>
    </Card>
  );
}

/** Spread unfinished chapters evenly over the days left before the exam (tasks, due dates set). */
function RevisionPlanner({ subject, onClose }: { subject: Item | null; onClose: () => void }) {
  const kids = useChildren(subject?.id ?? "");
  const [exam, setExam] = useState("");
  const [rest, setRest] = useState(true);
  useEffect(() => { setExam(subject?.data.examDate ?? addDays(todayKey(), 14)); }, [subject]);
  const todo = kids.filter((k) => k.collection === "chapters" && !k.done);
  const days = exam ? range(todayKey(), Math.max(0, diffDays(exam, todayKey()))).filter((d) => !rest || weekday(d) !== 0) : [];
  const plan = days.length ? todo.map((c, i) => ({ c, day: days[Math.floor((i * days.length) / todo.length)] })) : [];
  const create = async () => {
    await createItems(plan.map((p) => ({ collection: "tasks", title: `Revise ${subject!.title}: ${p.c.title}`, data: { due: p.day, category: "study", list: "Revision" } })));
    if (exam && exam !== subject!.data.examDate) await updateItem(subject!.id, { data: { examDate: exam } });
    toast(`${plan.length} revision tasks planned`); onClose();
  };
  return (
    <Modal open={!!subject} onClose={onClose} title={`Plan revisions · ${subject?.title ?? ""}`} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!plan.length} onClick={create}>Create {plan.length} tasks</button></>}>
      <div className="space-y-4">
        <FieldWrap label="Exam date"><input type="date" className="input" min={addDays(todayKey(), 1)} value={exam} onChange={(e) => setExam(e.target.value)} /></FieldWrap>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-pink-400" checked={rest} onChange={(e) => setRest(e.target.checked)} />Keep Sundays free</label>
        {!todo.length ? <p className="text-sm text-white/55">All chapters are done — add chapters first or untick them to revise.</p> : !days.length ? <p className="text-sm text-white/55">Pick an exam date in the future.</p> :
          <div className="max-h-64 space-y-1 overflow-y-auto">{plan.map((p) => <div key={p.c.id} className="flex justify-between rounded-lg bg-white/5 px-3 py-1.5 text-sm"><span>{p.c.title}</span><span className="text-white/50">{fmt(p.day, { weekday: "short", day: "numeric", month: "short" })}</span></div>)}</div>}
      </div>
    </Modal>
  );
}

function FocusTimer({ subjects }: { subjects: Item[] }) {
  const [subject, setSubject] = useState("");
  const [goal, setGoal] = useState(25);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef<number | null>(null);
  const base = useRef(0);
  useEffect(() => {
    if (!running) return;
    started.current = Date.now();
    const t = setInterval(() => setElapsed(base.current + Math.floor((Date.now() - started.current!) / 1000)), 500);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => { if (running && elapsed >= goal * 60) { setRunning(false); base.current = elapsed; toast("Focus session complete 🎉 — save it below"); if ("Notification" in window && Notification.permission === "granted") new Notification("Focus session complete", { body: "Time for a break." }); } }, [elapsed, goal, running]);
  const pause = () => { setRunning(false); base.current = elapsed; };
  const reset = () => { setRunning(false); base.current = 0; setElapsed(0); };
  const save = async () => {
    const minutes = Math.max(1, Math.round(elapsed / 60));
    const s = subjects.find((x) => x.id === subject);
    await createItem({ collection: "study_sessions", title: s ? s.title : "Study session", data: { date: todayKey(), minutes, subject_id: subject || null } });
    toast(`${minutes} min logged`); reset();
  };
  const left = Math.max(0, goal * 60 - elapsed);
  return (
    <Card title="Focus timer" icon={<Timer size={13} />}>
      <div className="flex flex-col items-center">
        <Ring value={pct(elapsed, goal * 60)} size={170} stroke={12}><div><div className="h-display text-4xl tabular-nums">{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</div><div className="text-xs text-white/50">{running ? "focus" : elapsed ? "paused" : "ready"}</div></div></Ring>
        <div className="mt-4 flex gap-2">
          {running ? <button className="btn-ghost" onClick={pause}><Pause size={15} />Pause</button> : <button className="btn-primary" onClick={() => setRunning(true)}><Play size={15} />{elapsed ? "Resume" : "Start"}</button>}
          <button className="btn-ghost" onClick={reset} aria-label="Reset"><RotateCcw size={15} /></button>
          <button className="btn-ghost" disabled={elapsed < 60} onClick={save}><Square size={14} />Save</button>
        </div>
        <div className="mt-4 grid w-full grid-cols-2 gap-2">
          <select className="input" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject"><option value="">General</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
          <select className="input" value={goal} onChange={(e) => setGoal(Number(e.target.value))} aria-label="Length" disabled={running}>{[15, 25, 45, 50, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
        </div>
      </div>
    </Card>
  );
}

function Timetable() {
  const events = useCollection("events", null);
  const classes = events.filter((e) => e.data.category === "university" && e.data.repeat === "weekly");
  const [f, setF] = useState({ title: "", day: 1, time: "08:30", end: "10:00", location: "" });
  const add = async () => {
    if (!f.title.trim()) return;
    let d = todayKey(); while (weekday(d) !== f.day) d = addDays(d, 1);
    await createItem({ collection: "events", title: f.title.trim(), data: { date: d, time: f.time, end: f.end, repeat: "weekly", category: "university", location: f.location, reminder: 10 } });
    setF({ ...f, title: "", location: "" }); toast("Class added to your weekly calendar");
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const l = classes.filter((c) => weekday(c.data.date) === d).sort((a, b) => a.data.time.localeCompare(b.data.time));
          if (!l.length && (d === 6 || d === 0)) return null;
          return <Card key={d} title={DAYS[d]}>{l.length ? l.map((c) => <div key={c.id} className="group mb-2 flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2"><div className="flex-1"><div className="text-sm font-semibold">{c.title}</div><div className="text-xs text-white/50">{fmtTime(c.data.time)}–{fmtTime(c.data.end)}{c.data.location ? ` · ${c.data.location}` : ""}</div></div><button className="text-xs text-white/30 opacity-0 group-hover:opacity-100 hover:text-rose-300" onClick={() => deleteItem(c.id)} aria-label="Delete class">✕</button></div>) : <p className="text-xs text-white/40">No classes</p>}</Card>;
        })}
      </div>
      <Card title="Add a class">
        <div className="space-y-3">
          <input className="input" placeholder="Course name" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Course name" />
          <select className="input" value={f.day} onChange={(e) => setF({ ...f, day: Number(e.target.value) })} aria-label="Day">{[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}</select>
          <div className="grid grid-cols-2 gap-2"><input type="time" className="input" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} aria-label="Start" /><input type="time" className="input" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} aria-label="End" /></div>
          <input className="input" placeholder="Room (optional)" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} aria-label="Room" />
          <button className="btn-primary w-full" disabled={!f.title.trim() || f.end <= f.time} onClick={add}><Plus size={15} />Add to timetable</button>
          <p className="text-xs text-white/40">Classes appear every week in My Week & Calendar.</p>
        </div>
      </Card>
    </div>
  );
}

export default function Studies() {
  const subjects = useCollection("subjects", null);
  const sessions = useCollection("study_sessions", null);
  const events = useCollection("events", null);
  const [tab, setTab] = useState<"subjects" | "timetable" | "focus">("subjects");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [planning, setPlanning] = useState<Item | null>(null);
  const today = todayKey();
  const week = sessions.filter((s) => s.data.date >= addDays(today, -6));
  const hours = Math.round(sum(week.map((s) => s.data.minutes ?? 0)) / 6) / 10;
  const todayClasses = occurrences(events.filter((e) => e.data.category === "university" || e.data.category === "study"), today, today);
  const bySubject = useMemo(() => subjects.map((s) => ({ s, m: sum(week.filter((w) => w.data.subject_id === s.id).map((w) => w.data.minutes)) })).filter((x) => x.m > 0), [subjects, week]);
  return (
    <div>
      <PageHeader title="Studies" tagline={<>{hours}h studied this week · <Link className="link" to="/exams">Exams, assignments & grades →</Link></>} actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} />Subject</button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Subjects" value={subjects.length} />
        <Stat label="This week" value={`${hours}h`} sub={`${week.length} sessions`} />
        <Stat label="Classes today" value={todayClasses.length} sub={todayClasses[0] ? `${todayClasses[0].item.title} ${fmtTime(todayClasses[0].time)}` : "—"} />
        <Stat label="Next exam" value={(() => { const n = subjects.filter((s) => s.data.examDate >= today).sort((a, b) => a.data.examDate.localeCompare(b.data.examDate))[0]; return n ? `${diffDays(n.data.examDate, today)}d` : "—"; })()} sub="days left" />
      </div>
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ value: "subjects", label: "Subjects & chapters" }, { value: "timetable", label: "Timetable" }, { value: "focus", label: "Focus & sessions" }]} />
      {tab === "subjects" && (subjects.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{subjects.map((s) => <SubjectCard key={s.id} s={s} onEdit={() => setEditing(s)} onPlan={() => setPlanning(s)} />)}</div> :
        <Empty icon={<BookMarked />} title="Add your first subject" hint="Then add chapters — each one gets its own checkbox and revision counter." action={<button className="btn-primary" onClick={() => setAdding(true)}>Add subject</button>} />)}
      {tab === "timetable" && <Timetable />}
      {tab === "focus" && (
        <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <FocusTimer subjects={subjects} />
          <Card title="Study sessions">
            {bySubject.length > 0 && <div className="mb-4 space-y-2">{bySubject.map(({ s, m }) => <div key={s.id}><div className="mb-1 flex justify-between text-xs"><span>{s.title}</span><span className="text-white/50">{Math.round(m)} min</span></div><Bar thin value={pct(m, Math.max(...bySubject.map((x) => x.m)))} /></div>)}</div>}
            <div className="max-h-[420px] space-y-1 overflow-y-auto">{[...sessions].sort((a, b) => b.data.date.localeCompare(a.data.date)).slice(0, 40).map((s) => <div key={s.id} className="group flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-white/5"><span>{s.title}</span><span className="flex items-center gap-3 text-white/50">{s.data.minutes} min · {fmt(s.data.date, { day: "numeric", month: "short" })}<button className="opacity-0 group-hover:opacity-100 hover:text-rose-300" onClick={() => deleteItem(s.id)} aria-label="Delete session">✕</button></span></div>)}</div>
            {!sessions.length && <p className="text-sm text-white/50">Use the focus timer to log study time.</p>}
          </Card>
        </div>
      )}
      <ItemForm open={adding} onClose={() => setAdding(false)} collection="subjects" fields={SUBJECT_FIELDS} title="New subject" titleLabel="Subject" />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="subjects" fields={SUBJECT_FIELDS} item={editing} title="Edit subject" titleLabel="Subject" />
      <RevisionPlanner subject={planning} onClose={() => setPlanning(null)} />
    </div>
  );
}
