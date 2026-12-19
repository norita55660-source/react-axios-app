import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Plus, Search, Wallet } from "lucide-react";
import { PageHeader, Card, Modal, FieldWrap, Empty, Tabs, Bar, cx, Stat } from "../components/ui";
import { useCollection, useSettings, createItem, updateItem, type Item } from "../lib/store";
import { ItemMenu } from "../components/ItemMenu";
import { Bars, Donut, AreaTrend } from "../components/charts";
import { money, sum } from "../lib/money";
import { todayKey, fmt, monthKey, fromKey, toKey } from "../lib/dates";
import { pct } from "../lib/stats";

export const EXPENSE_CATS = ["Food & groceries", "Restaurants & cafés", "Transport", "Rent & bills", "Shopping", "Beauty & self-care", "Health", "Education", "Subscriptions", "Gifts", "Travel", "Outings", "Family", "Charity / sadaqa", "Other"];
export const INCOME_CATS = ["Salary", "Freelance", "Business", "Allowance", "Scholarship", "Gift", "Refund", "Other"];
const METHODS = ["Cash", "Card", "Transfer", "Other"];

const shiftMonth = (m: string, d: number) => { const x = fromKey(`${m}-01`); x.setMonth(x.getMonth() + d); return toKey(x).slice(0, 7); };

type TxForm = { title: string; type: "expense" | "income"; amount: string; date: string; category: string; method: string; notes: string };

