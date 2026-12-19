import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AudioLines, Bot, Check, ImagePlus, Volume2, VolumeX, Mic, MicOff, MessageSquarePlus, Send, Sparkles, Square, Trash2, Undo2, Wand2, X } from "lucide-react";
import { PageHeader, Card, Spinner, cx, Empty } from "../components/ui";
import { useCollection, createItem, createItems, deleteItem, updateItem, toast, type Item } from "../lib/store";
import { api, IS_ARTIFACT, shrinkImage, uploadImage } from "../lib/api";
import { catalogText, toItems, labelOf, type Proposal } from "../lib/catalog";
import { canRecord, canSpeak, speak, startRecording, stopSpeaking, toWav, unlockSpeech, type Recording } from "../lib/voice";
import { todayKey, fmt } from "../lib/dates";
import { DraftChip, toNewItem, type Draft } from "../components/QuickAdd";

const SUGGESTIONS = [
  "Add gym tomorrow at 18:00 and buy groceries",
  "Add a trip to Istanbul in May, budget 8000, I already saved 2000",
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

async function streamChat(messages: { role: string; content: string }[], onText: (t: string) => void, signal: AbortSignal, added: string[] | null, voice = false) {
  const today = todayKey();
  if (IS_ARTIFACT) { const { artifactChat } = await import("../lib/artifactBackend"); return artifactChat(messages, onText, signal, today); }
  const res = await fetch("/api/ai/chat", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ today, weekday: fmt(today, { weekday: "long" }), messages, added, voice }), signal });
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

type Added = { id: string; title: string; collection: string; when?: string | null; image?: string | null };
const KIND_LABEL: Record<string, string> = { tasks: "Task", events: "Event", workouts: "Workout", habits: "Habit", notes: "Note" };

const blobToB64 = (b: Blob) => new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = ko; r.readAsDataURL(b); });

/**
 * Everything the user explicitly asked for in this message, filed straight away in the right place in the app
 * (tasks, calendar, gym, wishlist, travel, vision board, savings, finance, projects…), with their photos attached.
 */
async function autoAdd(text: string, signal: AbortSignal, photos: { file: File; url: string }[] = []): Promise<Added[]> {
  const today = todayKey();
  const weekday = fmt(today, { weekday: "long" });
  if (IS_ARTIFACT) {
    const { items } = await api<{ items: Draft[] }>("/ai/sort", { body: { text, today, weekday, mode: "act" }, signal });
    if (!items.length || signal.aborted) return [];
    const created = await createItems(items.map((d) => toNewItem({ ...d, repeat: d.repeat ?? "none" })));
    return created.map((it) => ({ id: it.id, title: it.title, collection: it.collection, when: [it.data.date ?? it.data.due, it.data.time].filter(Boolean).join(" ") || null }));
  }
  // Small copies for the AI to look at; the uploaded photos are what gets saved.
  const images = await Promise.all(photos.map(async (p) => { const b = await shrinkImage(p.file, 768, 0.8); return { mime: b.type === "image/png" || b.type === "image/webp" || b.type === "image/gif" ? b.type : "image/jpeg", data: await blobToB64(b) }; }));
  const { items } = await api<{ items: Proposal[] }>("/ai/organize", { body: { text, today, weekday, catalog: catalogText(), images }, signal });
  if (signal.aborted) return [];
  const { items: ready, skipped } = toItems(items, photos.map((p) => p.url));
  if (skipped.length) toast(`Couldn't place: ${skipped.join(", ")}`, "error");
  if (!ready.length) return [];
  const created = await createItems(ready);
  return created.map((it) => ({ id: it.id, title: it.title, collection: it.collection, when: [it.data.date ?? it.data.due ?? it.data.start ?? it.data.deadline, it.data.time].filter(Boolean).join(" ") || null, image: (Object.values(it.data).find((v) => typeof v === "string" && v.startsWith("/api/files/")) as string | undefined) ?? null }));
}

