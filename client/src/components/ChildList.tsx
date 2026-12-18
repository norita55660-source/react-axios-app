import { createItem, updateItem, deleteItem, useChildren } from "../lib/store";
import { Check, AddInline, Bar, cx } from "./ui";
import { X } from "lucide-react";
import { pct } from "../lib/stats";

/** Nested, independent checkboxes (sub-tasks, milestones, packing lists, chapters…). */
export function ChildList({ parentId, collection, placeholder = "Add an item", showBar = true, compact }: { parentId: string; collection: string; placeholder?: string; showBar?: boolean; compact?: boolean }) {
  const kids = useChildren(parentId).filter((k) => k.collection === collection);
  const done = kids.filter((k) => k.done).length;
  return (
    <div className="space-y-1.5">
      {showBar && kids.length > 0 && (
        <div className="mb-2 flex items-center gap-3 text-xs text-white/55"><Bar thin value={pct(done, kids.length)} className="flex-1" /><span>{done}/{kids.length}</span></div>
      )}
      {kids.map((k) => (
        <div key={k.id} className={cx("group flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-white/[.05]", compact && "py-1")}>
          <Check size={18} checked={k.done} onChange={(v) => updateItem(k.id, { done: v })} label={k.title} />
          <input key={k.title} className={cx("flex-1 bg-transparent text-sm outline-none transition", k.done && "text-white/40 line-through")} defaultValue={k.title} aria-label="Edit item"
            onBlur={(e) => e.target.value.trim() && e.target.value !== k.title && updateItem(k.id, { title: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          <button className="opacity-0 transition group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${k.title}`} onClick={() => deleteItem(k.id)}><X size={14} className="text-white/45" /></button>
        </div>
      ))}
      <AddInline placeholder={placeholder} onAdd={(title) => createItem({ collection, title, parent_id: parentId })} />
    </div>
  );
}
