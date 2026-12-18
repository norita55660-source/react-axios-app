import type { Item } from "./store";
import { streak, has } from "./stats";
import { addDays, todayKey } from "./dates";
import { PRAYERS } from "./prayer";
import { sum } from "./money";

export interface Achievement { id: string; glyph: string; title: string; desc: string; color: string; unlocked: boolean; progress: number }

/** Achievements are computed from real data — nothing is granted by hand. */
export function achievements(items: Item[], logs: Map<string, number>): Achievement[] {
  const by = (c: string) => items.filter((i) => i.collection === c);
  const tasksDone = by("tasks").filter((t) => t.done).length;
  const habits = by("habits").filter((h) => h.data.type !== "quit");
  const bestHabit = Math.max(0, ...habits.map((h) => streak(logs, h.id, h)));
  let prayerRun = 0;
  for (let d = todayKey(); PRAYERS.every((p) => has(logs, `prayer:${p.id}`, d)); d = addDays(d, -1)) prayerRun++;
  if (!prayerRun) for (let d = addDays(todayKey(), -1); PRAYERS.every((p) => has(logs, `prayer:${p.id}`, d)); d = addDays(d, -1)) prayerRun++;
  const goalsDone = by("goals").filter((g) => g.done).length;
  const workouts = by("workouts").filter((w) => w.done).length;
  const saved = sum(by("deposits").map((d) => d.data.amount ?? 0));
  const journal = by("journal").length;
  const books = by("books").filter((b) => b.data.status === "done").length;
  const chapters = by("chapters").filter((c) => c.done).length;
  const mk = (id: string, glyph: string, title: string, desc: string, color: string, value: number, target: number): Achievement => ({ id, glyph, title, desc, color, unlocked: value >= target, progress: Math.min(100, Math.round((value / target) * 100)) });
  return [
    mk("first-task", "✓", "First step", "Complete your first task", "#ff4fc8", tasksDone, 1),
    mk("tasks-50", "⚡", "Getting things done", "Complete 50 tasks", "#f472b6", tasksDone, 50),
    mk("streak-7", "🔥", "On fire", "7-day habit streak", "#fb923c", bestHabit, 7),
    mk("streak-30", "💎", "Unstoppable", "30-day habit streak", "#a78bfa", bestHabit, 30),
    mk("prayer-7", "🌙", "Steadfast", "All 5 prayers, 7 days in a row", "#c4b5fd", prayerRun, 7),
    mk("goal-1", "🎯", "Dream achiever", "Complete a goal", "#fde68a", goalsDone, 1),
    mk("workout-10", "💪", "Strong", "Complete 10 workouts", "#7dd3fc", workouts, 10),
    mk("saved-1000", "💰", "Saver", "Save 1,000 in savings goals", "#86efac", saved, 1000),
    mk("journal-10", "✍️", "Storyteller", "Write 10 journal entries", "#f9a8d4", journal, 10),
    mk("book-1", "📚", "Bookworm", "Finish a book", "#5eead4", books, 1),
    mk("chapters-20", "🎓", "Scholar", "Complete 20 study chapters", "#c084fc", chapters, 20),
    mk("goals-5", "👑", "Main character", "Complete 5 goals", "#ffd166", goalsDone, 5),
  ];
}
