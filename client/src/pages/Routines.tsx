import { PageHeader, Card, Ring } from "../components/ui";
import { CollectionView } from "../components/CollectionView";
import { useCollection, useLogs, createItems } from "../lib/store";
import { todayKey } from "../lib/dates";
import { has, pct, rate, scheduledOn } from "../lib/stats";
import { PRESET_ROUTINE } from "../lib/presets";
import type { CollectionDef } from "../modules/defs";
import { SLOT_OPTIONS } from "../modules/defs";
import { Sunrise, Moon } from "lucide-react";

export const ROUTINE_DEF: CollectionDef = {
  id: "routine", label: "Routine steps", item: "step", mode: "daily", groupBy: "slot", titleLabel: "Step",
  fields: [{ key: "slot", label: "When", type: "select", options: SLOT_OPTIONS, default: "morning" }, { key: "reminder", label: "Reminder time", type: "time" }, { key: "days", label: "Days (empty = every day)", type: "days", hideInCard: true }, { key: "notes", label: "Notes", type: "textarea", hideInCard: true }],
};

export default function Routines() {
  const items = useCollection("routine", null);
  const logs = useLogs();
  const today = todayKey();
  const part = (slot: string) => { const l = items.filter((i) => (i.data.slot ?? "morning") === slot && scheduledOn(i, today)); return { l, v: pct(l.filter((i) => has(logs, i.id, today)).length, l.length) }; };
  const am = part("morning"), pm = part("evening");
  return (
    <div>
      <PageHeader title="Routines" tagline={`Completion this week: ${rate(logs, items, 7)}% · this month: ${rate(logs, items, 30)}%`}
        actions={!items.length ? <button className="btn-ghost" onClick={() => createItems(PRESET_ROUTINE)}>Add starter routine</button> : undefined} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <Card className="flex items-center gap-4"><Ring value={am.v} size={76} stroke={8}><Sunrise size={22} className="text-amber-200" /></Ring><div><div className="label">Morning routine</div><div className="h-display text-3xl">{am.v}%</div><div className="text-xs text-white/50">{am.l.filter((i) => has(logs, i.id, today)).length}/{am.l.length} steps</div></div></Card>
        <Card className="flex items-center gap-4"><Ring value={pm.v} size={76} stroke={8}><Moon size={22} className="text-lav" /></Ring><div><div className="label">Evening routine</div><div className="h-display text-3xl">{pm.v}%</div><div className="text-xs text-white/50">{pm.l.filter((i) => has(logs, i.id, today)).length}/{pm.l.length} steps</div></div></Card>
      </div>
      <CollectionView def={ROUTINE_DEF} />
      <p className="mt-4 text-center text-xs text-white/40">Checkboxes reset every day automatically; tap the dots to fix a past day. History is kept.</p>
    </div>
  );
}
