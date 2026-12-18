import { useEffect, useMemo, useState } from "react";
import { Wand2, Sparkles, X, CalendarDays, ListChecks, Repeat, StickyNote, Mic, Dumbbell } from "lucide-react";
import { parseQuick, type Parsed } from "../lib/parse";
import { createItems, toast, type NewItem } from "../lib/store";
import { api } from "../lib/api";
import { fmtTime, relDay, todayKey, fmt } from "../lib/dates";
import { CATEGORIES, catColor } from "../lib/recur";
import { Modal, Spinner, cx } from "./ui";

export type Draft = Omit<Parsed, "kind"> & { kind: "event" | "task" | "workout" | "habit" | "note"; priority?: string | null; duration?: number | null };

export function toNewItem(d: Draft): NewItem {
  if (d.kind === "event") return { collection: "events", title: d.title, data: { date: d.date ?? todayKey(), time: d.time, end: d.end, repeat: d.repeat, category: d.category, reminder: 10 } };
  if (d.kind === "workout") return { collection: "workouts", title: d.title, data: { date: d.date ?? todayKey(), time: d.time ?? null, type: "strength", duration: d.duration ?? null, category: "sport" } };
  if (d.kind === "habit") return { collection: "habits", title: d.title, data: { category: d.category, reminder: d.time ?? null } };
  if (d.kind === "note") return { collection: "notes", title: d.title, data: { folder: "Brain dump" } };
  return { collection: "tasks", title: d.title, data: { due: d.date, priority: d.priority ?? null, category: d.category } };
}

const KIND_ICON = { event: CalendarDays, task: ListChecks, workout: Dumbbell, habit: Repeat, note: StickyNote };

export function DraftChip({ d, onRemove, onKind }: { d: Draft; onRemove?: () => void; onKind?: (k: Draft["kind"]) => void }) {
  const Icon = KIND_ICON[d.kind];
  return (
    <div className="glass-inset flex items-center gap-3 px-3 py-2">
      <span className="h-8 w-1 rounded-full" style={{ background: catColor(d.category) }} />
      <Icon size={16} className="text-white/60" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{d.title}</div>
        <div className="text-xs text-white/50">
          {d.date ? relDay(d.date) : d.kind === "task" ? "No date" : ""}{d.time ? ` · ${fmtTime(d.time)}${d.end ? `–${fmtTime(d.end)}` : ""}` : ""}{d.repeat !== "none" ? ` · repeats ${d.repeat}` : ""} · {CATEGORIES[d.category]?.label ?? d.category}
        </div>
      </div>
      {onKind && (
        <select aria-label="Type" className="rounded-lg bg-white/10 px-2 py-1 text-xs" value={d.kind} onChange={(e) => onKind(e.target.value as Draft["kind"])}>
          <option value="event">Event</option><option value="task">Task</option><option value="workout">Workout</option><option value="habit">Habit</option><option value="note">Note</option>
        </select>
      )}
      {onRemove && <button className="btn-icon h-7 w-7" aria-label="Remove" onClick={onRemove}><X size={14} /></button>}
    </div>
  );
}

function useDictation(onText: (t: string) => void) {
  const SR = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const [on, setOn] = useState(false);
  if (!SR) return null;
  return { on, start: () => {
    const r = new SR(); r.lang = navigator.language; r.interimResults = false;
    r.onresult = (e: any) => onText(e.results[0][0].transcript); r.onend = () => setOn(false); r.onerror = () => setOn(false);
    setOn(true); r.start();
  } };
}

/** "Pilates thu 12pm" → planned. Natural-language parsing runs locally (English + French). */
export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => (text.trim() ? parseQuick(text) : []), [text]);
  const dict = useDictation((t) => setText((x) => `${x} ${t}`.trim()));
  const add = async () => {
    if (!parsed.length) return;
    await createItems(parsed.map((p) => toNewItem(p)));
    toast(parsed.length > 1 ? `${parsed.length} items planned` : parsed[0].kind === "event" ? `Planned for ${relDay(parsed[0].date!)}` : "Task added");
    setText(""); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Quick add" footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!parsed.length} onClick={add}>Add</button></>}>
      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="relative">
        <input autoFocus className="input pr-12 text-lg shadow-glow" placeholder="Pilates thu 12pm" value={text} onChange={(e) => setText(e.target.value)} aria-label="Describe what to plan" />
        {dict && <button type="button" onClick={dict.start} className={cx("btn-icon absolute right-1.5 top-1/2 -translate-y-1/2", dict.on && "text-accent animate-pulse")} aria-label="Dictate"><Mic size={17} /></button>}
      </form>
      <p className="mt-2 text-xs text-white/45">Try “dentist tuesday 4pm”, “walk every day 6pm”, “gym mon and wed 7am”, “call mom”, “rendu projet vendredi”.</p>
      <div className="mt-4 space-y-2">{parsed.map((p, i) => <DraftChip key={i} d={p} />)}</div>
    </Modal>
  );
}

/** "Clear your head": one thought per line, sorted into events / tasks / habits / notes. Uses Claude when the server has a key, otherwise the local parser. */
export function BrainDump({ compact }: { compact?: boolean }) {
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<boolean | null>(null);
  useEffect(() => { api<{ configured: boolean }>("/ai/status").then((r) => setAi(r.configured)).catch(() => setAi(false)); }, []);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const sort = async () => {
    if (!lines.length) return;
    setBusy(true);
    try {
      if (ai) {
        const today = todayKey();
        const { items } = await api<{ items: Draft[] }>("/ai/sort", { body: { text: lines.join("\n"), today, weekday: fmt(today, { weekday: "long" }), mode: "sort" } });
        setDrafts(items.map((d) => ({ ...d, repeat: d.repeat ?? "none" })));
      } else setDrafts(lines.flatMap((l) => parseQuick(l)));
    } catch (e) {
      toast(`${e instanceof Error ? e.message : "AI failed"} — used the local parser instead`, "error");
      setDrafts(lines.flatMap((l) => parseQuick(l)));
    } finally { setBusy(false); }
  };
  const commit = async () => {
    if (!drafts?.length) return;
    await createItems(drafts.map(toNewItem));
    toast(`${drafts.length} item${drafts.length > 1 ? "s" : ""} sorted into your planner ✨`);
    setDrafts(null); setText("");
  };
  return (
    <div>
      {!drafts ? (
        <>
          <textarea className={cx("input resize-none border-accent/40 bg-black/30 font-medium shadow-glow", compact ? "min-h-[96px]" : "min-h-[140px]")} placeholder={"walk Lily w/ Andrea\nxmas shopping sunday 9am\ncall Mom sat 10am\nwalk every day 6pm"} value={text} onChange={(e) => setText(e.target.value)} aria-label="Brain dump, one thought per line" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-white/45">{ai ? <><Sparkles size={11} className="inline" /> Sorted by AI</> : ai === false ? "Sorted locally (AI not configured)" : ""}</span>
            <button className="btn-primary" disabled={!lines.length || busy} onClick={sort}>{busy ? <Spinner className="h-4 w-4 text-white" /> : <Wand2 size={15} />}Sort it</button>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-2">{drafts.map((d, i) => <DraftChip key={i} d={d} onRemove={() => setDrafts(drafts.filter((_, j) => j !== i))} onKind={(k) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, kind: k } : x)))} />)}</div>
          <div className="mt-3 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setDrafts(null)}>Back</button><button className="btn-primary" disabled={!drafts.length} onClick={commit}>Add {drafts.length} to planner</button></div>
        </>
      )}
    </div>
  );
}
