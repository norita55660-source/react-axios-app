import { useState } from "react";
import { PiggyBank, Plus, Trophy } from "lucide-react";
import { PageHeader, Card, Modal, FieldWrap, Empty, Ring, Stat, cx, ImageInput } from "../components/ui";
import { useCollection, useStore, useSettings, createItem, updateItem, deleteItem, type Item } from "../lib/store";
import { ItemMenu } from "../components/ItemMenu";
import { money, sum } from "../lib/money";
import { pct } from "../lib/stats";
import { todayKey, fmt, diffDays, countdown } from "../lib/dates";
import { AreaTrend } from "../components/charts";

type GoalForm = { title: string; target: string; deadline: string; image: string | null; notes: string };

function GoalDialog({ open, onClose, item }: { open: boolean; onClose: () => void; item?: Item | null }) {
  const init = (): GoalForm => ({ title: item?.title ?? "", target: item ? String(item.data.target ?? "") : "", deadline: item?.data.deadline ?? "", image: item?.data.image ?? null, notes: item?.data.notes ?? "" });
  const [f, setF] = useState<GoalForm>(init);
  const [k, setK] = useState("");
  const key = `${open}-${item?.id}`;
  if (key !== k) { setK(key); if (open) setF(init()); }
  const target = Number(f.target.replace(",", "."));
  const ok = f.title.trim() && target > 0;
  const save = async () => {
    if (!ok) return;
    const data = { target: Math.round(target * 100) / 100, deadline: f.deadline || undefined, image: f.image || undefined, notes: f.notes || undefined };
    if (item) await updateItem(item.id, { title: f.title.trim(), data, replaceData: true }); else await createItem({ collection: "savings_goals", title: f.title.trim(), data });
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={item ? "Edit savings goal" : "New savings goal"} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!ok} onClick={save}>Save</button></>}>
      <div className="space-y-4">
        <FieldWrap label="What are you saving for?"><input autoFocus className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Trip to Istanbul" /></FieldWrap>
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldWrap label="Target amount"><input className="input" inputMode="decimal" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></FieldWrap>
          <FieldWrap label="Deadline (optional)"><input type="date" className="input" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} /></FieldWrap>
        </div>
        <FieldWrap label="Picture (optional)"><ImageInput value={f.image} onChange={(image) => setF({ ...f, image })} /></FieldWrap>
        <FieldWrap label="Notes"><textarea className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></FieldWrap>
      </div>
    </Modal>
  );
}