function AddedList({ msg }: { msg: Item }) {
  const added = (msg.data.added ?? []) as Added[];
  if (!added.length) return null;
  const undo = async () => {
    for (const a of [...added].reverse()) await deleteItem(a.id, { undo: false }); // sub-items first
    await updateItem(msg.id, { data: { added: [] } });
    toast("Removed from your planner");
  };
  return (
    <div className="mt-2 rounded-2xl border border-emerald-300/25 bg-emerald-400/10 p-2.5 text-xs">
      <div className="mb-1 flex items-center justify-between gap-2"><span className="font-semibold text-emerald-200"><Check size={12} className="inline" /> Added to your planner</span><button className="flex items-center gap-1 text-white/60 hover:text-white" onClick={undo}><Undo2 size={12} />Undo</button></div>
      <ul className="space-y-1">{added.map((a) => <li key={a.id} className="flex items-center gap-2">{a.image && <img src={a.image} alt="" className="h-7 w-7 shrink-0 rounded-md object-cover" />}<span className="min-w-0">{a.title} <span className="text-white/45">· {KIND_LABEL[a.collection] ?? labelOf(a.collection)}{a.when ? ` · ${a.when}` : ""}</span></span></li>)}</ul>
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

/**
 * Talk to the assistant: tap, speak, and it sends by itself when you pause. What you said is transcribed on the
 * server (Darija included), filed in the planner like a typed message, and the reply is read aloud.
 */
function VoiceButton({ onText, disabled }: { onText: (t: string) => void; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const [level, setLevel] = useState(0);
  const rec = useRef<Recording | null>(null);
  if (!canRecord()) return null;
  const go = async () => {
    if (state === "rec") { rec.current?.stop(); return; }
    if (state === "busy") return;
    stopSpeaking(); unlockSpeech();
    try { rec.current = await startRecording(setLevel); } catch { toast("Allow the microphone for this site to talk to the assistant", "error"); return; }
    setState("rec");
    const blob = await rec.current.done; rec.current = null;
    if (!blob) { setState("idle"); return; }
    setState("busy");
    try {
      const wav = await toWav(blob);
      if (wav.size < 8000) { setState("idle"); return; } // too short: nothing said
      const data = await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = ko; r.readAsDataURL(wav); });
      const { text } = await api<{ text: string }>("/ai/transcribe", { body: { mime: "audio/wav", data } });
      if (text.trim()) onText(text.trim()); else toast("I didn't hear anything, try again", "error");
    } catch (e) { toast(e instanceof Error ? e.message : "Couldn't understand the voice message", "error"); }
    setState("idle");
  };
  return (
    <button type="button" onClick={go} disabled={disabled && state === "idle"} aria-label={state === "rec" ? "Stop and send" : "Talk to the assistant"}
      className={cx("relative grid h-11 w-11 shrink-0 place-items-center rounded-full transition", state === "rec" ? "bg-rose-500 text-white" : "btn-ghost p-0")}
      style={state === "rec" ? { boxShadow: `0 0 0 ${4 + level * 14}px rgb(244 63 94 / .25)` } : undefined}>
      {state === "busy" ? <Spinner className="h-4 w-4" /> : state === "rec" ? <AudioLines size={18} /> : <Mic size={18} />}
    </button>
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
  // Photos attached to the next message: uploaded at once (shrunk), sent to the AI with the text.
  const [photos, setPhotos] = useState<{ key: string; file: File; url: string | null; preview: string }[]>([]);
  const pick = useRef<HTMLInputElement>(null);
  const addPhotos = (files: FileList | null) => {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, 8 - photos.length);
    for (const file of list) {
      const key = crypto.randomUUID(), preview = URL.createObjectURL(file);
      setPhotos((ps) => [...ps, { key, file, url: null, preview }]);
      uploadImage(file).then(({ url }) => setPhotos((ps) => ps.map((p) => (p.key === key ? { ...p, url } : p))))
        .catch((e) => { toast(e instanceof Error ? e.message : "Upload failed", "error"); setPhotos((ps) => ps.filter((p) => p.key !== key)); });
    }
  };
  const [streaming, setStreaming] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { api<{ configured: boolean; model: string | null; provider?: string | null }>("/ai/status").then(setStatus).catch(() => setStatus({ configured: false, model: null })); }, []);
  const aiName = IS_ARTIFACT || status?.provider !== "gemini" ? "Claude" : "Gemini";
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, streaming]);

  const [readAloud, setReadAloud] = useState(() => { try { return localStorage.getItem("lifeos.readAloud") === "1"; } catch { return false; } });
  const [speaking, setSpeaking] = useState(false);
  const toggleRead = () => { const v = !readAloud; setReadAloud(v); if (!v) { stopSpeaking(); setSpeaking(false); } else unlockSpeech(); try { localStorage.setItem("lifeos.readAloud", v ? "1" : "0"); } catch { /* */ } };
  const send = async (text: string, opts: { voice?: boolean } = {}) => {
    const photosNow = photos.filter((p) => p.url);
    if (photos.some((p) => !p.url)) { toast("Wait for the photos to finish uploading", "error"); return; }
    const typed = text.trim(); if ((!typed && !photosNow.length) || streaming !== null) return;
    const content = typed || "Add these photos where they belong.";
    const t = active ?? crypto.randomUUID();
    setThread(t); setInput(""); setPhotos([]); setStreaming("");
    const history = [...msgs.map((m) => ({ role: m.data.role as string, content: m.data.content as string })), { role: "user", content: photosNow.length ? `${content}\n[${photosNow.length} photo(s) attached]` : content }].slice(-40);
    while (history.length && history[0].role !== "user") history.shift();
    const userSaved = createItem({ collection: "ai_messages", title: content.slice(0, 80), data: { role: "user", content, thread: t, images: photosNow.map((p) => p.url) } });
    const ctrl = new AbortController(); abort.current = ctrl;
    // Never spin forever: give up after 70 s (Stop cancels at once).
    const limit = setTimeout(() => ctrl.abort(new DOMException("timeout", "TimeoutError")), 70_000);
    let out = "";
    // First add whatever the message explicitly asks for, then tell the AI exactly what was added
    // (or that adding failed), so its reply never claims something that isn't in the planner.
    const adding = autoAdd(content, ctrl.signal, photosNow as { file: File; url: string }[]).catch((e) => {
      if (!ctrl.signal.aborted) toast(`Couldn't add to your planner: ${e instanceof Error ? e.message : "AI failed"}`, "error");
      return [] as Added[];
    });
    try {
      const done = await adding;
      const report = done.map((a) => `${KIND_LABEL[a.collection] ?? labelOf(a.collection)}: ${a.title}${a.when ? ` (${a.when})` : ""}`);
      await streamChat(history, (s) => { out += s; setStreaming(out); }, ctrl.signal, report, !!opts.voice);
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
      const say = out.trim() || (added.length ? `${added.map((a) => a.title).join(", ")}.` : "");
      if ((opts.voice || readAloud) && say && canSpeak()) { setSpeaking(true); speak(say, () => setSpeaking(false)); }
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
      <PageHeader eyebrow="AI Assistant" title={`Plan smarter with ${aiName}`} tagline="Talk, type or send photos. It reads your planner to answer, and files what you ask for in the right place (tasks, calendar, gym, wishlist, travel, vision board, savings, projects…). Conversations are saved to your account." />
      <div className="grid gap-5 xl:grid-cols-[220px_1fr_320px]">
        <aside className="hidden space-y-2 xl:block">
          <button className="btn-primary w-full" onClick={newChat}><MessageSquarePlus size={15} />New chat</button>
          {canSpeak() && <button className={cx("btn-ghost w-full", readAloud && "border-accent/60 text-accent-soft")} onClick={toggleRead} aria-pressed={readAloud}>{readAloud ? <Volume2 size={15} /> : <VolumeX size={15} />}Read replies aloud</button>}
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
            <div className="flex gap-1.5">{canSpeak() && <button className={cx("btn-ghost py-1 text-xs", readAloud && "border-accent/60 text-accent-soft")} onClick={toggleRead} aria-pressed={readAloud} aria-label="Read replies aloud">{readAloud ? <Volume2 size={14} /> : <VolumeX size={14} />}{speaking ? "…" : ""}</button>}<button className="btn-ghost py-1 text-xs" onClick={newChat}><MessageSquarePlus size={14} />New</button></div>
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
                <div className={cx("min-w-0 max-w-[85%] rounded-3xl px-4 py-3 [overflow-wrap:anywhere]", m.data.role === "user" ? "bg-gradient-to-br from-accent/80 to-accent-2/80 text-white" : "glass-inset")}>{m.data.role === "user" ? <>{Array.isArray(m.data.images) && m.data.images.length > 0 && <div className="mb-2 flex flex-wrap gap-1.5">{(m.data.images as string[]).map((u) => <img key={u} src={u} alt="" className="h-20 w-20 rounded-xl object-cover" />)}</div>}<p className="whitespace-pre-wrap text-sm">{m.data.content}</p></> : <><Markdown text={m.data.content} /><AddedList msg={m} /></>}</div>
              </div>
            ))}
            {streaming !== null && <div className="flex"><div className="glass-inset min-w-0 max-w-[85%] rounded-3xl px-4 py-3 [overflow-wrap:anywhere]">{streaming ? <Markdown text={streaming} /> : <Spinner className="h-4 w-4" />}</div></div>}
            <div ref={end} />
          </div>
          {photos.length > 0 && (
            <div className="flex gap-2 overflow-x-auto border-t border-white/10 px-3 pt-3">
              {photos.map((p) => (
                <div key={p.key} className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl">
                  <img src={p.preview} alt="" className="h-full w-full object-cover" />
                  {!p.url && <div className="absolute inset-0 grid place-items-center bg-black/50"><Spinner className="h-4 w-4 text-white" /></div>}
                  <button type="button" aria-label="Remove photo" className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/70" onClick={() => setPhotos((ps) => ps.filter((x) => x.key !== p.key))}><X size={12} /></button>
                </div>
              ))}
            </div>
          )}
          <form className={cx("flex items-end gap-2 p-3", !photos.length && "border-t border-white/10")} onSubmit={(e) => { e.preventDefault(); send(input); }}>
            {!IS_ARTIFACT && <>
              <button type="button" className="btn-icon h-11 w-11 shrink-0" aria-label="Attach photos" disabled={!status || streaming !== null || photos.length >= 8} onClick={() => pick.current?.click()}><ImagePlus size={18} /></button>
              <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
            </>}
            <textarea className="input max-h-40 min-h-[44px] min-w-0 flex-1 resize-none [overflow-wrap:anywhere]" rows={1} placeholder="Ask, or say what to add (photos too)…" value={input} disabled={!status} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} aria-label="Message" />
            {IS_ARTIFACT || !canRecord() || status?.provider !== "gemini"
              ? <MicButton disabled={!status || streaming !== null} onText={setInput} />
              : <VoiceButton disabled={!status || streaming !== null} onText={(t) => send(t, { voice: true })} />}
            {streaming !== null ? <button type="button" className="btn-ghost h-11" onClick={() => abort.current?.abort()} aria-label="Stop"><Square size={15} /></button>
              : <button className="btn-primary h-11" disabled={(!input.trim() && !photos.length) || !status} aria-label="Send"><Send size={15} /></button>}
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
