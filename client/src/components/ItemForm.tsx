import { useEffect, useState } from "react";
import type { Field } from "../modules/defs";
import { createItem, updateItem, useSettings, type Item, type Data } from "../lib/store";
import { Modal, FieldWrap, Stars, DaysPicker, TagsInput, ImageInput, Check } from "./ui";
import { CURRENCIES } from "../lib/money";

export function FieldInput({ f, value, onChange }: { f: Field; value: any; onChange: (v: any) => void }) {
  const currency = useSettings().currency ?? "MAD";
  switch (f.type) {
    case "textarea": return <textarea className="input min-h-[110px]" value={value ?? ""} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case "date": return <input type="date" className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
    case "time": return <input type="time" className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
    case "number": return <input type="number" inputMode="decimal" step={f.step ?? "any"} className="input" value={value ?? ""} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
    case "money": return <div className="relative"><input type="number" inputMode="decimal" step="0.01" min="0" className="input pr-14" value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-white/45">{currency}</span></div>;
    case "select": return (
      <select className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>
        {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
    case "url": return <input type="url" className="input" placeholder="https://" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "rating": return <Stars value={value ?? 0} onChange={onChange} size={22} />;
    case "image": return <ImageInput value={value} onChange={onChange} />;
    case "days": return <DaysPicker value={value ?? []} onChange={onChange} />;
    case "checkbox": return <div className="flex items-center gap-2 py-1"><Check checked={!!value} onChange={onChange} label={f.label} /><span className="text-sm text-white/70">{f.label}</span></div>;
    case "tags": return <TagsInput value={value ?? []} onChange={onChange} placeholder={f.placeholder} />;
    default: return <input className="input" value={value ?? ""} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
}
export { CURRENCIES };

/** Schema-driven create / edit dialog used by every generic module. */
export function ItemForm({ open, onClose, collection, fields, item, defaults, title, titleLabel, parentId, onSaved }: {
  open: boolean; onClose: () => void; collection: string; fields: Field[]; item?: Item | null; defaults?: Data; title: string; titleLabel?: string; parentId?: string | null; onSaved?: (i: Item | null) => void;
}) {
  const init = () => ({ title: item?.title ?? "", data: item?.data ?? { ...Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default])), ...defaults } });
  const [s, setS] = useState(init);
  useEffect(() => { if (open) setS(init()); }, [open, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (!s.title.trim()) return;
    if (item) { await updateItem(item.id, { title: s.title.trim(), data: s.data, replaceData: true }); onSaved?.(item); }
    else { const n = await createItem({ collection, title: s.title.trim(), data: s.data, parent_id: parentId ?? null }); onSaved?.(n); }
    setS(init()); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!s.title.trim()} onClick={save}>{item ? "Save" : "Add"}</button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FieldWrap label={titleLabel ?? "Title"}><input autoFocus className="input" value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} /></FieldWrap>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.key} className={f.type === "textarea" || f.type === "tags" || f.type === "image" || f.type === "days" ? "sm:col-span-2" : ""}>
              {f.type === "checkbox" ? <FieldInput f={f} value={s.data[f.key]} onChange={(v) => setS({ ...s, data: { ...s.data, [f.key]: v } })} /> :
                <FieldWrap label={f.label}><FieldInput f={f} value={s.data[f.key]} onChange={(v) => setS({ ...s, data: { ...s.data, [f.key]: v } })} /></FieldWrap>}
            </div>
          ))}
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
