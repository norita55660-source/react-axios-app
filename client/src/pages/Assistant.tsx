import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bot, Check, Mic, MicOff, MessageSquarePlus, Send, Sparkles, Square, Trash2, Undo2, Wand2 } from "lucide-react";
import { PageHeader, Card, Spinner, cx, Empty } from "../components/ui";
import { useCollection, createItem, createItems, deleteItem, updateItem, toast, type Item } from "../lib/store";
import { api, IS_ARTIFACT } from "../lib/api";
import { todayKey, fmt } from "../lib/dates";
import { DraftChip, toNewItem, type Draft } from "../components/QuickAdd";

const SUGGESTIONS = [
  "Add gym tomorrow at 18:00 and buy groceries",
  "What should I focus on today?",
  "Make me a revision plan for my next exam.",
  "How consistent have my habits been this week?",
  "Help me break my biggest goal into weekly steps.",
  "I feel overwhelmed — help me prioritise my tasks.",
];

/** Tiny, safe markdown: paragraphs, bullet/numbered lists, **bold**, `code`. No HTML injection. */
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") && p.endsWith("`") ? <code key={i} className="rounded bg-white/10 px-1">{p.slice(1, -1)}</code> : p);
}
function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []; let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => { if (list) { const L = list.ordered ? "ol" : "ul"; blocks.push(<L key={blocks.length} className={cx("my-1 space-y-0.5 pl-5", list.ordered ? "list-decimal" : "list-disc")}>{list.items.map((t, i) => <li key={i}>{inline(t)}</li>)}</L>); list = null; } };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const b = line.match(/^\s*[-*•]\s+(.*)/); const n = line.match(/^\s*\d+[.)]\s+(.*)/);
    if (b || n) { const ordered = !!n; if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; } list.items.push((b ?? n)![1]); continue; }
    flush();
    if (!line.trim()) continue;
    const h = line.match(/^#{1,4}\s+(.*)/);
    blocks.push(h ? <p key={blocks.length} className="mt-2 font-semibold text-accent-soft">{inline(h[1])}</p> : <p key={blocks.length} className="my-1">{inline(line)}</p>);
  }
  flush();
  return <div className="text-sm leading-relaxed">{blocks}</div>;
}

async function streamChat(messages: { role: string; content: string }[], onText: (t: string) => void, signal: AbortSignal, added: string[] | null) {
  const today = todayKey();
  if (IS_ARTIFACT) { const { artifactChat } = await import("../lib/artifactBackend"); return artifactChat(messages, onText, signal, today); }
  const res = await fetch("/api/ai/chat", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ today, weekday: fmt(today, { weekday: "long" }), messages, added }), signal });
  if (!res.ok || !res.body) { let m = res.statusText; try { m = (await res.json()).error ?? m; } catch { /* */ } throw new Error(m); }
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = chunk.split("\n").find((l) => l.startsWith("data: ")); if (!line) continue;
      const ev = JSON.parse(line.slice(6)) as { text?: string; done?: boolean; error?: string };
      if (ev.error) throw new Error(ev.error);
      if (ev.text) onText(ev.text);
    }
  }
}

type Added = { id: string; title: string; collection: string; when?: string | null };
const KIND_LABEL: Record<string, string> = { tasks: "Task", events: "Event", workouts: "Workout", habits: "Habit", notes: "Note" };

/** Items the user explicitly asked for in this message, added to the planner straight away. */
async function autoAdd(text: string, signal: AbortSignal): Promise<Added[]> {
  const today = todayKey();
  const { items } = await api<{ items: Draft[] }>("/ai/sort", { body: { text, today, weekday: fmt(today, { weekday: "long" }), mode: "act" }, signal });
  if (!items.length || signal.aborted) return [];
  const created = await createItems(items.map((d) => toNewItem({ ...d, repeat: d.repeat ?? "none" })));
  return created.map((it) => ({ id: it.id, title: it.title, collection: it.collection, when: [it.data.date ?? it.data.due, it.data.time].filter(Boolean).join(" ") || null }));
}

function AddedList({ msg }: { msg: Item }) {
  const added = (msg.data.added ?? []) as Added[];
  if (!added.length) return null;
  const undo = async () => {
    for (const a of added) await deleteItem(a.id, { undo: false });
    await updateItem(msg.id, { data: { added: [] } });
    toast("Removed from your planner");
  };
  return (
    <div className="mt-2 rounded-2xl border border-emerald-300/25 bg-emerald-400/10 p-2.5 text-xs">
      <div className="mb-1 flex items-center justify-between gap-2"><span className="font-semibold text-emerald-200"><Check size={12} className="inline" /> Added to your planner</span><button className="flex items-center gap-1 text-white/60 hover:text-white" onClick={undo}><Undo2 size={12} />Undo</button></div>
      <ul className="space-y-0.5">{added.map((a) => <li key={a.id}>{a.title} <span className="text-white/45">· {KIND_LABEL[a.collection] ?? a.collection}{a.when ? ` · ${a.when}` : ""}</span></li>)}</ul>
    </div>
  );
}

const SPEECH_LANGS = [["ar-MA", "Darija"], ["fr-FR", "Français"], ["en-US", "English"]] as const;
type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const SpeechCtor = (): (new () => Recognition) | null => { const w = window as unknown as Record<string, unknown>; return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => Recognition) | null; };

/** Talk instead of typing: the browser turns speech into text in the message box. */
function MicButton({ onText, disabled }: { onText: (t: string) => void; disabled?: boolean }) {
  const [on, setOn] = useState(false);
  const [lang, setLang] = useState<string>(() => { try { return localStorage.getItem("lifeos.speechLang") ?? "ar-MA"; } catch { return "ar-MA"; } });
  const rec = useRef<Recognition | null>(null);
  const Ctor = SpeechCtor();
  if (!Ctor) return null;
  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new Ctor(); r.lang = lang; r.interimResults = true; r.continuous = false;
    r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(" "));
    r.onend = () => setOn(false);
    r.onerror = (e) => { setOn(false); if (e.error === "not-allowed") toast("Allow the microphone for this site to talk to the assistant", "error"); };
    rec.current = r; setOn(true); r.start();
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" className={cx("btn-ghost h-11", on && "animate-pulse border-rose-300/60 bg-rose-400/20")} onClick={toggle} disabled={disabled} aria-label={on ? "Stop listening" : "Talk"}>{on ? <MicOff size={15} /> : <Mic size={15} />}</button>
      <select className="bg-transparent text-[10px] text-white/50" value={lang} aria-label="Speech language" onChange={(e) => { setLang(e.target.value); try { localStorage.setItem("lifeos.speechLang", e.target.value); } catch { /* */ } }}>{SPEECH_LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </div>
  );
}

function PlanMyDay() {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const today = todayKey();
      const { items } = await api<{ items: Draft[] }>("/ai/sort", { body: { text: `Plan my day today (${today}). Use my open tasks, events, habits, exams and goals. Propose time blocks for today only, without duplicating events that already exist.${note.trim() ? `\nExtra context from me: ${note.trim()}` : ""}`, today, weekday: fmt(today, { weekday: "long" }), mode: "plan" } });
      setDrafts(items.map((d) => ({ ...d, repeat: d.repeat ?? "none" })));
    } catch (e) { toast(e instanceof Error ? e.message : "AI failed", "error"); } finally { setBusy(false); }
  };
  return (
    <Card title="Plan my day" icon={<Wand2 size={13} />}>
      {!drafts ? (
        <>
          <p className="mb-2 text-sm text-white/60">The assistant reads your planner and proposes time blocks. Nothing is added until you confirm.</p>
          <textarea className="input min-h-[70px]" placeholder="Optional: “gym after class, I'm tired, finish the report”" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Extra context" />
          <button className="btn-primary mt-3 w-full" disabled={busy} onClick={run}>{busy ? <Spinner className="h-4 w-4 text-white" /> : <Sparkles size={15} />}Propose a plan</button>
        </>
      ) : (
        <>
          {drafts.length ? <div className="space-y-2">{drafts.map((d, i) => <DraftChip key={i} d={d} onRemove={() => setDrafts(drafts.filter((_, j) => j !== i))} onKind={(k) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, kind: k } : x)))} />)}</div> : <p className="text-sm text-white/60">No suggestions — your day already looks planned.</p>}
          <div className="mt-3 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setDrafts(null)}>Back</button><button className="btn-primary" disabled={!drafts.length} onClick={async () => { await createItems(drafts.map(toNewItem)); toast(`Added ${drafts.length} item(s) to your planner`); setDrafts(null); setNote(""); }}>Add to planner</button></div>
        </>
      )}
    </Card>
  );
}

export default function Assistant() {
  const all = useCollection("ai_messages", null);
  const [status, setStatus] = useState<{ configured: boolean; model: string | null; provider?: string | null } | null>(null);
  const threads = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const x of [...all].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.position - b.position)) { const t = x.data.thread ?? "default"; m.set(t, [...(m.get(t) ?? []), x]); }
    return [...m.entries()].sort((a, b) => b[1][b[1].length - 1].created_at.localeCompare(a[1][a[1].length - 1].created_at));
  }, [all]);
  const [thread, setThread] = useState<string | null>(null);
  const active = thread ?? threads[0]?.[0] ?? null;
  const msgs = threads.find(([t]) => t === active)?.[1] ?? [];
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { api<{ configured: boolean; model: string | null; provider?: string | null }>("/ai/status").then(setStatus).catch(() => setStatus({ configured: false, model: null })); }, []);
  const aiName = IS_ARTIFACT || status?.provider !== "gemini" ? "Claude" : "Gemini";
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, streaming]);

  const send = async (text: string) => {
    const content = text.trim(); if (!content || streaming !== null) return;
    const t = active ?? crypto.randomUUID();
    setThread(t); setInput(""); setStreaming("");
    const history = [...msgs.map((m) => ({ role: m.data.role as string, content: m.data.content as string })), { role: "user", content }].slice(-40);
    while (history.length && history[0].role !== "user") history.shift();
    const userSaved = createItem({ collection: "ai_messages", title: content.slice(0, 80), data: { role: "user", content, thread: t } });
    const ctrl = new AbortController(); abort.current = ctrl;
    // Never spin forever: give up after 70 s (Stop cancels at once).
    const limit = setTimeout(() => ctrl.abort(new DOMException("timeout", "TimeoutError")), 70_000);
    let out = "";
    // First add whatever the message explicitly asks for, then tell the AI exactly what was added
    // (or that adding failed), so its reply never claims something that isn't in the planner.
    const adding = autoAdd(content, ctrl.signal).catch((e) => {
      if (!ctrl.signal.aborted) toast(`Couldn't add to your planner: ${e instanceof Error ? e.message : "AI failed"}`, "error");
      return [] as Added[];
    });
    try {
      const done = await adding;
      const report = done.map((a) => `${KIND_LABEL[a.collection] ?? a.collection}: ${a.title}${a.when ? ` (${a.when})` : ""}`);
      await streamChat(history, (s) => { out += s; setStreaming(out); }, ctrl.signal, report);
    } catch (e) {
      if (ctrl.signal.reason instanceof DOMException && ctrl.signal.reason.name === "TimeoutError") toast("The AI took too long. Try again in a minute.", "error");
      else if ((e as Error).name !== "AbortError") toast(e instanceof Error ? e.message : "AI failed", "error");
    } finally {
      clearTimeout(limit);
      await userSaved;
      const added = await adding;
      if (added.length) toast(`Added ${added.length} item(s) to your planner`);
      if (out.trim() || added.length) await createItem({ collection: "ai_messages", title: (out || "Added to planner").slice(0, 80), data: { role: "assistant", content: out || "Done.", thread: t, added } });
      setStreaming(null); abort.current = null;
    }
  };
  const newChat = () => { setThread(crypto.randomUUID()); setInput(""); };
  const deleteThread = async (t: string) => { for (const m of threads.find(([x]) => x === t)?.[1] ?? []) await deleteItem(m.id, { undo: false }); if (t === active) setThread(null); };

  if (status && !status.configured) return (
    <div>
      <PageHeader eyebrow="AI Assistant" title="Plan smarter with AI" />
      <Empty icon={<Bot />} title="The AI assistant isn't connected yet" hint={IS_ARTIFACT ? "Claude isn't available in this view. Open the link on claude.ai or in the Claude app while signed in, and allow Claude when the page asks." : <>The assistant runs on the server so your API key stays private. Add <code className="rounded bg-white/10 px-1">GEMINI_API_KEY</code> (free tier) or <code className="rounded bg-white/10 px-1">ANTHROPIC_API_KEY</code> to the server environment and redeploy. Everything else in My Life OS works without it — the brain dump uses the built-in parser.</>} />
    </div>
  );
  const shown = msgs;
  return (
    <div>
      <PageHeader eyebrow="AI Assistant" title={`Plan smarter with ${aiName}`} tagline="Talk or type. It reads your planner to answer, and adds what you ask for (tasks, events, habits, notes) by itself. Conversations are saved to your account." />
      <div className="grid gap-5 xl:grid-cols-[220px_1fr_320px]">
        <aside className="hidden space-y-2 xl:block">
          <button className="btn-primary w-full" onClick={newChat}><MessageSquarePlus size={15} />New chat</button>
          {threads.map(([t, m]) => (
            <div key={t} className={cx("group flex items-center gap-1 rounded-xl px-3 py-2 text-sm transition hover:bg-white/10", t === active && "bg-white/10")}>
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => setThread(t)}>{m[0].title}</button>
              <button className="opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Delete conversation" onClick={() => deleteThread(t)}><Trash2 size={13} className="text-white/50" /></button>
            </div>
          ))}
        </aside>
        <div className="glass flex min-h-[60vh] min-w-0 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 xl:hidden">
            <select className="max-w-[60%] truncate bg-transparent text-sm" value={active ?? ""} onChange={(e) => setThread(e.target.value)} aria-label="Conversation">{threads.map(([t, m]) => <option key={t} value={t}>{m[0].title}</option>)}{active && !threads.some(([t]) => t === active) && <option value={active}>New chat</option>}</select>
            <button className="btn-ghost py-1 text-xs" onClick={newChat}><MessageSquarePlus size={14} />New</button>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {!status && <div className="grid h-full place-items-center"><Spinner /></div>}
            {status && !shown.length && streaming === null && (
              <div className="grid h-full place-items-center text-center">
                <div><div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-accent to-accent-2 shadow-glow"><Bot /></div><p className="h-display text-2xl">How can I help today?</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">{SUGGESTIONS.map((s) => <button key={s} className="chip text-xs" onClick={() => send(s)}>{s}</button>)}</div></div>
              </div>
            )}
            {shown.map((m) => (
              <div key={m.id} className={cx("flex", m.data.role === "user" ? "justify-end" : "justify-start")}>
                <div className={cx("min-w-0 max-w-[85%] rounded-3xl px-4 py-3 [overflow-wrap:anywhere]", m.data.role === "user" ? "bg-gradient-to-br from-accent/80 to-accent-2/80 text-white" : "glass-inset")}>{m.data.role === "user" ? <p className="whitespace-pre-wrap text-sm">{m.data.content}</p> : <><Markdown text={m.data.content} /><AddedList msg={m} /></>}</div>
              </div>
            ))}
            {streaming !== null && <div className="flex"><div className="glass-inset min-w-0 max-w-[85%] rounded-3xl px-4 py-3 [overflow-wrap:anywhere]">{streaming ? <Markdown text={streaming} /> : <Spinner className="h-4 w-4" />}</div></div>}
            <div ref={end} />
          </div>
          <form className="flex items-end gap-2 border-t border-white/10 p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <textarea className="input max-h-40 min-h-[44px] min-w-0 flex-1 resize-none [overflow-wrap:anywhere]" rows={1} placeholder="Ask, or say what to add: “zid sport ghedda 18h”…" value={input} disabled={!status} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} aria-label="Message" />
            <MicButton disabled={!status || streaming !== null} onText={setInput} />
            {streaming !== null ? <button type="button" className="btn-ghost h-11" onClick={() => abort.current?.abort()} aria-label="Stop"><Square size={15} /></button>
              : <button className="btn-primary h-11" disabled={!input.trim() || !status} aria-label="Send"><Send size={15} /></button>}
          </form>
        </div>
        <div className="space-y-5">
          <PlanMyDay />
          <Card title="Privacy"><p className="text-xs leading-relaxed text-white/55">{IS_ARTIFACT ? "Your messages and a summary of your planner are sent to Claude through your own Claude account." : status?.provider === "gemini" ? "Your messages and a summary of your planner are sent to Google's Gemini API through this app's server. On Gemini's free tier, Google may use this content to improve its products, so avoid very private details. The API key never reaches your browser." : "Your messages and a summary of your planner are sent to Anthropic's API through this app's server to generate answers. The API key never reaches your browser."} {status?.model && <>Model: <code>{status.model}</code>.</>}</p></Card>
        </div>
      </div>
    </div>
  );
}
