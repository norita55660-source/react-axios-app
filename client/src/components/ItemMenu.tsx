import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, Pencil, Copy, Trash2 } from "lucide-react";
import { deleteItem, duplicateItem } from "../lib/store";

const MENU_W = 176;

/**
 * The "…" menu on an item. The list is drawn in a layer above the whole page (a portal with fixed position),
 * so the next card can never cover it; it opens upwards when there's no room below.
 */
export function ItemMenu({ id, onEdit, extra }: { id: string; onEdit?: () => void; extra?: { label: string; icon?: React.ReactNode; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const h = menu.current?.offsetHeight ?? 180;
      const up = r.bottom + 6 + h > window.innerHeight - 90 && r.top - 6 - h > 70; // keep clear of the bottom bar
      setPos({ top: up ? r.top - 6 - h : r.bottom + 6, left: Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8)), up });
    };
    place();
    const raf = requestAnimationFrame(place); // again once the menu's real height is known
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { const t = e.target as Node; if (!btn.current?.contains(t) && !menu.current?.contains(t)) setOpen(false); };
    const shut = () => setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    window.addEventListener("scroll", shut, true);
    window.addEventListener("resize", shut);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); window.removeEventListener("scroll", shut, true); window.removeEventListener("resize", shut); document.removeEventListener("keydown", esc); };
  }, [open]);

  const Row = ({ icon, label, run, danger }: { icon: React.ReactNode; label: string; run: () => void; danger?: boolean }) => (
    <button role="menuitem" className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-white/10 ${danger ? "text-rose-300" : ""}`} onClick={(e) => { e.stopPropagation(); setOpen(false); run(); }}>{icon}{label}</button>
  );
  return (
    <div className="relative">
      <button ref={btn} className="btn-icon h-8 w-8" aria-label="More actions" aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}><MoreHorizontal size={16} /></button>
      {open && createPortal(
        <div ref={menu} role="menu" onClick={(e) => e.stopPropagation()} style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: MENU_W }}
          className="z-[1000] rounded-2xl border border-white/15 bg-ink-900/[.97] p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl">
          {onEdit && <Row icon={<Pencil size={14} />} label="Edit" run={onEdit} />}
          {extra?.map((x) => <Row key={x.label} icon={x.icon} label={x.label} run={x.run} />)}
          <Row icon={<Copy size={14} />} label="Duplicate" run={() => duplicateItem(id)} />
          <Row icon={<Trash2 size={14} />} label="Delete" danger run={() => deleteItem(id)} />
        </div>,
        document.body,
      )}
    </div>
  );
}
