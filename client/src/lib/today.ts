import { useMemo } from "react";
import { useStore, type Item } from "./store";
import { todayKey } from "./dates";
import { occurrences, type Occurrence } from "./recur";
import { scheduledOn, has, pct } from "./stats";
import { PRAYERS, prayerTimes } from "./prayer";

/** Every daily-tracked collection: their checkboxes live in per-day logs. */
export const DAILY_COLLECTIONS = ["habits", "routine", "supplements", "skincare", "haircare"];

export interface TodaySnapshot {
  day: string; tasks: Item[]; overdue: Item[]; events: Occurrence[];
  routine: Item[]; supplements: Item[]; habits: Item[]; beauty: Item[];
  prayers: { id: string; name: string; time: string | null; done: boolean }[];
  done: number; total: number; progress: number;
  parts: { label: string; done: number; total: number }[];
}

export function useToday(day = todayKey()): TodaySnapshot {
  const items = useStore((s) => s.items);
  const logs = useStore((s) => s.logs);
  const prayerCfg = useStore((s) => s.user?.settings.prayer);
  const trackPrayers = useStore((s) => s.user?.settings.trackPrayers !== false);
  return useMemo(() => {
    const by = (c: string) => items.filter((i) => i.collection === c && !i.parent_id);
    const tasks = by("tasks").filter((t) => t.data.due === day || (t.done && t.done_at?.slice(0, 10) === day && !t.data.due));
    const overdue = day === todayKey() ? by("tasks").filter((t) => !t.done && t.data.due && t.data.due < day) : [];
    const events = occurrences(by("events"), day, day);
    const sched = (c: string) => by(c).filter((i) => scheduledOn(i, day));
    const routine = sched("routine"), supplements = sched("supplements"), habits = sched("habits"), beauty = [...sched("skincare"), ...sched("haircare")];
    const times = prayerTimes(day, prayerCfg);
    const prayers = trackPrayers ? PRAYERS.map((p) => ({ id: p.id, name: p.name, time: times?.[p.id] ?? null, done: has(logs, `prayer:${p.id}`, day) })) : [];
    const cnt = (l: Item[]) => ({ done: l.filter((i) => has(logs, i.id, day)).length, total: l.length });
    const parts = [
      { label: "Tasks", done: tasks.filter((t) => t.done).length + overdue.filter((t) => t.done).length, total: tasks.length + overdue.length },
      { label: "Habits", ...cnt(habits) },
      { label: "Routines", ...cnt(routine) },
      { label: "Supplements", ...cnt(supplements) },
      { label: "Beauty", ...cnt(beauty) },
      { label: "Prayers", done: prayers.filter((p) => p.done).length, total: prayers.length },
    ].filter((p) => p.total > 0);
    const done = parts.reduce((a, p) => a + p.done, 0), total = parts.reduce((a, p) => a + p.total, 0);
    return { day, tasks, overdue, events, routine, supplements, habits, beauty, prayers, done, total, progress: pct(done, total), parts };
  }, [items, logs, prayerCfg, trackPrayers, day]);
}
