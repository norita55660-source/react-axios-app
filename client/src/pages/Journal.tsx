import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Eye, EyeOff, Lock, Search, Trash2 } from "lucide-react";
import { PageHeader, Card, Empty, cx, TagsInput } from "../components/ui";
import { useCollection, useLogs, useSettings, createItem, updateItem, deleteItem, setLog, updateSettings, type Item } from "../lib/store";
import { todayKey, addDays, fmt, relDay, monthKey, range, startOfWeek, fromKey } from "../lib/dates";

const MOODS = ["😞", "😕", "😐", "🙂", "🤩"];
const PROMPTS = [
  "What made you smile today?", "What drained your energy, and what gave it back?", "One thing you'd do differently tomorrow?",
  "What are you proud of this week?", "What is on your mind that you haven't said out loud?", "Who did you appreciate today?",
  "What would make tomorrow great?", "What did you learn about yourself today?",
];

type Draft = { body: string; gratitude: string[]; win: string; lesson: string; tags: string[] };
const blank: Draft = { body: "", gratitude: ["", "", ""], win: "", lesson: "", tags: [] };

function Editor({ day, entry }: { day: string; entry?: Item }) {
  const logs = useLogs();
  const mood = logs.get(`mood|${day}`);
  const [d, setD] = useState<Draft>(blank);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<number | undefined>(undefined);
  const entryRef = useRef(entry);
  entryRef.current = entry;
  useEffect(() => {
    setD(entry ? { body: entry.data.body ?? "", gratitude: [0, 1, 2].map((i) => entry.data.gratitude?.[i] ?? ""), win: entry.data.win ?? "", lesson: entry.data.lesson ?? "", tags: entry.data.tags ?? [] } : blank);
    setState("idle");
  }, [day, entry?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = async (next: Draft) => {
    const empty = !next.body.trim() && !next.win.trim() && !next.lesson.trim() && next.gratitude.every((g) => !g.trim());
    const data = { date: day, ...next, gratitude: next.gratitude };
    const words = next.body.trim().split(/\s+/).filter(Boolean).length;
    setState("saving");
    if (entryRef.current) await updateItem(entryRef.current.id, { data: { ...data, words } });
    else if (!empty) await createItem({ collection: "journal", title: fmt(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), data: { ...data, words } });
    setState("saved");
  };
  const change = (p: Partial<Draft>) => {
    const next = { ...d, ...p }; setD(next); setState("idle");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => persist(next), 700);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const prompt = PROMPTS[fromKey(day).getDate() % PROMPTS.length];

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="label">How do you feel?</div>
          <div className="flex gap-1.5">{MOODS.map((e, i) => <button key={e} aria-label={`Mood ${i + 1} of 5`} aria-pressed={mood === i + 1} onClick={() => setLog("mood", day, mood === i + 1 ? null : i + 1)} className={cx("grid h-11 w-11 place-items-center rounded-2xl text-2xl transition", mood === i + 1 ? "scale-110 bg-white/15 shadow-glow" : "opacity-50 hover:opacity-100")}>{e}</button>)}</div>
        </div>
      </Card>
      <Card title="Dear diary" action={<span className="text-xs text-white/40" aria-live="polite">{state === "saving" ? "Saving…" : state === "saved" ? "Saved" : ""}</span>}>
        <p className="mb-2 text-sm italic text-accent-soft">{prompt}</p>
        <textarea className="input min-h-[220px] resize-y leading-relaxed" placeholder="Write freely…" value={d.body} onChange={(e) => change({ body: e.target.value })} aria-label="Journal entry" />
        <div className="mt-1 text-right text-[11px] text-white/40">{d.body.trim().split(/\s+/).filter(Boolean).length} words</div>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="3 things I'm grateful for">
          <div className="space-y-2">{d.gratitude.map((g, i) => <input key={i} className="input" placeholder={`${i + 1}.`} value={g} onChange={(e) => { const gr = [...d.gratitude]; gr[i] = e.target.value; change({ gratitude: gr }); }} />)}</div>
        </Card>
        <Card title="Reflection">
          <label className="label mb-1 block">Today's win</label>
          <input className="input mb-3" value={d.win} onChange={(e) => change({ win: e.target.value })} />
          <label className="label mb-1 block">Lesson learned</label>
          <input className="input mb-3" value={d.lesson} onChange={(e) => change({ lesson: e.target.value })} />
          <label className="label mb-1 block">Tags</label>
          <TagsInput value={d.tags} onChange={(tags) => change({ tags })} placeholder="e.g. family, uni" />
        </Card>
      </div>
      {entry && <div className="text-right"><button className="btn-ghost text-rose-200" onClick={() => deleteItem(entry.id)}><Trash2 size={14} />Delete this entry</button></div>}
    </div>
  );
}

export default function Journal() {
  const entries = useCollection("journal", null);
  const logs = useLogs();
  const settings = useSettings();
  const priv = settings.journalPrivate === true;
  const [revealed, setRevealed] = useState(!priv);
  const [day, setDay] = useState(todayKey());
  const [q, setQ] = useState("");
  const byDay = useMemo(() => new Map(entries.map((e) => [e.data.date as string, e])), [entries]);
  const sorted = useMemo(() => [...entries].sort((a, b) => String(b.data.date).localeCompare(String(a.data.date))), [entries]);
  const found = q ? sorted.filter((e) => `${e.data.body} ${e.data.win} ${e.data.lesson} ${(e.data.gratitude ?? []).join(" ")} ${(e.data.tags ?? []).join(" ")}`.toLowerCase().includes(q.toLowerCase())) : [];
  const week = range(startOfWeek(day, settings.weekStart ?? 1), 7);
  const m = monthKey(todayKey());
  const thisMonth = entries.filter((e) => String(e.data.date).startsWith(m)).length;
  let run = 0; for (let k = byDay.has(todayKey()) ? todayKey() : addDays(todayKey(), -1); byDay.has(k); k = addDays(k, -1)) run++;
  const words = entries.reduce((a, e) => a + (e.data.words ?? 0), 0);

  return (
    <div>
      <PageHeader eyebrow="Journal" title="One page a day" tagline="Autosaves as you type."
        actions={<button className="btn-ghost" onClick={() => { updateSettings({ journalPrivate: !priv }); setRevealed(priv); }} title="Blur entries until you tap to reveal">{priv ? <Lock size={15} /> : <Eye size={15} />}{priv ? "Private mode on" : "Private mode off"}</button>} />
      <div className="mb-5 grid grid-cols-3 gap-3">
        <div className="glass p-4 text-center"><div className="text-2xl font-bold">{entries.length}</div><div className="text-xs text-white/50">entries</div></div>
        <div className="glass p-4 text-center"><div className="text-2xl font-bold">{run}</div><div className="text-xs text-white/50">day streak</div></div>
        <div className="glass p-4 text-center"><div className="text-2xl font-bold">{thisMonth}</div><div className="text-xs text-white/50">this month · {words} words total</div></div>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div>
          <div className="mb-4 flex items-center gap-2">
            <button className="btn-icon border border-white/15" aria-label="Previous week" onClick={() => setDay(addDays(day, -7))}><ChevronLeft size={16} /></button>
            <div className="grid flex-1 grid-cols-7 gap-1.5">
              {week.map((k) => { const md = logs.get(`mood|${k}`); return (
                <button key={k} onClick={() => setDay(k)} disabled={k > todayKey()} className={cx("rounded-2xl border px-1 py-2 text-center transition disabled:opacity-30", k === day ? "border-accent bg-accent/25" : "border-white/10 bg-white/5 hover:bg-white/10")}>
                  <div className="text-[10px] uppercase text-white/50">{fmt(k, { weekday: "short" })}</div>
                  <div className="font-bold">{fromKey(k).getDate()}</div>
                  <div className="h-4 text-xs">{md ? MOODS[md - 1] : byDay.has(k) ? "•" : ""}</div>
                </button>); })}
            </div>
            <button className="btn-icon border border-white/15" aria-label="Next week" disabled={addDays(day, 7) > todayKey() && week.includes(todayKey())} onClick={() => setDay(addDays(day, 7) > todayKey() ? todayKey() : addDays(day, 7))}><ChevronRight size={16} /></button>
          </div>
          <h2 className="h-display mb-3 text-2xl">{relDay(day)} <span className="text-base text-white/40">{fmt(day, { day: "numeric", month: "long", year: "numeric" })}</span></h2>
          <div className={cx("relative", priv && !revealed && "select-none")}>
            <div className={cx(priv && !revealed && "pointer-events-none blur-md")}><Editor day={day} entry={byDay.get(day)} /></div>
            {priv && !revealed && <button className="absolute inset-0 grid place-items-center" onClick={() => setRevealed(true)}><span className="btn-primary"><Eye size={15} />Tap to reveal</span></button>}
          </div>
        </div>
        <aside className="space-y-3">
          <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" /><input className="input pl-9" placeholder="Search entries" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search journal" /></div>
          {priv && revealed && <button className="btn-ghost w-full" onClick={() => setRevealed(false)}><EyeOff size={14} />Hide again</button>}
          <Card title={q ? `${found.length} found` : "Past entries"} pad>
            {(q ? found : sorted).length ? (
              <div className={cx("max-h-[60vh] space-y-1 overflow-y-auto", priv && !revealed && "blur-sm")}>
                {(q ? found : sorted).slice(0, 60).map((e) => (
                  <button key={e.id} onClick={() => setDay(e.data.date)} className={cx("w-full rounded-xl px-3 py-2 text-left transition hover:bg-white/10", e.data.date === day && "bg-white/10")}>
                    <div className="flex items-center justify-between text-xs text-white/50"><span>{fmt(e.data.date, { day: "numeric", month: "short", year: "numeric" })}</span><span>{logs.get(`mood|${e.data.date}`) ? MOODS[logs.get(`mood|${e.data.date}`)! - 1] : ""}</span></div>
                    <div className="line-clamp-2 text-sm">{e.data.body || e.data.win || e.data.gratitude?.find(Boolean) || "—"}</div>
                  </button>
                ))}
              </div>
            ) : <Empty icon={<BookOpen />} title={q ? "No matches" : "No entries yet"} hint={q ? undefined : "Start writing — it saves automatically."} />}
          </Card>
        </aside>
      </div>
    </div>
  );
}
