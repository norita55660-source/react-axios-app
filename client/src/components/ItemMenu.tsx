import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Pencil, Copy, Trash2 } from "lucide-react";
import { deleteItem, duplicateItem } from "../lib/store";

export function ItemMenu({ id, onEdit, extra }: { id: string; onEdit?: () => void; extra?: { label: string; icon?: React.ReactNode; run: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const Row = ({ icon, label, run, danger }: { icon: React.ReactNode; label: string; run: () => void; danger?: boolean }) => (
    <button role="menuitem" className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${danger ? "text-rose-300" : ""}`} onClick={(e) => { e.stopPropagation(); setOpen(false); run(); }}>{icon}{label}</button>
  );
  return (
    <div className="relative" ref={ref}>
      <button className="btn-icon h-8 w-8" aria-label="More actions" aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}><MoreHorizontal size={16} /></button>
      {open && (
        <div role="menu" className="glass-strong absolute right-0 top-9 z-40 w-44 rounded-2xl bg-ink-900/95 p-1.5">
          {onEdit && <Row icon={<Pencil size={14} />} label="Edit" run={onEdit} />}
          {extra?.map((x) => <Row key={x.label} icon={x.icon} label={x.label} run={x.run} />)}
          <Row icon={<Copy size={14} />} label="Duplicate" run={() => duplicateItem(id)} />
          <Row icon={<Trash2 size={14} />} label="Delete" danger run={() => deleteItem(id)} />
        </div>
      )}
    </div>
  );
}
