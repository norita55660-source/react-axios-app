import { useState } from "react";
import { BookOpen, Library, Plus, Quote } from "lucide-react";
import { PageHeader, Empty, Bar, Tabs, Stars, Stat, cx, Modal, AddInline } from "../components/ui";
import { useCollection, useStore, createItem, updateItem, deleteItem, type Item } from "../lib/store";
import { ItemMenu } from "../components/ItemMenu";
import { ItemForm } from "../components/ItemForm";
import type { Field } from "../modules/defs";
import { pct } from "../lib/stats";
import { todayKey } from "../lib/dates";

const STATUS = [{ value: "want", label: "Want to read" }, { value: "reading", label: "Reading" }, { value: "done", label: "Finished" }];
export const BOOK_FIELDS: Field[] = [
  { key: "author", label: "Author", type: "text" },
  { key: "status", label: "Status", type: "select", options: STATUS, default: "want" },
  { key: "pages", label: "Total pages", type: "number" },
  { key: "current", label: "Current page", type: "number" },
  { key: "genre", label: "Genre", type: "text" },
  { key: "rating", label: "Rating", type: "rating" },
  { key: "cover", label: "Cover", type: "image" },
  { key: "review", label: "Review", type: "textarea" },
];

function BookNotes({ book, onClose }: { book: Item | null; onClose: () => void }) {
  const notes = useStore((s) => s.items).filter((i) => book && i.parent_id === book.id && i.collection === "book_notes");
  return (
    <Modal open={!!book} onClose={onClose} title={book ? `Notes · ${book.title}` : ""} wide>
      <div className="space-y-2">
        {notes.map((n) => (
          <div key={n.id} className="group flex gap-3 rounded-2xl bg-white/5 p-3">
            <Quote size={14} className="mt-1 shrink-0 text-accent-soft" />
            <p className="flex-1 whitespace-pre-wrap text-sm">{n.title}{n.data.page ? <span className="ml-2 text-xs text-white/40">p. {n.data.page}</span> : null}</p>
            <button className="text-xs text-white/40 opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => deleteItem(n.id)} aria-label="Delete note">✕</button>
          </div>
        ))}
        {!notes.length && <p className="text-sm text-white/50">Save quotes and ideas you want to remember.</p>}
        {book && <AddInline autoFocus placeholder="Add a quote or note (tip: end with “p.42”)" onAdd={(t) => { const m = t.match(/\bp\.?\s*(\d+)\s*$/i); createItem({ collection: "book_notes", parent_id: book.id, title: m ? t.slice(0, m.index).trim() : t, data: m ? { page: Number(m[1]) } : {} }); }} />}
      </div>
    </Modal>
  );
}

function BookCard({ b, onEdit, onNotes }: { b: Item; onEdit: () => void; onNotes: () => void }) {
  const [page, setPage] = useState("");
  const total = b.data.pages ?? 0; const cur = b.data.current ?? 0;
  const notes = useStore((s) => s.items).filter((i) => i.parent_id === b.id).length;
  const setCurrent = (n: number) => {
    const v = Math.max(0, total ? Math.min(total, n) : n);
    const finished = total > 0 && v >= total;
    updateItem(b.id, { data: { current: v, status: finished ? "done" : "reading", ...(finished ? { finished: todayKey() } : {}), ...(!b.data.started ? { started: todayKey() } : {}) }, done: finished });
  };
  return (
    <div className="glass flex gap-4 p-4">
      <div className="h-36 w-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-accent/40 to-accent-2/40 shadow-lg">
        {b.data.cover ? <img src={b.data.cover} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center p-2 text-center text-xs font-semibold text-white/80">{b.title}</div>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate font-semibold">{b.title}</h3>{b.data.author && <div className="truncate text-xs text-white/50">{b.data.author}</div>}</div><ItemMenu id={b.id} onEdit={onEdit} /></div>
        <select className="input mt-2 w-auto py-1 text-xs" value={b.data.status ?? "want"} aria-label="Reading status" onChange={(e) => updateItem(b.id, { data: { status: e.target.value, ...(e.target.value === "reading" && !b.data.started ? { started: todayKey() } : {}), ...(e.target.value === "done" ? { finished: todayKey(), ...(total ? { current: total } : {}) } : {}) }, done: e.target.value === "done" })}>
          {STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {b.data.status === "reading" && (
          <div className="mt-2">
            {total > 0 && <div className="mb-1 flex items-center gap-2 text-xs text-white/55"><Bar thin value={pct(cur, total)} className="flex-1" />{cur}/{total}</div>}
            <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const n = Number(page); if (n >= 0 && page !== "") { setCurrent(n); setPage(""); } }}>
              <input className="input py-1 text-xs" inputMode="numeric" placeholder="I'm on page…" value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, ""))} aria-label="Current page" />
              <button className="btn-ghost py-1 text-xs" disabled={page === ""}>Update</button>
            </form>
          </div>
        )}
        {b.data.status === "done" && <div className="mt-2"><Stars value={b.data.rating ?? 0} onChange={(rating) => updateItem(b.id, { data: { rating } })} /></div>}
        <button className="link mt-2 text-xs" onClick={onNotes}>{notes ? `${notes} note${notes > 1 ? "s" : ""}` : "Add notes"}</button>
      </div>
    </div>
  );
}