function TxDialog({ open, onClose, item, type }: { open: boolean; onClose: () => void; item?: Item | null; type: "expense" | "income" }) {
  const init = (): TxForm => item ? { title: item.title, type: item.data.type ?? "expense", amount: String(item.data.amount ?? ""), date: item.data.date ?? todayKey(), category: item.data.category ?? "", method: item.data.method ?? "", notes: item.data.notes ?? "" }
    : { title: "", type, amount: "", date: todayKey(), category: "", method: "", notes: "" };
  const [f, setF] = useState<TxForm>(init);
  const [key, setKey] = useState("");
  const k = `${open}-${item?.id}-${type}`;
  if (k !== key) { setKey(k); if (open) setF(init()); }
  const amount = Math.round(Number(f.amount.replace(",", ".")) * 100) / 100;
  const valid = f.title.trim() && amount > 0 && f.date;
  const save = async () => {
    if (!valid) return;
    const data = { type: f.type, amount, date: f.date, category: f.category || "Other", method: f.method || undefined, notes: f.notes || undefined };
    if (item) await updateItem(item.id, { title: f.title.trim(), data, replaceData: true });
    else await createItem({ collection: "transactions", title: f.title.trim(), data });
    onClose();
  };
  const cats = f.type === "income" ? INCOME_CATS : EXPENSE_CATS;
  return (
    <Modal open={open} onClose={onClose} title={item ? "Edit transaction" : f.type === "income" ? "Add income" : "Add expense"} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!valid} onClick={save}>Save</button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Tabs value={f.type} onChange={(t) => setF({ ...f, type: t, category: "" })} tabs={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }]} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldWrap label="Description"><input autoFocus className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={f.type === "income" ? "e.g. June salary" : "e.g. Groceries"} /></FieldWrap>
          <FieldWrap label="Amount"><input className="input" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="0.00" /></FieldWrap>
          <FieldWrap label="Date"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></FieldWrap>
          <FieldWrap label="Category"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Choose…</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></FieldWrap>
          <FieldWrap label="Payment method"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="">—</option>{METHODS.map((c) => <option key={c}>{c}</option>)}</select></FieldWrap>
          <FieldWrap label="Notes"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></FieldWrap>
        </div>
        {f.amount && !(amount > 0) && <p className="text-xs text-rose-300">Enter an amount greater than 0.</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function Budgets({ month, expenses, cur }: { month: string; expenses: Item[]; cur: string }) {
  const budgets = useCollection("budgets", null);
  const [cat, setCat] = useState(""); const [limit, setLimit] = useState("");
  const add = () => {
    const l = Number(limit.replace(",", ".")); if (!cat || !(l > 0)) return;
    const ex = budgets.find((b) => b.data.category === cat);
    if (ex) updateItem(ex.id, { data: { limit: l } }); else createItem({ collection: "budgets", title: cat, data: { category: cat, limit: l } });
    setCat(""); setLimit("");
  };
  const spentFor = (c: string) => sum(expenses.filter((t) => t.data.category === c).map((t) => t.data.amount));
  return (
    <Card title={`Monthly budgets · ${fmt(`${month}-01`, { month: "long" })}`}>
      <div className="space-y-3">
        {budgets.map((b) => { const s = spentFor(b.data.category); const p = pct(s, b.data.limit); return (
          <div key={b.id}>
            <div className="mb-1 flex items-center justify-between gap-2 text-sm"><span className="font-semibold">{b.title}</span><span className={cx("text-xs", s > b.data.limit ? "text-rose-300" : "text-white/60")}>{money(s, cur)} / {money(b.data.limit, cur)}</span><ItemMenu id={b.id} /></div>
            <Bar thin value={Math.min(100, p)} className={s > b.data.limit ? "[&>div]:![background:rgb(251_113_133)]" : ""} />
            {s > b.data.limit && <div className="mt-0.5 text-[11px] text-rose-300">Over by {money(s - b.data.limit, cur)}</div>}
          </div>); })}
        {!budgets.length && <p className="text-sm text-white/50">Set a monthly limit per category to see how you're doing.</p>}
      </div>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <select className="input flex-1" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Budget category"><option value="">Category…</option>{EXPENSE_CATS.map((c) => <option key={c}>{c}</option>)}</select>
        <input className="input w-28" inputMode="decimal" placeholder="Limit" value={limit} onChange={(e) => setLimit(e.target.value)} aria-label="Monthly limit" />
        <button className="btn-primary" disabled={!cat || !(Number(limit.replace(",", ".")) > 0)}>Set</button>
      </form>
    </Card>
  );
}

export default function Finance() {
  const tx = useCollection("transactions", null);
  const cur = useSettings().currency ?? "MAD";
  const [month, setMonth] = useState(monthKey(todayKey()));
  const [dialog, setDialog] = useState<null | { type: "expense" | "income"; item?: Item }>(null);
  const [view, setView] = useState<"all" | "expense" | "income">("all");
  const [q, setQ] = useState("");
  const mt = useMemo(() => tx.filter((t) => String(t.data.date ?? "").startsWith(month)).sort((a, b) => String(b.data.date).localeCompare(String(a.data.date))), [tx, month]);
  const inc = mt.filter((t) => t.data.type === "income"); const exp = mt.filter((t) => t.data.type !== "income");
  const tIn = sum(inc.map((t) => t.data.amount)); const tOut = sum(exp.map((t) => t.data.amount));
  const prev = tx.filter((t) => String(t.data.date ?? "").startsWith(shiftMonth(month, -1)) && t.data.type !== "income");
  const prevOut = sum(prev.map((t) => t.data.amount));
  const balance = sum(tx.map((t) => (t.data.type === "income" ? 1 : -1) * (t.data.amount ?? 0)));
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((m) => {
    const l = tx.filter((t) => String(t.data.date ?? "").startsWith(m));
    return { m: fmt(`${m}-01`, { month: "short" }), Income: sum(l.filter((t) => t.data.type === "income").map((t) => t.data.amount)), Expenses: sum(l.filter((t) => t.data.type !== "income").map((t) => t.data.amount)) };
  });
  const byCat = Object.entries(exp.reduce<Record<string, number>>((a, t) => { const c = t.data.category ?? "Other"; a[c] = sum([a[c] ?? 0, t.data.amount]); return a; }, {})).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const daysIn = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  let run = 0;
  const daily = Array.from({ length: daysIn }, (_, i) => { const k = `${month}-${String(i + 1).padStart(2, "0")}`; run = sum([run, ...exp.filter((t) => t.data.date === k).map((t) => t.data.amount)]); return { d: String(i + 1), spent: run }; });
  const list = mt.filter((t) => (view === "all" || (view === "income" ? t.data.type === "income" : t.data.type !== "income")) && (!q || `${t.title} ${t.data.category} ${t.data.notes ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const diff = prevOut ? Math.round(((tOut - prevOut) / prevOut) * 100) : null;

  return (
    <div>
      <PageHeader eyebrow="Finance" title="Budget, income & spending" tagline={`All amounts in ${cur} — change currency in Settings.`}
        actions={<><button className="btn-primary" onClick={() => setDialog({ type: "expense" })}><ArrowUpRight size={15} />Expense</button><button className="btn-ghost" onClick={() => setDialog({ type: "income" })}><ArrowDownLeft size={15} />Income</button></>} />
      <div className="mb-4 flex items-center gap-2">
        <button className="btn-icon border border-white/15" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={16} /></button>
        <div className="h-display min-w-[10rem] text-center text-xl capitalize">{fmt(`${month}-01`, { month: "long", year: "numeric" })}</div>
        <button className="btn-icon border border-white/15" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={16} /></button>
        {month !== monthKey(todayKey()) && <button className="link text-sm" onClick={() => setMonth(monthKey(todayKey()))}>This month</button>}
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Income" value={<span className="text-emerald-300">{money(tIn, cur)}</span>} sub={`${inc.length} ${inc.length === 1 ? "entry" : "entries"}`} />
        <Stat label="Expenses" value={<span className="text-rose-300">{money(tOut, cur)}</span>} sub={diff === null ? `${exp.length} ${exp.length === 1 ? "entry" : "entries"}` : `${diff > 0 ? "+" : ""}${diff}% vs last month`} />
        <Stat label="Left this month" value={money(tIn - tOut, cur)} sub={tIn ? `${pct(tIn - tOut, tIn)}% saved` : undefined} />
        <Stat label="All-time balance" value={money(balance, cur)} sub="income − expenses" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card title="Transactions">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Tabs value={view} onChange={setView} tabs={[{ value: "all", label: "All" }, { value: "expense", label: "Expenses" }, { value: "income", label: "Income" }]} />
              <div className="relative min-w-[10rem] flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" /><input className="input pl-8" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search transactions" /></div>
            </div>
            {list.length ? (
              <div className="divide-y divide-white/5">
                {list.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 py-2.5">
                    <div className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-xl", t.data.type === "income" ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-400/15 text-rose-300")}>{t.data.type === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</div>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{t.title}</div><div className="text-xs text-white/50">{fmt(t.data.date, { day: "numeric", month: "short" })} · {t.data.category}{t.data.method ? ` · ${t.data.method}` : ""}</div></div>
                    <div className={cx("text-sm font-bold tabular-nums", t.data.type === "income" ? "text-emerald-300" : "text-white")}>{t.data.type === "income" ? "+" : "−"}{money(t.data.amount, cur)}</div>
                    <ItemMenu id={t.id} onEdit={() => setDialog({ type: t.data.type, item: t })} />
                  </div>
                ))}
              </div>
            ) : <Empty icon={<Wallet />} title={q ? "No matches" : "Nothing recorded this month"} hint={q ? undefined : "Add your income and expenses to see where your money goes."} action={!q ? <button className="btn-primary" onClick={() => setDialog({ type: "expense" })}><Plus size={15} />Add expense</button> : undefined} />}
          </Card>
          <Card title="Last 6 months"><Bars data={months} x="m" ys={[{ key: "Income", label: "Income", color: "#86efac" }, { key: "Expenses", label: "Expenses", color: "#ff4fc8" }]} format={(v) => money(v, cur, true)} /></Card>
          {exp.length > 0 && <Card title="Cumulative spending this month"><AreaTrend data={daily} x="d" y="spent" unit={` ${cur}`} /></Card>}
        </div>
        <div className="space-y-5">
          <Card title="Where it went">{byCat.length ? <><Donut data={byCat} format={(v) => money(v, cur)} /><div className="mt-2 space-y-1">{byCat.map((c) => <div key={c.name} className="flex justify-between text-sm"><span className="text-white/70">{c.name}</span><span className="font-semibold">{money(c.value, cur)} <span className="text-xs text-white/40">{pct(c.value, tOut)}%</span></span></div>)}</div></> : <p className="text-sm text-white/50">No expenses this month.</p>}</Card>
          <Budgets month={month} expenses={exp} cur={cur} />
        </div>
      </div>
      <TxDialog open={!!dialog} onClose={() => setDialog(null)} item={dialog?.item} type={dialog?.type ?? "expense"} />
    </div>
  );
}
