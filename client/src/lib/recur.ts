import type { Item } from "./store";
import { addDays, diffDays, weekday, minutes } from "./dates";

export type Repeat = "none" | "daily" | "weekdays" | "weekly" | "monthly";
export interface Occurrence { item: Item; date: string; time: string | null; end: string | null; recurring: boolean }

/** Expand events (data.date, data.repeat, data.until, data.exdates) into dated occurrences within [from, to]. */
export function occurrences(events: Item[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (const e of events) {
    const d = e.data;
    if (!d.date) continue;
    const repeat: Repeat = d.repeat ?? "none";
    const ex: string[] = d.exdates ?? [];
    const push = (date: string) => { if (!ex.includes(date)) out.push({ item: e, date, time: d.time ?? null, end: d.end ?? null, recurring: repeat !== "none" }); };
    if (repeat === "none") { if (d.date >= from && d.date <= to) push(d.date); continue; }
    const start = d.date > from ? d.date : from;
    const last = d.until && d.until < to ? d.until : to;
    for (let k = start; k <= last; k = addDays(k, 1)) {
      if (k < d.date) continue;
      const wd = weekday(k);
      const ok = repeat === "daily" || (repeat === "weekdays" && wd > 0 && wd < 6) || (repeat === "weekly" && diffDays(k, d.date) % 7 === 0) || (repeat === "monthly" && k.slice(8) === d.date.slice(8));
      if (ok) push(k);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (minutes(a.time) ?? -1) - (minutes(b.time) ?? -1));
}

export const CATEGORIES: Record<string, { label: string; color: string }> = {
  work: { label: "Work", color: "#f59ec4" },
  study: { label: "Study", color: "#a78bfa" },
  university: { label: "University", color: "#c084fc" },
  sport: { label: "Sport", color: "#7dd3fc" },
  family: { label: "Family", color: "#fb923c" },
  social: { label: "Social", color: "#f472b6" },
  self: { label: "Me time", color: "#fde68a" },
  health: { label: "Health", color: "#86efac" },
  other: { label: "Other", color: "#e9d5ff" },
};
export const catColor = (c?: string) => CATEGORIES[c ?? "other"]?.color ?? CATEGORIES.other.color;
