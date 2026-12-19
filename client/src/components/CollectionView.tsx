import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Plus, Search, Flame, Sparkles, Minus, ExternalLink } from "lucide-react";
import type { CollectionDef, Field } from "../modules/defs";
import { createItem, createItems, deleteItem, updateItem, useCollection, useLogs, useSettings, setLog, useChildren, type Item } from "../lib/store";
import { addDays, countdown, fmt, fmtTime, relDay, todayKey, diffDays } from "../lib/dates";
import { money } from "../lib/money";
import { pct, scheduledOn, streak, has } from "../lib/stats";
import { Check, Bar, Empty, Stars, AddInline, PhotoFrame, cx } from "./ui";
import { ItemForm } from "./ItemForm";
import { ItemMenu } from "./ItemMenu";
import { ChildList } from "./ChildList";

const moved = new Set<string>();
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function FieldChips({ fields, item, currency, small }: { fields: Field[]; item: Item; currency: string; small?: boolean }) {
  const chips: React.ReactNode[] = [];
  for (const f of fields) {
    const v = item.data[f.key];
    if (f.hideInCard || v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length) || f.progressOf || f.type === "image" || f.type === "textarea") continue;
    if (f.type === "date") {
      const soon = f.countdown && diffDays(v, todayKey()) >= 0 && diffDays(v, todayKey()) <= 7;
      chips.push(<span key={f.key} className={cx("chip", soon && "border-accent/50 text-accent-soft")}>{f.countdown ? `${relDay(v)} · ${countdown(v)}` : fmt(v, { day: "numeric", month: "short", year: v.slice(0, 4) === todayKey().slice(0, 4) ? undefined : "numeric" })}</span>);
    } else if (f.type === "time") chips.push(<span key={f.key} className="chip">{fmtTime(v)}</span>);
    else if (f.type === "money") chips.push(<span key={f.key} className={cx("chip", small && "font-semibold text-white")}>{small ? "" : `${f.label}: `}{money(v, currency)}</span>);
    else if (f.type === "select") chips.push(<span key={f.key} className="chip">{f.options?.find((o) => o.value === v)?.label ?? v}</span>);
    else if (f.type === "rating") chips.push(<Stars key={f.key} value={v} size={12} />);
    else if (f.type === "tags") (v as string[]).forEach((t) => chips.push(<span key={f.key + t} className="chip">#{t}</span>));
    else if (f.type === "checkbox") { if (v) chips.push(<span key={f.key} className="chip border-amber-300/40 text-amber-200">★ {f.label}</span>); }
    else if (f.type === "url") chips.push(<a key={f.key} href={v} target="_blank" rel="noreferrer noopener" className="chip hover:text-white" onClick={(e) => e.stopPropagation()}><ExternalLink size={10} />link</a>);
    else if (f.type === "number") chips.push(<span key={f.key} className="chip">{f.label}: {v}</span>);
    else chips.push(<span key={f.key} className="chip max-w-[14rem] truncate">{v}</span>);
  }
  return chips.length ? <div className={cx("flex flex-wrap items-center", small ? "mt-1 gap-1 [&_.chip]:px-1.5 [&_.chip]:text-[10px]" : "mt-1.5 gap-1.5")}>{chips}</div> : null;
}

function ProgressFields({ fields, item }: { fields: Field[]; item: Item }) {
  return (
    <>
      {fields.filter((f) => f.progressOf).map((f) => {
        const cur = Number(item.data[f.key] ?? 0), total = Number(item.data[f.progressOf!] ?? 0);
        const step = total >= 100 ? 10 : 1;
        return (
          <div key={f.key} className="mt-3 flex items-center gap-3">
            <button className="btn-icon h-7 w-7 bg-white/5" aria-label={`Decrease ${f.label}`} onClick={(e) => { e.stopPropagation(); updateItem(item.id, { data: { [f.key]: Math.max(0, cur - step) } }); }}><Minus size={13} /></button>
            <div className="flex-1"><Bar value={pct(cur, total)} /><div className="mt-1 text-[11px] text-white/50">{cur} / {total || "?"} {item.data.unit ?? ""} · {pct(cur, total)}%</div></div>
            <button className="btn-icon h-7 w-7 bg-white/5" aria-label={`Increase ${f.label}`} onClick={(e) => { e.stopPropagation(); updateItem(item.id, { data: { [f.key]: total ? Math.min(total, cur + step) : cur + step } }); }}><Plus size={13} /></button>
          </div>
        );
      })}
    </>
  );
}

function ChildProgress({ id, collection }: { id: string; collection: string }) {
  const kids = useChildren(id).filter((k) => k.collection === collection);
  if (!kids.length) return null;
  const d = kids.filter((k) => k.done).length;
  return <span className="chip">{d}/{kids.length}</span>;
}

/** Daily items: completion lives in per-day logs, so they reset each day and keep full history. */
function WeekDots({ item }: { item: Item }) {
  const logs = useLogs();
  const today = todayKey();
  return (
    <div className="flex gap-1" aria-label="Last 7 days">
      {Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => {
        const on = has(logs, item.id, d);
        const sched = scheduledOn(item, d);
        return <button key={d} title={`${fmt(d, { weekday: "short", day: "numeric" })}${on ? " ✓" : ""}`} aria-label={`${fmt(d, { weekday: "long" })}: ${on ? "done" : "not done"}`} aria-pressed={on}
          onClick={(e) => { e.stopPropagation(); setLog(item.id, d, on ? null : 1); }}
          className={cx("h-2.5 w-2.5 rounded-full transition hover:scale-150", on ? "bg-accent shadow-glow" : sched ? "bg-white/20" : "bg-white/[.06]")} />;
      })}
    </div>
  );
}

