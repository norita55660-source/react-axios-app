import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlus, Quote, Target, Upload } from "lucide-react";
import { PageHeader, Modal, FieldWrap, Empty, cx, Spinner } from "../components/ui";
import { useCollection, createItem, updateItem, toast, type Item } from "../lib/store";
import { uploadImage } from "../lib/api";
import { ItemMenu } from "../components/ItemMenu";

export const VISION_CATS = ["Career", "Money", "Body", "Love", "Travel", "Home", "Mind", "Style", "Family"];

function Coverflow({ items }: { items: Item[] }) {
  const [i, setI] = useState(0);
  const n = items.length;
  if (!n) return null;
  const go = (d: number) => setI((i + d + n) % n);
  return (
    <section className="glass relative overflow-hidden px-2 py-8 sm:px-6" aria-roledescription="carousel">
      <div className="label mb-1 px-3">Vision {new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0)}</div>
      <h2 className="h-display px-3 text-2xl">What I'm creating this year</h2>
      <div className="coverflow relative mt-6 h-[300px] sm:h-[360px]" onKeyDown={(e) => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); }} tabIndex={0}>
        {items.map((it, k) => {
          let off = k - i; if (off > n / 2) off -= n; if (off < -n / 2) off += n;
          const abs = Math.abs(off);
          if (abs > 3) return null;
          return (
            <button key={it.id} onClick={() => setI(k)} aria-label={it.data.caption || it.title} className="coverflow-item absolute left-1/2 top-0 h-full w-[200px] overflow-hidden rounded-3xl border border-white/20 shadow-2xl sm:w-[250px]"
              style={{ transform: `translateX(calc(-50% + ${off * 62}%)) translateZ(${-abs * 140}px) rotateY(${-off * 28}deg)`, zIndex: 10 - abs, opacity: abs > 2 ? 0 : 1, filter: abs ? `brightness(${1 - abs * 0.18}) saturate(${1 - abs * 0.1})` : undefined }}>
              <img src={it.data.image} alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-4 text-left"><div className="text-sm font-semibold">{it.title}</div></div>
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex items-center justify-center gap-3">
        <button className="btn-icon border border-white/15" aria-label="Previous" onClick={() => go(-1)}><ChevronLeft size={18} /></button>
        <div className="flex gap-1">{items.map((it, k) => <span key={it.id} className={cx("h-1.5 rounded-full transition-all", k === i ? "w-5 bg-accent" : "w-1.5 bg-white/30")} />)}</div>
        <button className="btn-icon border border-white/15" aria-label="Next" onClick={() => go(1)}><ChevronRight size={18} /></button>
      </div>
    </section>
  );
}

function Tile({ it, onDrop, onEdit, index, total, move }: { it: Item; onDrop: (from: string) => void; onEdit: () => void; index: number; total: number; move: (d: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const tilt = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    ref.current!.style.transform = `perspective(700px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg) translateZ(6px)`;
  };
  const kind = it.data.kind ?? "image";
  return (
    <div ref={ref} draggable onDragStart={(e) => e.dataTransfer.setData("text/tile", it.id)} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onDrop(e.dataTransfer.getData("text/tile")); }}
      onMouseMove={tilt} onMouseLeave={() => { if (ref.current) ref.current.style.transform = ""; }}
      className={cx("tilt group relative mb-3 cursor-grab break-inside-avoid overflow-hidden rounded-3xl border border-white/15 shadow-xl active:cursor-grabbing", over && "ring-2 ring-accent")}>
      {kind === "image" && <><img src={it.data.image} alt={it.title} className="w-full object-cover" loading="lazy" /><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 pt-10 text-sm font-semibold">{it.title}</div></>}
      {kind === "quote" && <div className="bg-gradient-to-br from-white to-accent-soft p-6 text-ink-950"><Quote size={18} className="mb-2 opacity-40" /><p className="h-display text-2xl leading-tight">{it.title}</p>{it.data.author && <p className="mt-2 text-xs opacity-60">— {it.data.author}</p>}</div>}
      {kind === "goal" && <div className="bg-gradient-to-br from-accent/60 to-accent-2/60 p-6"><Target size={18} className="mb-2" /><p className="h-display text-xl">{it.title}</p></div>}
      {it.data.category && <span className="absolute left-3 top-3 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-semibold backdrop-blur">{it.data.category}</span>}
      <div className="absolute right-2 top-2 rounded-full bg-black/40 opacity-0 backdrop-blur transition group-hover:opacity-100 focus-within:opacity-100">
        <ItemMenu id={it.id} onEdit={onEdit} extra={[...(index > 0 ? [{ label: "Move earlier", run: () => move(-1) }] : []), ...(index < total - 1 ? [{ label: "Move later", run: () => move(1) }] : [])]} />
      </div>
    </div>
  );
}

export default function Vision() {
  const items = useCollection("vision", null);
  const [cat, setCat] = useState("");
  const [dialog, setDialog] = useState<null | { kind: "image" | "quote" | "goal"; item?: Item }>(null);
  const [f, setF] = useState<{ title: string; image?: string; author?: string; category?: string }>({ title: "" });
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => items.filter((i) => !cat || i.data.category === cat), [items, cat]);
  const photos = items.filter((i) => (i.data.kind ?? "image") === "image" && i.data.image);
  const open = (kind: "image" | "quote" | "goal", item?: Item) => { setF(item ? { title: item.title, image: item.data.image, author: item.data.author, category: item.data.category } : { title: "", category: cat || undefined }); setDialog({ kind, item }); };
  const save = async () => {
    if (!dialog || !f.title.trim() || (dialog.kind === "image" && !f.image)) return;
    const data = { kind: dialog.kind, image: f.image, author: f.author, category: f.category };
    if (dialog.item) await updateItem(dialog.item.id, { title: f.title.trim(), data });
    else await createItem({ collection: "vision", title: f.title.trim(), data });
    setDialog(null);
  };
  const reorder = (targetId: string, fromId: string) => {
    if (!fromId || fromId === targetId) return;
    const t = items.find((x) => x.id === targetId)!; const idx = items.indexOf(t);
    const before = items[idx - 1];
    updateItem(fromId, { position: before ? (before.position + t.position) / 2 : t.position - 1 });
  };
  const move = (it: Item, d: number) => {
    const idx = items.indexOf(it); const other = items[idx + d]; if (!other) return;
    updateItem(it.id, { position: other.position }); updateItem(other.id, { position: it.position });
  };
  const onFile = async (fl?: File) => {
    if (!fl) return; setBusy(true);
    try { const { url } = await uploadImage(fl); setF((x) => ({ ...x, image: url, title: x.title || fl.name.replace(/\.[^.]+$/, "") })); } catch (e) { toast(e instanceof Error ? e.message : "Upload failed", "error"); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader title="My vision board" eyebrow="Vision board" tagline="Add photos & keywords. Drag a tile to move it."
        actions={<><button className="btn-primary" onClick={() => open("image")}><ImagePlus size={15} />Photo</button><button className="btn-ghost" onClick={() => open("quote")}><Quote size={15} />Quote</button><button className="btn-ghost" onClick={() => open("goal")}><Target size={15} />Goal</button></>} />
      {photos.length > 0 && <div className="mb-6"><Coverflow items={photos} /></div>}
      <div className="no-scrollbar mb-4 flex gap-1.5 overflow-x-auto">
        <button className={cx("chip py-1 text-xs", !cat && "border-white/50 bg-white/15 text-white")} onClick={() => setCat("")}>All</button>
        {VISION_CATS.map((c) => <button key={c} className={cx("chip whitespace-nowrap py-1 text-xs", cat === c && "border-white/50 bg-white/15 text-white")} onClick={() => setCat(cat === c ? "" : c)}>{c} <span className="text-white/40">{items.filter((i) => i.data.category === c).length || ""}</span></button>)}
      </div>
      {shown.length ? (
        <div className="columns-2 gap-3 md:columns-3 xl:columns-4">
          {shown.map((it) => <Tile key={it.id} it={it} index={items.indexOf(it)} total={items.length} onDrop={(from) => reorder(it.id, from)} onEdit={() => open((it.data.kind ?? "image") as "image", it)} move={(d) => move(it, d)} />)}
        </div>
      ) : <Empty icon={<ImagePlus />} title="Your board is empty" hint="Upload photos that feel like the life you're building, and add the words that go with them." action={<button className="btn-primary" onClick={() => open("image")}>Add a photo</button>} />}
      <Modal open={!!dialog} onClose={() => setDialog(null)} title={dialog?.item ? "Edit tile" : dialog?.kind === "image" ? "Add a photo" : dialog?.kind === "quote" ? "Add a quote" : "Add a goal"} footer={<><button className="btn-ghost" onClick={() => setDialog(null)}>Cancel</button><button className="btn-primary" disabled={!f.title.trim() || (dialog?.kind === "image" && !f.image)} onClick={save}>Save</button></>}>
        <div className="space-y-4">
          {dialog?.kind === "image" && (
            <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }} className="grid min-h-[180px] place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-white/20 bg-black/20">
              {busy ? <Spinner /> : f.image ? <img src={f.image} alt="" className="max-h-72 w-full object-contain" /> : <button className="flex flex-col items-center gap-2 text-sm text-white/60" onClick={() => file.current?.click()}><Upload />Drop an image or click to upload</button>}
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
          )}
          {dialog?.kind === "image" && f.image && <button className="link text-xs" onClick={() => file.current?.click()}>Replace image</button>}
          <FieldWrap label={dialog?.kind === "quote" ? "Quote" : dialog?.kind === "goal" ? "Goal" : "Keyword / caption"}>{dialog?.kind === "quote" ? <textarea className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /> : <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</FieldWrap>
          {dialog?.kind === "quote" && <FieldWrap label="Author (optional)"><input className="input" value={f.author ?? ""} onChange={(e) => setF({ ...f, author: e.target.value })} /></FieldWrap>}
          <FieldWrap label="Category"><select className="input" value={f.category ?? ""} onChange={(e) => setF({ ...f, category: e.target.value || undefined })}><option value="">—</option>{VISION_CATS.map((c) => <option key={c}>{c}</option>)}</select></FieldWrap>
        </div>
      </Modal>
    </div>
  );
}
