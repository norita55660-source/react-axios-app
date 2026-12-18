import { useState } from "react";
import { Plus, Sun, Moon, Bell } from "lucide-react";
import { motion } from "framer-motion";
import { PageHeader, Card, Empty, cx } from "../components/ui";
import { useCollection, useLogs, toggleLog, type Item } from "../lib/store";
import { todayKey, fmtTime, addDays, range, fmt } from "../lib/dates";
import { has, rate, scheduledOn } from "../lib/stats";
import { ItemForm } from "../components/ItemForm";
import { ItemMenu } from "../components/ItemMenu";
import type { Field } from "../modules/defs";

const FIELDS: Field[] = [
  { key: "slot", label: "When", type: "select", options: [{ value: "morning", label: "Morning" }, { value: "evening", label: "Evening" }], default: "morning" },
  { key: "dose", label: "Dosage (as prescribed / on the label)", type: "text", placeholder: "e.g. 1 capsule" },
  { key: "time", label: "Time", type: "time" },
  { key: "reminder", label: "Reminder time", type: "time" },
  { key: "days", label: "Days (empty = every day)", type: "days" },
  { key: "color", label: "Pill colour", type: "select", options: [{ value: "#fde68a", label: "Yellow" }, { value: "#c4b5fd", label: "Lilac" }, { value: "#f9a8d4", label: "Pink" }, { value: "#7dd3fc", label: "Blue" }, { value: "#ffffff", label: "White" }, { value: "#86efac", label: "Green" }] },
  { key: "notes", label: "Notes", type: "textarea" },
];

function Pill({ s, onEdit }: { s: Item; onEdit: () => void }) {
  const logs = useLogs(); const today = todayKey();
  const on = has(logs, s.id, today); const sched = scheduledOn(s, today);
  const c = s.data.color ?? "#c4b5fd";
  return (
    <motion.div layout className={cx("glass-inset relative flex flex-col items-center p-4 text-center transition", on && "border-accent/50 shadow-glow", !sched && "opacity-50")}>
      <div className="absolute right-1.5 top-1.5"><ItemMenu id={s.id} onEdit={onEdit} /></div>
      <button onClick={() => toggleLog(s.id)} role="checkbox" aria-checked={on} aria-label={`${s.title} taken`} className="group mt-2 flex flex-col items-center">
        <div className={cx("relative h-9 w-20 rounded-full transition duration-300", on ? "rotate-[-20deg] scale-110" : "rotate-[-30deg] group-hover:rotate-[-20deg]")} style={{ background: `linear-gradient(90deg, ${c} 50%, #f5f3ff 50%)`, boxShadow: `0 6px 24px -6px ${c}, inset 0 2px 4px rgba(255,255,255,.7), inset 0 -3px 6px rgba(0,0,0,.25)` }}>
          <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-white/60" />
        </div>
        <div className="mt-4 font-semibold">{s.title}</div>
        <div className="text-xs text-white/50">{s.data.dose ?? ""}{s.data.time ? ` · ${fmtTime(s.data.time)}` : ""}</div>
        <span className={cx("mt-3 rounded-full px-3 py-1 text-xs font-bold transition", on ? "bg-accent text-white" : "bg-white/10 text-white/60")}>{on ? "Taken ✓" : sched ? "Not taken" : "Not today"}</span>
      </button>
      {s.data.reminder && <Bell size={12} className="absolute left-3 top-3 text-white/40" aria-label="Reminder set" />}
      <div className="mt-3 flex gap-1">{range(addDays(today, -6), 7).map((d) => <span key={d} title={fmt(d, { weekday: "short" })} className={cx("h-1.5 w-1.5 rounded-full", has(logs, s.id, d) ? "bg-accent" : "bg-white/15")} />)}</div>
    </motion.div>
  );
}

export default function Supplements() {
  const items = useCollection("supplements", null);
  const logs = useLogs();
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const today = todayKey();
  const due = items.filter((i) => scheduledOn(i, today));
  const taken = due.filter((i) => has(logs, i.id, today)).length;
  const Section = ({ slot, icon, label }: { slot: string; icon: React.ReactNode; label: string }) => {
    const l = items.filter((i) => (i.data.slot ?? "morning") === slot);
    return (
      <Card title={label} icon={icon} action={<button className="btn-ghost h-8" onClick={() => setAdding(slot)}><Plus size={14} />Add</button>}>
        {l.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{l.map((s) => <Pill key={s.id} s={s} onEdit={() => setEditing(s)} />)}</div> : <p className="text-sm text-white/50">No {label.toLowerCase()} yet.</p>}
      </Card>
    );
  };
  return (
    <div>
      <PageHeader title="Supplements" tagline={`${taken} of ${due.length} taken today · ${rate(logs, items, 7)}% this week`} actions={<button className="btn-primary" onClick={() => setAdding("morning")}><Plus size={16} />Add supplement</button>} />
      <p className="mb-4 rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3 text-xs text-white/55">This tracker records what <b>you</b> take. It never suggests supplements or doses — follow your doctor's or the label's instructions.</p>
      {items.length ? <div className="grid gap-4 lg:grid-cols-2"><Section slot="morning" icon={<Sun size={13} />} label="Morning supplements" /><Section slot="evening" icon={<Moon size={13} />} label="Evening supplements" /></div>
        : <Empty icon={<Plus />} title="Add your first supplement" hint="Name, dosage and time are up to you." action={<button className="btn-primary" onClick={() => setAdding("morning")}>Add supplement</button>} />}
      <ItemForm open={!!adding} onClose={() => setAdding(null)} collection="supplements" fields={FIELDS} defaults={{ slot: adding }} title="New supplement" titleLabel="Name" />
      <ItemForm open={!!editing} onClose={() => setEditing(null)} collection="supplements" fields={FIELDS} item={editing} title="Edit supplement" titleLabel="Name" />
    </div>
  );
}
