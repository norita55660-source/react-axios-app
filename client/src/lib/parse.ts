import * as chrono from "chrono-node";
import { toKey, pad } from "./dates";
import type { Repeat } from "./recur";

export interface Parsed { kind: "event" | "task"; title: string; date: string | null; time: string | null; end: string | null; repeat: Repeat; category: string; }

const CAT_WORDS: [RegExp, string][] = [
  [/\b(gym|pilates|yoga|run|running|workout|sport|salle|footing|swim|fitness|course à pied|walk|marche)\b/i, "sport"],
  [/\b(exam|study|revise|révis\w*|cours|class|lecture|td|tp|chapter|chapitre|homework|devoir|lab)\b/i, "study"],
  [/\b(mom|mum|maman|dad|papa|family|famille|sister|brother|soeur|frère)\b/i, "family"],
  [/\b(dinner|lunch|brunch|party|friends|amis|café|coffee|drinks|outing|sortie|birthday|anniv\w*)\b/i, "social"],
  [/\b(meeting|réunion|call|work|client|boss|deadline|travail|shift|stage|internship)\b/i, "work"],
  [/\b(dentist|dentiste|doctor|médecin|pharmacy|therapy|checkup)\b/i, "health"],
  [/\b(spa|nails|ongles|hair|cheveux|skincare|facial|massage|journal|read|lire)\b/i, "self"],
];
export const guessCategory = (t: string) => CAT_WORDS.find(([re]) => re.test(t))?.[1] ?? "other";

/** Natural language quick add: "Pilates thu 12pm", "dentist tuesday 4pm", "walk every day 6pm", "sport lundi et mercredi 8h". */
export function parseQuick(input: string, ref = new Date()): Parsed[] {
  let text = input.trim();
  let repeat: Repeat = "none";
  const rep: [RegExp, Repeat][] = [
    [/\b(every ?day|daily|tous les jours|chaque jour)\b/i, "daily"],
    [/\b(every weekday|weekdays|en semaine)\b/i, "weekdays"],
    [/\b(every week|weekly|chaque semaine|toutes les semaines)\b/i, "weekly"],
    [/\b(every month|monthly|chaque mois)\b/i, "monthly"],
  ];
  for (const [re, r] of rep) if (re.test(text)) { repeat = r; text = text.replace(re, " "); }
  // "every monday" -> weekly
  const every = text.match(/\b(every|chaque|tous les)\s+(?=(mon|tue|wed|thu|fri|sat|sun|lun|mar|mer|jeu|ven|sam|dim))/i);
  if (every) { repeat = "weekly"; text = text.replace(every[0], " "); }

  // French "8h" / "16h30" -> "8:00" so chrono understands, keep fr parser too
  text = text.replace(/\b(\d{1,2})h(\d{2})?\b/gi, (_m, h, m) => `${h}:${m ?? "00"}`);
  const results = [...chrono.parse(text, ref, { forwardDate: true }), ...chrono.fr.parse(text, ref, { forwardDate: true })];
  const best = results.sort((a, b) => b.text.length - a.text.length)[0];
  // multiple weekdays "monday and wednesday 8am" -> one weekly event per day
  const allDays = chrono.parse(text, ref, { forwardDate: true }).concat(chrono.fr.parse(text, ref, { forwardDate: true }));
  let title = text;
  for (const r of allDays) title = title.replace(r.text, " ");
  title = title.replace(/\b(at|à|on|le|et|and|from|de|to)\s*$/i, "").replace(/\s{2,}/g, " ").replace(/^\s*(at|on|le)\s+/i, "").trim();
  if (!title) title = input.trim();
  const category = guessCategory(input);
  if (!best) return [{ kind: "task", title, date: null, time: null, end: null, repeat, category }];

  const toTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const mk = (r: chrono.ParsedResult): Parsed => {
    const hasTime = r.start.isCertain("hour");
    return {
      kind: hasTime ? "event" : "task",
      title, date: toKey(r.start.date()), time: hasTime ? toTime(r.start.date()) : null,
      end: hasTime && r.end ? toTime(r.end.date()) : hasTime ? toTime(new Date(r.start.date().getTime() + 3600e3)) : null,
      repeat, category,
    };
  };
  const weekdayHits = allDays.filter((r) => r.start.isCertain("weekday") && !r.start.isCertain("hour"));
  const timed = allDays.find((r) => r.start.isCertain("hour"));
  if (weekdayHits.length > 1 && timed) {
    const seen = new Set<string>();
    return weekdayHits.map((w) => {
      const d = w.start.date(); d.setHours(timed.start.date().getHours(), timed.start.date().getMinutes());
      return { ...mk(timed), date: toKey(d), time: toTime(d), end: toTime(new Date(d.getTime() + 3600e3)), repeat: repeat === "none" ? "weekly" : repeat };
    }).filter((p) => !seen.has(p.date!) && seen.add(p.date!));
  }
  // combine "thu" + "12pm" found separately
  if (!best.start.isCertain("hour") && timed) {
    const d = best.start.date(); d.setHours(timed.start.date().getHours(), timed.start.date().getMinutes());
    return [{ ...mk(timed), date: toKey(d), time: toTime(d), end: toTime(new Date(d.getTime() + 3600e3)) }];
  }
  return [mk(best)];
}