export default function Books() {
  const books = useCollection("books", null);
  const [tab, setTab] = useState<"reading" | "want" | "done">("reading");
  const [editing, setEditing] = useState<Item | null>(null);
  const [adding, setAdding] = useState(false);
  const [notes, setNotes] = useState<Item | null>(null);
  const year = todayKey().slice(0, 4);
  const doneYear = books.filter((b) => b.data.status === "done" && String(b.data.finished ?? b.done_at ?? "").startsWith(year));
  const pagesRead = books.reduce((a, b) => a + (b.data.status === "done" ? b.data.pages ?? 0 : b.data.current ?? 0), 0);
  const [goal, setGoalState] = useState<string>("");
  const goalItem = useCollection("reading_goal", null)[0];
  const target = goalItem?.data.target ?? 0;
  const shown = books.filter((b) => (b.data.status ?? "want") === tab);
  const rated = books.filter((b) => b.data.rating);
  return (
    <div>
      <PageHeader eyebrow="Books" title="Read more, remember more" actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={15} />Add book</button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Finished in ${year}`} value={target ? `${doneYear.length}/${target}` : doneYear.length} sub={target ? <Bar thin value={pct(doneYear.length, target)} className="mt-1" /> : (
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); const n = Number(goal); if (n > 0) createItem({ collection: "reading_goal", title: `${year} reading goal`, data: { target: n } }); }}>
            <input className="w-16 rounded-lg bg-white/10 px-2 py-0.5 text-xs outline-none" placeholder="Goal" inputMode="numeric" value={goal} onChange={(e) => setGoalState(e.target.value.replace(/\D/g, ""))} aria-label="Yearly reading goal" /><button className="text-xs text-accent-soft">Set</button></form>)} />
        <Stat label="Reading now" value={books.filter((b) => b.data.status === "reading").length} />
        <Stat label="Pages read" value={pagesRead.toLocaleString()} />
        <Stat label="Avg. rating" value={rated.length ? (rated.reduce((a, b) => a + b.data.rating, 0) / rated.length).toFixed(1) : "—"} sub={goalItem ? <button className="link" onClick={() => deleteItem(goalItem.id)}>reset yearly goal</button> : undefined} />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={STATUS.map((s) => ({ value: s.value as "want", label: <>{s.label} <span className="text-white/40">{books.filter((b) => (b.data.status ?? "want") === s.value).length}</span></> }))} />
      {shown.length ? <div className={cx("grid gap-4 md:grid-cols-2 xl:grid-cols-3")}>{shown.map((b) => <BookCard key={b.id} b={b} onEdit={() => setEditing(b)} onNotes={() => setNotes(b)} />)}</div>
        : <Empty icon={tab === "reading" ? <BookOpen /> : <Library />} title={tab === "reading" ? "Nothing on your nightstand" : tab === "want" ? "Your reading list is empty" : "No finished books yet"} action={<button className="btn-primary" onClick={() => setAdding(true)}>Add a book</button>} />}
      <ItemForm open={adding} onClose={() => setAdding(false)} collection="books" fields={BOOK_FIELDS} defaults={{ status: tab }} title="Add a book" titleLabel="Title" />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="books" fields={BOOK_FIELDS} item={editing} title="Edit book" titleLabel="Title" />
      <BookNotes book={notes} onClose={() => setNotes(null)} />
    </div>
  );
}
