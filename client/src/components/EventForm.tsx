import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Modal, FieldWrap } from "./ui";
import { createItem, updateItem, deleteItem, type Item } from "../lib/store";
import { CATEGORIES } from "../lib/recur";
import { addDays, fromMinutes, minutes, todayKey } from "../lib/dates";

export type EventDraft = { date?: string; time?: string | null; end?: string | null; category?: string };

/** Create / edit calendar events (incl. recurring series and single-occurrence deletes). */
export function EventForm({ open, onClose, item, draft, occurrenceDate }: { open: boolean; onClose: () => void; item?: Item | null; draft?: EventDraft; occurrenceDate?: string }) {
  const blank = () => ({ title: "", date: draft?.date ?? todayKey(), time: draft?.time ?? "09:00", end: draft?.end ?? (draft?.time ? fromMinutes(Math.min((minutes(draft.time) ?? 540) + 60, 1439)) : "10:00"), allDay: draft?.time === null, repeat: "none", until: "", category: draft?.category ?? "other", location: "", reminder: "10", notes: "" });
  const fromItem = (i: Item) => ({ title: i.title, date: i.data.date, time: i.data.time ?? "09:00", end: i.data.end ?? "", allDay: !i.data.time, repeat: i.data.repeat ?? "none", until: i.data.until ?? "", category: i.data.category ?? "other", location: i.data.location ?? "", reminder: String(i.data.reminder ?? "10"), notes: i.data.notes ?? "" });
  const [f, setF] = useState(() => (item ? fromItem(item) : blank()));
  useEffect(() => { if (open) setF(item ? fromItem(item) : blank()); }, [open, item?.id, JSON.stringify(draft)]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const recurring = item && item.data.repeat && item.data.repeat !== "none";

  const save = async () => {
    if (!f.title.trim()) return;
    const data = { date: f.date, time: f.allDay ? null : f.time, end: f.allDay ? null : f.end || null, repeat: f.repeat, until: f.until || null, category: f.category, location: f.location, reminder: f.reminder === "none" ? "none" : Number(f.reminder), notes: f.notes };
    if (item) await updateItem(item.id, { title: f.title.trim(), data });
    else await createItem({ collection: "events", title: f.title.trim(), data });
    onClose();
  };
  const removeOne = async () => { if (!item || !occurrenceDate) return; await updateItem(item.id, { data: { exdates: [...(item.data.exdates ?? []), occurrenceDate] } }); onClose(); };
  const removeAll = async () => { if (!item) return; await deleteItem(item.id); onClose(); };
  const endBeforeStart = !f.allDay && f.end && f.time && f.end <= f.time;

  return (
    <Modal open={open} onClose={onClose} title={item ? "Edit event" : "New event"} footer={<>
      {item && (recurring && occurrenceDate ? <><button className="btn-ghost mr-auto text-rose-200" onClick={removeOne}><Trash2 size={14} />This one</button><button className="btn-ghost text-rose-200" onClick={removeAll}>All</button></> : <button className="btn-ghost mr-auto text-rose-200" onClick={removeAll}><Trash2 size={14} />Delete</button>)}
      <button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.title.trim() || !!endBeforeStart} onClick={save}>Save</button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input autoFocus className="input text-lg" placeholder="Event title" value={f.title} onChange={(e) => set({ title: e.target.value })} aria-label="Title" />
        <div className="grid grid-cols-2 gap-3">
          <FieldWrap label="Date"><input type="date" className="input" value={f.date} onChange={(e) => set({ date: e.target.value })} required /></FieldWrap>
          <FieldWrap label="Category"><select className="input" value={f.category} onChange={(e) => set({ category: e.target.value })}>{Object.entries(CATEGORIES).map(([k2, v]) => <option key={k2} value={k2}>{v.label}</option>)}</select></FieldWrap>
          {!f.allDay && <FieldWrap label="Start"><input type="time" className="input" value={f.time ?? ""} onChange={(e) => set({ time: e.target.value })} /></FieldWrap>}
          {!f.allDay && <FieldWrap label="End" hint={endBeforeStart ? <span className="text-rose-300">End must be after start</span> : undefined}><input type="time" className="input" value={f.end ?? ""} onChange={(e) => set({ end: e.target.value })} /></FieldWrap>}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-pink-400" checked={f.allDay} onChange={(e) => set({ allDay: e.target.checked })} />All day</label>
        <div className="grid grid-cols-2 gap-3">
          <FieldWrap label="Repeat"><select className="input" value={f.repeat} onChange={(e) => set({ repeat: e.target.value })}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="weekly">Every week</option><option value="monthly">Every month</option></select></FieldWrap>
          {f.repeat !== "none" ? <FieldWrap label="Until (optional)"><input type="date" className="input" min={f.date} value={f.until} onChange={(e) => set({ until: e.target.value })} /></FieldWrap> :
            <FieldWrap label="Reminder"><select className="input" value={f.reminder} onChange={(e) => set({ reminder: e.target.value })}><option value="none">None</option><option value="0">At start</option><option value="5">5 min before</option><option value="10">10 min before</option><option value="15">15 min before</option><option value="30">30 min before</option><option value="60">1 hour before</option></select></FieldWrap>}
        </div>
        {f.repeat !== "none" && <FieldWrap label="Reminder"><select className="input" value={f.reminder} onChange={(e) => set({ reminder: e.target.value })}><option value="none">None</option><option value="0">At start</option><option value="10">10 min before</option><option value="30">30 min before</option><option value="60">1 hour before</option></select></FieldWrap>}
        <FieldWrap label="Location"><input className="input" value={f.location} onChange={(e) => set({ location: e.target.value })} /></FieldWrap>
        <FieldWrap label="Notes"><textarea className="input min-h-[80px]" value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></FieldWrap>
        <button hidden />
      </form>
    </Modal>
  );
}
export { addDays };
