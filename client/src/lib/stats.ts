import type { Item } from "./store";
import { addDays, todayKey, weekday } from "./dates";

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
type Logs = Map<string, number>;
export const has = (logs: Logs, key: string, day: string) => logs.has(`${key}|${day}`);

/** Is a recurring item scheduled on this day? data.days = [0..6] (0 = Sun). Empty/undefined = every day. */
export const scheduledOn = (it: Item, day: string) => {
  const days: number[] | undefined = it.data.days;
  return !days || days.length === 0 || days.includes(weekday(day));
};

/** Current streak of consecutive scheduled days completed (today counts if done, otherwise starts yesterday). */
export function streak(logs: Logs, key: string, it?: Item, today = todayKey()) {
  let n = 0;
  let d = has(logs, key, today) ? today : addDays(today, -1);
  for (let i = 0; i < 800; i++) {
    if (it && !scheduledOn(it, d)) { d = addDays(d, -1); continue; }
    if (!has(logs, key, d)) break;
    n++; d = addDays(d, -1);
  }
  return n;
}
export function bestStreak(logs: Logs, key: string, days = 365, it?: Item) {
  let best = 0, cur = 0;
  for (let i = days; i >= 0; i--) {
    const d = addDays(todayKey(), -i);
    if (it && !scheduledOn(it, d)) continue;
    if (has(logs, key, d)) best = Math.max(best, ++cur); else cur = 0;
  }
  return best;
}
/** Completion rate over the last n days for a set of daily items. */
export function rate(logs: Logs, items: Item[], days: number, end = todayKey()) {
  let done = 0, total = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(end, -i);
    for (const it of items) {
      const from = [it.created_at.slice(0, 10), it.data?.start as string | undefined].filter(Boolean).sort()[0]!;
      if (from > d || !scheduledOn(it, d)) continue;
      total++; if (has(logs, it.id, d)) done++;
    }
  }
  return pct(done, total);
}