/** Photo-first card: the whole picture is the hero; done-check and menu sit on it, title and details stay small underneath. */
function PhotoCard({ def, item, currency, onEdit }: { def: CollectionDef; item: Item; currency: string; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const img = def.fields.find((f) => f.type === "image" && item.data[f.key]);
  const checked = item.done;
  const tap = () => (def.children ? setOpen(!open) : onEdit());
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
      className={cx("group glass-inset overflow-hidden transition hover:border-white/15", open && "col-span-2", checked && "border-accent/40")}>
      <div className="relative">
        <button className="block w-full text-left" onClick={tap} aria-label={item.title}>
          {img ? <PhotoFrame src={item.data[img.key]} className="aspect-[4/5] w-full" dim={checked} />
            : <div className="grid aspect-[4/5] w-full place-items-center bg-gradient-to-br from-accent/30 to-accent-2/30 text-4xl font-bold text-white/70">{item.title.trim().charAt(0).toUpperCase() || "•"}</div>}
        </button>
        {def.mode !== "list" && <div className="absolute left-2 top-2 rounded-full bg-black/45 p-1 backdrop-blur-md">
          <Check size={24} checked={checked} label={item.title} className={checked ? "" : "border-white/85"} onChange={(v) => updateItem(item.id, { done: v })} />
        </div>}
        <div className="absolute right-2 top-2 rounded-full bg-black/45 backdrop-blur-md"><ItemMenu id={item.id} onEdit={onEdit} /></div>
        {checked && <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-gradient-to-r from-accent to-accent-2 px-2 py-0.5 text-[10px] font-bold shadow-glow">✓ Done</span>}
      </div>
      <button className="block w-full min-w-0 px-2.5 pb-2.5 pt-2 text-left" onClick={tap}>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={cx("min-w-0 flex-1 truncate text-sm font-semibold", checked && "text-white/50 line-through decoration-accent/70")}>{item.title}</span>
          {def.children && <ChildProgress id={item.id} collection={def.children.collection} />}
        </div>
        <FieldChips small fields={def.fields} item={item} currency={currency} />
      </button>
      {def.fields.some((f) => f.progressOf) && <div className="px-2.5 pb-2.5"><ProgressFields fields={def.fields} item={item} /></div>}
      <AnimatePresence>
        {open && def.children && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="border-t border-white/[.07] px-3 py-3">
            <div className="mb-2 flex items-center justify-between"><div className="label">{def.children.label}</div><button className="btn-icon h-7 w-7" aria-label="Collapse" onClick={() => setOpen(false)}><ChevronDown size={15} className="rotate-180" /></button></div>
            <ChildList parentId={item.id} collection={def.children.collection} placeholder={`Add to ${def.children.label.toLowerCase()}`} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function ItemRow({ def, item, currency, onEdit }: { def: CollectionDef; item: Item; currency: string; onEdit: () => void }) {
  const logs = useLogs();
  const [open, setOpen] = useState(false);
  const today = todayKey();
  const daily = def.mode === "daily";
  const checked = daily ? has(logs, item.id, today) : item.done;
  const sched = !daily || scheduledOn(item, today);
  const s = daily ? streak(logs, item.id, item) : 0;
  const img = def.fields.find((f) => f.type === "image" && item.data[f.key]);
  const text = def.fields.find((f) => f.type === "textarea" && f.key !== "notes" && item.data[f.key]);
  const hasBox = def.mode !== "list";
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
      className={cx("group glass-inset overflow-hidden transition hover:border-white/15", checked && "bg-white/[.03]", !sched && "opacity-55")}>
      {img && def.mode === "cards" && <img src={item.data[img.key]} alt="" className="h-36 w-full object-cover" loading="lazy" />}
      <div className="flex items-start gap-3 p-3.5">
        {hasBox && <div className="pt-0.5"><Check checked={checked} label={item.title} onChange={(v) => (daily ? setLog(item.id, today, v ? 1 : null) : updateItem(item.id, { done: v }))} /></div>}
        <button className="min-w-0 flex-1 text-left" onClick={() => (def.children ? setOpen(!open) : onEdit())}>
          <div className="flex items-center gap-2">
            <span className={cx("font-semibold transition", checked && "text-white/45 line-through decoration-accent/70")}>{item.title}</span>
            {def.children && <ChildProgress id={item.id} collection={def.children.collection} />}
            {daily && s > 1 && <span className="chip border-orange-300/30 text-orange-200"><Flame size={11} />{s}</span>}
            {daily && !sched && <span className="chip">rest day</span>}
          </div>
          <FieldChips fields={def.fields} item={item} currency={currency} />
          {text && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-white/60">{item.data[text.key]}</p>}
          {item.data.notes && <p className="mt-1.5 line-clamp-2 text-xs text-white/45">{item.data.notes}</p>}
          {daily && item.data.days?.length > 0 && item.data.days.length < 7 && <div className="mt-1 text-[11px] text-white/40">{(item.data.days as number[]).map((d) => DAYS[d]).join(" · ")}</div>}
        </button>
        <div className="flex items-center gap-1">
          {daily && <div className="hidden sm:block"><WeekDots item={item} /></div>}
          {def.children && <button className="btn-icon h-8 w-8" aria-label={open ? "Collapse" : "Expand"} aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown size={16} className={cx("transition", open && "rotate-180")} /></button>}
          <ItemMenu id={item.id} onEdit={onEdit} />
        </div>
      </div>
      <div className="px-3.5"><ProgressFields fields={def.fields} item={item} /></div>
      {daily && <div className="px-3.5 pb-3 sm:hidden"><WeekDots item={item} /></div>}
      <AnimatePresence>
        {open && def.children && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="border-t border-white/[.07] px-3.5 py-3">
            <div className="label mb-2">{def.children.label}</div>
            <ChildList parentId={item.id} collection={def.children.collection} placeholder={`Add to ${def.children.label.toLowerCase()}`} />
          </motion.div>
        )}
      </AnimatePresence>
      {!open && <div className="h-1" />}
    </motion.div>
  );
}

function Kanban({ def, items, currency, onEdit }: { def: CollectionDef; items: Item[]; currency: string; onEdit: (i: Item) => void }) {
  const field = def.fields.find((f) => f.key === def.groupBy)!;
  const cols = field.options ?? [];
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="no-scrollbar -mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-2">
      {cols.map((c) => {
        const list = items.filter((i) => (i.data[field.key] ?? cols[0].value) === c.value);
        return (
          <div key={c.value} onDragOver={(e) => { e.preventDefault(); setOver(c.value); }} onDragLeave={() => setOver(null)}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/item"); if (id) updateItem(id, { data: { [field.key]: c.value }, ...(def.id === "content" || def.id === "project_tasks" ? {} : {}) }); }}
            className={cx("glass w-[17rem] shrink-0 snap-start p-3 transition sm:w-72", over === c.value && "shadow-glow")}>
            <div className="mb-3 flex items-center justify-between px-1"><span className="label">{c.label}</span><span className="chip">{list.length}</span></div>
            <div className="min-h-[3rem] space-y-2">
              {list.map((i) => (
                <div key={i.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/item", i.id)} className="cursor-grab active:cursor-grabbing">
                  <ItemRow def={{ ...def, mode: "list" }} item={i} currency={currency} onEdit={() => onEdit(i)} />
                  <select aria-label="Move to column" className="mt-1 w-full rounded-lg bg-transparent px-2 text-[11px] text-white/40 sm:hidden" value={c.value} onChange={(e) => updateItem(i.id, { data: { [field.key]: e.target.value } })}>
                    {cols.map((o) => <option key={o.value} value={o.value}>Move to {o.label}</option>)}
                  </select>
                </div>
              ))}
              <AddInline placeholder="Add card" onAdd={(title) => createItem({ collection: def.id, title, data: { [field.key]: c.value } })} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Generic, schema-driven module view: checklist / daily / cards / list / kanban, with real CRUD. */
export function CollectionView({ def, filter, defaults, hideHeader }: { def: CollectionDef; filter?: (i: Item) => boolean; defaults?: Record<string, unknown>; hideHeader?: boolean }) {
  const own = useCollection(def.id, null);
  const shared = useCollection(def.source?.collection ?? "", null);
  const all = useMemo(() => def.source ? [...shared.filter((i) => Object.entries(def.source!.data).every(([k, v]) => i.data[k] === v)), ...own] : own, [def.source, shared, own]);
  // Items saved in the old separate list move once into the shared one, so they show in both places.
  useEffect(() => {
    if (!def.source) return;
    const legacy = own.filter((i) => !moved.has(i.id));
    if (!legacy.length) return;
    legacy.forEach((i) => moved.add(i.id));
    const src = def.source;
    createItems(legacy.map((i) => ({ collection: src.collection, title: i.title, done: i.done, data: { ...i.data, ...src.data } })))
      .then((made) => { if (made.length === legacy.length) legacy.forEach((i) => deleteItem(i.id, { undo: false })); });
  }, [def.source, own]);
  if (def.source) { defaults = { ...def.source.data, ...defaults }; def = { ...def, id: def.source.collection }; }
  const currency = useSettings().currency ?? "MAD";
  const logs = useLogs();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(true);
  const today = todayKey();

  const items = useMemo(() => {
    let l = all.filter((i) => (!filter || filter(i)) && (!q || `${i.title} ${JSON.stringify(i.data)}`.toLowerCase().includes(q.toLowerCase())));
    if (!showDone && def.mode === "checklist") l = l.filter((i) => !i.done);
    if (def.sortBy) l = [...l].sort((a, b) => String(a.data[def.sortBy!] ?? "9999").localeCompare(String(b.data[def.sortBy!] ?? "9999")));
    if (def.mode === "checklist") l = [...l].sort((a, b) => Number(a.done) - Number(b.done));
    return l;
  }, [all, filter, q, showDone, def.mode, def.sortBy]);

  const groupField = def.mode !== "kanban" && def.groupBy ? def.fields.find((f) => f.key === def.groupBy) : undefined;
  const groups = useMemo(() => {
    if (!groupField) return [{ key: "_", label: "", items }];
    const keys = groupField.options ? groupField.options.map((o) => ({ key: o.value, label: o.label })) : [...new Set(items.map((i) => i.data[groupField.key] || ""))].sort().map((k) => ({ key: k, label: k || "Unsorted" }));
    const out = keys.map((k) => ({ ...k, items: items.filter((i) => (i.data[groupField.key] ?? "") === k.key) }));
    const rest = items.filter((i) => !keys.some((k) => k.key === (i.data[groupField.key] ?? "")));
    if (rest.length) out.push({ key: "__", label: "Other", items: rest });
    return out.filter((g) => g.items.length);
  }, [items, groupField]);

  const doneCount = def.mode === "daily" ? items.filter((i) => scheduledOn(i, today) && has(logs, i.id, today)).length : items.filter((i) => i.done).length;
  const totalCount = def.mode === "daily" ? items.filter((i) => scheduledOn(i, today)).length : items.length;
  const quickAdd = def.mode === "checklist" || def.mode === "daily";

  return (
    <div>
      {!hideHeader && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[12rem] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
            <input className="input pl-9" placeholder={`Search ${def.label.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${def.label}`} />
          </div>
          {(def.mode === "checklist" || def.mode === "daily") && totalCount > 0 && (
            <div className="flex min-w-[10rem] items-center gap-2 text-sm text-white/60"><Bar value={pct(doneCount, totalCount)} className="w-24" />{doneCount}/{totalCount}{def.mode === "daily" && " today"}</div>
          )}
          {def.mode === "checklist" && <button className="btn-ghost" onClick={() => setShowDone(!showDone)}>{showDone ? "Hide done" : "Show done"}</button>}
          <button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} />Add {def.item}</button>
        </div>
      )}

      {def.mode === "kanban" ? <Kanban def={def} items={items} currency={currency} onEdit={setEditing} /> : (
        <>
          {items.length === 0 && !q ? (
            <Empty icon={<Sparkles />} title={`No ${def.label.toLowerCase()} yet`} hint={def.emptyHint ?? `Add your first ${def.item}.`}
              action={<div className="flex flex-wrap justify-center gap-2"><button className="btn-primary" onClick={() => setAdding(true)}><Plus size={15} />Add {def.item}</button>
                {def.presets && <button className="btn-ghost" onClick={() => createItems(def.presets!.map((p) => ({ collection: def.id, title: p.title, data: { ...defaults, ...p.data } })))}>Add starter {def.label.toLowerCase()}</button>}</div>} />
          ) : (
            <div className="space-y-6">
              {(def.mode !== "daily" && items.some((i) => def.fields.some((f) => f.type === "image" && i.data[f.key])) ? [{ key: "all", label: "", items: groups.flatMap((g) => g.items) }] : groups).map((g) => (
                <div key={g.key}>
                  {g.label && <div className="label mb-2 px-1">{g.label} <span className="text-white/30">· {g.items.length}</span></div>}
                  {(() => {
                    const photos = def.mode !== "daily" && g.items.some((i) => def.fields.some((f) => f.type === "image" && i.data[f.key]));
                    return (
                      <div className={cx(photos ? "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" : def.mode === "cards" ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2")}>
                        <AnimatePresence initial={false}>
                          {g.items.map((i) => photos ? <PhotoCard key={i.id} def={def} item={i} currency={currency} onEdit={() => setEditing(i)} />
                            : <ItemRow key={i.id} def={def} item={i} currency={currency} onEdit={() => setEditing(i)} />)}
                        </AnimatePresence>
                      </div>
                    );
                  })()}
                </div>
              ))}
              {items.length === 0 && q && <p className="text-center text-sm text-white/50">Nothing matches “{q}”.</p>}
            </div>
          )}
          {quickAdd && items.length > 0 && <AddInline className="mt-3" placeholder={`Quick add ${def.item}`} onAdd={(title) => createItem({ collection: def.id, title, data: { ...Object.fromEntries(def.fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default])), ...defaults } })} />}
        </>
      )}

      <ItemForm open={adding} onClose={() => setAdding(false)} collection={def.id} fields={def.fields} defaults={defaults} title={`New ${def.item}`} titleLabel={def.titleLabel} />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection={def.id} fields={def.fields} item={editing} title={`Edit ${def.item}`} titleLabel={def.titleLabel} />
    </div>
  );
}
