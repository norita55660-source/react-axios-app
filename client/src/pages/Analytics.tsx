import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { PageHeader, Card, Stat, Tabs, Empty } from "../components/ui";
import { useStore, useSettings } from "../lib/store";
import { AreaTrend, Bars, Lines } from "../components/charts";
import { todayKey, addDays, range, fmt, toKey, startOfWeek } from "../lib/dates";
import { pct, has, scheduledOn, rate, streak } from "../lib/stats";
import { PRAYERS } from "../lib/prayer";
import { money, sum } from "../lib/money";

const localDay = (iso?: string | null) => (iso ? toKey(new Date(iso)) : "");

export default function Analytics() {
  const items = useStore((s) => s.items);
  const logs = useStore((s) => s.logs);
  const settings = useSettings();
  const cur = settings.currency ?? "MAD";
  const [span, setSpan] = useState<"7" | "30" | "90">("30");
  const n = Number(span);
  const today = todayKey();
  const days = range(addDays(today, -(n - 1)), n);
  const label = (k: string) => fmt(k, n > 30 ? { day: "numeric", month: "short" } : { day: "numeric", month: "short" });

  const data = useMemo(() => {
    const by = (c: string) => items.filter((i) => i.collection === c);
    const tasks = by("tasks"); const habits = by("habits").filter((h) => h.data.type !== "quit");
    const routine = by("routine"); const supps = by("supplements");
    const daily = [...habits, ...routine, ...supps];
    const created = (i: { created_at: string }) => localDay(i.created_at);
    const perDay = days.map((d) => {
      const sched = daily.filter((i) => created(i) <= d && scheduledOn(i, d));
      const prayersDone = PRAYERS.filter((p) => has(logs, `prayer:${p.id}`, d)).length;
      return {
        d: label(d), key: d,
        tasks: tasks.filter((t) => t.done && localDay(t.done_at) === d).length,
        checklist: sched.length ? pct(sched.filter((i) => has(logs, i.id, d)).length, sched.length) : 0,
        prayers: pct(prayersDone, 5),
        water: logs.get(`water|${d}`) ?? 0,
        sleep: logs.get(`sleep|${d}`) ?? 0,
        mood: logs.get(`mood|${d}`) ?? null,
        study: sum(by("study_sessions").filter((s) => s.data.date === d).map((s) => s.data.minutes ?? 0)),
        spent: sum(by("transactions").filter((t) => t.data.date === d && t.data.type !== "income").map((t) => t.data.amount ?? 0)),
      };
    });
    const weeks = Array.from({ length: 12 }, (_, i) => startOfWeek(addDays(today, -7 * (11 - i)), settings.weekStart ?? 1)).map((w) => {
      const wd = range(w, 7).filter((d) => d <= today);
      return {
        w: fmt(w, { day: "numeric", month: "short" }),
        workouts: by("workouts").filter((x) => x.done && wd.includes(x.data.date)).length,
        studyH: Math.round(sum(by("study_sessions").filter((s) => wd.includes(s.data.date)).map((s) => s.data.minutes ?? 0)) / 6) / 10,
        tasks: tasks.filter((t) => t.done && wd.includes(localDay(t.done_at))).length,
      };
    });
    const habitRows = habits.map((h) => ({ id: h.id, title: h.title, rate: rate(logs, [h], n), streak: streak(logs, h.id, h) })).sort((a, b) => b.rate - a.rate);
    const prayerRows = PRAYERS.map((p) => ({ name: p.name, rate: pct(days.filter((d) => has(logs, `prayer:${p.id}`, d)).length, n) }));
    const totals = {
      tasksDone: perDay.reduce((a, d) => a + d.tasks, 0),
      checklistAvg: Math.round(perDay.reduce((a, d) => a + d.checklist, 0) / n),
      prayerAvg: Math.round(perDay.reduce((a, d) => a + d.prayers, 0) / n),
      studyH: Math.round(perDay.reduce((a, d) => a + d.study, 0) / 6) / 10,
      waterAvg: Math.round((perDay.reduce((a, d) => a + d.water, 0) / n) * 10) / 10,
      sleepAvg: (() => { const s = perDay.filter((d) => d.sleep); return s.length ? Math.round((s.reduce((a, d) => a + d.sleep, 0) / s.length) * 10) / 10 : null; })(),
      spent: sum(perDay.map((d) => d.spent)),
      moodAvg: (() => { const s = perDay.filter((d) => d.mood); return s.length ? Math.round((s.reduce((a, d) => a + (d.mood ?? 0), 0) / s.length) * 10) / 10 : null; })(),
      goalsDone: by("goals").filter((g) => g.done).length, goals: by("goals").length,
      empty: !items.length && !logs.size,
    };
    return { perDay, weeks, habitRows, prayerRows, totals, trackPrayers: settings.trackPrayers !== false };
  }, [items, logs, span, today, settings.weekStart, settings.trackPrayers]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = data.totals;
  if (t.empty) return <div><PageHeader eyebrow="Analytics" title="Your progress in numbers" /><Empty icon={<BarChart3 />} title="No data yet" hint="Check things off for a few days — every chart here is calculated from what you actually record." /></div>;
  return (
    <div>
      <PageHeader eyebrow="Analytics" title="Your progress in numbers" tagline="Calculated from your saved data — nothing estimated." actions={<Tabs value={span} onChange={setSpan} tabs={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Daily checklist" value={`${t.checklistAvg}%`} sub="habits, routine & supplements" />
        <Stat label="Tasks completed" value={t.tasksDone} />
        {data.trackPrayers ? <Stat label="Prayers on record" value={`${t.prayerAvg}%`} /> : <Stat label="Goals achieved" value={`${t.goalsDone}/${t.goals}`} />}
        <Stat label="Study time" value={`${t.studyH} h`} />
        <Stat label="Water / day" value={t.waterAvg} sub="glasses on average" />
        <Stat label="Sleep" value={t.sleepAvg ?? "—"} sub="hours on nights logged" />
        <Stat label="Mood" value={t.moodAvg ?? "—"} sub="average of 5" />
        <Stat label="Spent" value={money(t.spent, cur, true)} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Daily checklist completion"><AreaTrend data={data.perDay} x="d" y="checklist" unit="%" domain={[0, 100]} /></Card>
        <Card title="Tasks completed per day"><Bars data={data.perDay} x="d" ys={[{ key: "tasks", label: "Tasks" }]} /></Card>
        {data.trackPrayers && <Card title="Prayers by name"><Bars data={data.prayerRows} x="name" ys={[{ key: "rate", label: "% of days" }]} format={(v) => `${v}%`} /></Card>}
        <Card title="Water & sleep"><Lines data={data.perDay} x="d" ys={[{ key: "water", label: "Water (glasses)" }, { key: "sleep", label: "Sleep (h)" }]} /></Card>
        <Card title="Last 12 weeks"><Bars data={data.weeks} x="w" ys={[{ key: "tasks", label: "Tasks done" }, { key: "workouts", label: "Workouts" }, { key: "studyH", label: "Study hours" }]} /></Card>
        {data.perDay.some((d) => d.mood) && <Card title="Mood"><AreaTrend data={data.perDay.filter((d) => d.mood)} x="d" y="mood" domain={[1, 5]} /></Card>}
        <Card title="Habits ranking" className="lg:col-span-2">
          {data.habitRows.length ? (
            <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
              {data.habitRows.map((h) => (
                <div key={h.id} className="flex items-center gap-3 text-sm">
                  <span className="w-40 truncate font-medium">{h.title}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-accent-2 to-accent" style={{ width: `${h.rate}%` }} /></div>
                  <span className="w-10 text-right tabular-nums text-white/70">{h.rate}%</span>
                  <span className="w-14 text-right text-xs text-white/45">🔥 {h.streak}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-white/50">Add habits to see your ranking.</p>}
        </Card>
      </div>
    </div>
  );
}
