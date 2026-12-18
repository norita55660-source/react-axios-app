import { getState, type Item } from "./store";
import { todayKey, nowMinutes, minutes, addDays, fmtTime } from "./dates";
import { occurrences } from "./recur";
import { prayerTimes, PRAYERS } from "./prayer";
import { scheduledOn, has } from "./stats";

export type NotifType = "events" | "tasks" | "habits" | "supplements" | "prayers" | "studies" | "goals" | "routines";
export const NOTIF_TYPES: { id: NotifType; label: string }[] = [
  { id: "events", label: "Calendar events" }, { id: "tasks", label: "Task reminders" }, { id: "studies", label: "Study & exam reminders" },
  { id: "prayers", label: "Prayer times" }, { id: "supplements", label: "Supplements" }, { id: "habits", label: "Habits" },
  { id: "routines", label: "Routines & beauty steps" }, { id: "goals", label: "Goal deadlines" },
];
export interface Reminder { key: string; type: NotifType; title: string; body: string; at: number; url: string }

/** Everything due to remind today, computed from real data. `at` = minutes since midnight. */
export function remindersFor(day = todayKey()): Reminder[] {
  const { items, logs, user } = getState();
  const s = user?.settings ?? {};
  const top = (c: string) => items.filter((i) => i.collection === c && !i.parent_id);
  const out: Reminder[] = [];
  for (const o of occurrences(top("events"), day, day)) {
    const start = minutes(o.time);
    if (start == null) continue;
    const before = Number(o.item.data.reminder ?? 10);
    if (o.item.data.reminder === "none") continue;
    out.push({ key: `ev:${o.item.id}:${day}`, type: o.item.data.category === "study" || o.item.data.category === "university" ? "studies" : "events", title: o.item.title, body: `${before ? `In ${before} min` : "Now"} · ${fmtTime(o.time)}`, at: start - before, url: "/week" });
  }
  for (const t of top("tasks")) if (!t.done && t.data.due === day && t.data.reminder) out.push({ key: `task:${t.id}:${day}`, type: "tasks", title: t.title, body: "Task reminder", at: minutes(t.data.reminder)!, url: "/tasks" });
  const daily = (c: string, type: NotifType, url: string) => {
    for (const i of top(c)) {
      const t = minutes(i.data.reminder ?? i.data.time);
      if (t == null || !scheduledOn(i, day) || has(logs, i.id, day)) continue;
      out.push({ key: `${c}:${i.id}:${day}`, type, title: i.title, body: c === "supplements" && i.data.dose ? `Take ${i.data.dose}` : "Time for this", at: t, url });
    }
  };
  daily("habits", "habits", "/habits"); daily("supplements", "supplements", "/supplements"); daily("routine", "routines", "/routines");
  daily("skincare", "routines", "/beauty"); daily("haircare", "routines", "/beauty");
  const times = prayerTimes(day, s.prayer);
  if (times && s.trackPrayers !== false) for (const p of PRAYERS) if (!has(logs, `prayer:${p.id}`, day)) out.push({ key: `prayer:${p.id}:${day}`, type: "prayers", title: `${p.name} · ${p.ar}`, body: `Prayer time ${fmtTime(times[p.id])}`, at: minutes(times[p.id])!, url: "/prayers" });
  for (const e of top("exams")) if (e.data.date && (e.data.date === addDays(day, 1) || e.data.date === addDays(day, 7))) out.push({ key: `exam:${e.id}:${day}`, type: "studies", title: `Exam: ${e.title}`, body: e.data.date === addDays(day, 1) ? "Tomorrow — good luck!" : "In one week", at: 9 * 60, url: "/exams" });
  for (const g of top("goals")) if (!g.done && g.data.deadline && (g.data.deadline === day || g.data.deadline === addDays(day, 3))) out.push({ key: `goal:${g.id}:${day}`, type: "goals", title: `Goal deadline: ${g.title}`, body: g.data.deadline === day ? "Due today" : "Due in 3 days", at: 9 * 60, url: "/goals" });
  return out.sort((a, b) => a.at - b.at);
}

const FIRED = "lifeos.fired";
const fired = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(FIRED) ?? "{}"); } catch { return {}; } };
export const notifLog = (): Reminder[] => { try { return JSON.parse(localStorage.getItem("lifeos.notiflog") ?? "[]"); } catch { return []; } };

let swReg: ServiceWorkerRegistration | null = null;
export async function registerSW() {
  if (import.meta.env.VITE_TARGET !== "artifact" && "serviceWorker" in navigator) { try { swReg = await navigator.serviceWorker.register("/sw.js"); } catch { /* optional */ } }
}
export async function requestPermission() {
  if (!("Notification" in window)) return "unsupported" as const;
  return Notification.requestPermission();
}

/** Fires due reminders once each (while the app is open). Respects per-type preferences + browser permission. */
export function tick(onFire: (r: Reminder) => void) {
  const { user } = getState();
  if (!user) return;
  const prefs = user.settings.notifications ?? {};
  const now = nowMinutes();
  const f = fired();
  const today = todayKey();
  for (const r of remindersFor(today)) {
    if (prefs[r.type] === false || f[r.key] || r.at > now || now - r.at > 30) continue;
    f[r.key] = Date.now();
    onFire(r);
    const log = [r, ...notifLog()].slice(0, 50);
    localStorage.setItem("lifeos.notiflog", JSON.stringify(log));
    if ("Notification" in window && Notification.permission === "granted" && prefs.browser !== false) {
      const opts = { body: r.body, icon: "/icon.svg", tag: r.key, data: { url: r.url } };
      if (swReg) swReg.showNotification(r.title, opts); else new Notification(r.title, opts);
    }
  }
  // prune keys from old days
  for (const k of Object.keys(f)) if (Date.now() - f[k] > 3 * 864e5) delete f[k];
  localStorage.setItem(FIRED, JSON.stringify(f));
}
export type { Item };