function GoalCard({ g, cur, onEdit }: { g: Item; cur: string; onEdit: () => void }) {
  const items = useStore((s) => s.items);
  const deps = items.filter((i) => i.parent_id === g.id && i.collection === "deposits").sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
  const saved = sum(deps.map((d) => d.data.amount ?? 0));
  const target = g.data.target ?? 0; const v = pct(saved, target); const left = Math.max(0, target - saved);
  const [amt, setAmt] = useState(""); const [kind, setKind] = useState<"in" | "out">("in"); const [show, setShow] = useState(false);
  const daysLeft = g.data.deadline ? diffDays(g.data.deadline, todayKey()) : null;
  const perMonth = daysLeft && daysLeft > 0 && left > 0 ? left / Math.max(1, daysLeft / 30.44) : null;
  const add = () => {
    const n = Number(amt.replace(",", ".")); if (!(n > 0)) return;
    createItem({ collection: "deposits", parent_id: g.id, title: kind === "in" ? "Deposit" : "Withdrawal", data: { amount: kind === "in" ? n : -n, date: todayKey() } });
    setAmt("");
    if (kind === "in" && saved + n >= target && !g.done) updateItem(g.id, { done: true });
  };
  return (
    <div className="glass overflow-hidden">
      {g.data.image && <div className="relative h-32"><img src={g.data.image} alt="" className="h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-ink-900/90 to-transparent" /></div>}
      <div className="p-5">
        <div className="flex items-start gap-4">
          <Ring value={v} size={74} stroke={8}><span className="text-sm font-bold">{v}%</span></Ring>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{g.title} {saved >= target && target > 0 && <Trophy size={14} className="inline text-amber-300" />}</h3><ItemMenu id={g.id} onEdit={onEdit} /></div>
            <div className="text-2xl font-bold tabular-nums">{money(saved, cur)}</div>
            <div className="text-xs text-white/50">of {money(target, cur)} · {left > 0 ? `${money(left, cur)} to go` : "reached 🎉"}</div>
            {g.data.deadline && <div className="mt-1 text-xs text-white/60">{countdown(g.data.deadline)}{perMonth ? ` · ≈ ${money(Math.ceil(perMonth), cur)}/month needed` : ""}</div>}
          </div>
        </div>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value as "in")} aria-label="Deposit or withdrawal"><option value="in">+ Add</option><option value="out">− Take out</option></select>
          <input className="input flex-1" inputMode="decimal" placeholder="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Amount" />
          <button className="btn-primary" disabled={!(Number(amt.replace(",", ".")) > 0)}>Save</button>
        </form>
        {deps.length > 0 && <button className="link mt-3 text-xs" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"} history ({deps.length})</button>}
        {show && (
          <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {deps.map((d) => (
              <div key={d.id} className="group flex items-center justify-between rounded-lg px-2 py-1 text-sm hover:bg-white/5">
                <span className="text-white/60">{fmt(d.data.date, { day: "numeric", month: "short", year: "numeric" })}</span>
                <span className="flex items-center gap-2"><span className={cx("font-semibold tabular-nums", d.data.amount < 0 ? "text-rose-300" : "text-emerald-300")}>{d.data.amount < 0 ? "−" : "+"}{money(Math.abs(d.data.amount), cur)}</span>
                  <button className="text-xs text-white/40 opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => deleteItem(d.id)} aria-label="Delete entry">✕</button></span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Savings() {
  const goals = useCollection("savings_goals", null);
  const deposits = useCollection("deposits");
  const cur = useSettings().currency ?? "MAD";
  const [dialog, setDialog] = useState<null | { item?: Item }>(null);
  const ids = new Set(goals.map((g) => g.id));
  const mine = deposits.filter((d) => d.parent_id && ids.has(d.parent_id));
  const total = sum(mine.map((d) => d.data.amount ?? 0));
  const target = sum(goals.map((g) => g.data.target ?? 0));
  const sorted = [...mine].sort((a, b) => String(a.data.date).localeCompare(String(b.data.date)));
  let run = 0; const byDay = new Map<string, number>();
  for (const d of sorted) { run = sum([run, d.data.amount]); byDay.set(d.data.date, run); }
  const trend = [...byDay].map(([k, v]) => ({ d: fmt(k, { day: "numeric", month: "short" }), saved: v }));
  return (
    <div>
      <PageHeader eyebrow="Savings" title="Save for what matters" actions={<button className="btn-primary" onClick={() => setDialog({})}><Plus size={15} />New goal</button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total saved" value={money(total, cur)} />
        <Stat label="Total targets" value={money(target, cur)} sub={target ? `${pct(total, target)}% overall` : undefined} />
        <Stat label="Goals" value={goals.length} sub={`${goals.filter((g) => g.done).length} reached`} />
        <Stat label="This month" value={money(sum(mine.filter((d) => String(d.data.date).startsWith(todayKey().slice(0, 7))).map((d) => d.data.amount)), cur)} />
      </div>
      {goals.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{goals.map((g) => <GoalCard key={g.id} g={g} cur={cur} onEdit={() => setDialog({ item: g })} />)}</div>
      ) : <Empty icon={<PiggyBank />} title="No savings goals yet" hint="A trip, a laptop, an emergency fund — give it a name and a target." action={<button className="btn-primary" onClick={() => setDialog({})}>Create a goal</button>} />}
      {trend.length > 1 && <Card className="mt-5" title="Savings over time"><AreaTrend data={trend} x="d" y="saved" unit={` ${cur}`} /></Card>}
      <GoalDialog open={!!dialog} onClose={() => setDialog(null)} item={dialog?.item} />
    </div>
  );
}
