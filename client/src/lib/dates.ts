/** All planner dates are local-calendar strings "YYYY-MM-DD" (no timezone drift). */
export const pad = (n: number) => String(n).padStart(2, "0");
export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
export const todayKey = () => toKey(new Date());
export const addDays = (k: string, n: number) => { const d = fromKey(k); d.setDate(d.getDate() + n); return toKey(d); };
export const diffDays = (a: string, b: string) => Math.round((fromKey(a).getTime() - fromKey(b).getTime()) / 864e5);
export const weekday = (k: string) => fromKey(k).getDay(); // 0 = Sunday
export function startOfWeek(k: string, weekStart: number) { const wd = weekday(k); return addDays(k, -((wd - weekStart + 7) % 7)); }
export const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
export const monthKey = (k: string) => k.slice(0, 7);
export const minutes = (t?: string | null) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
export const fromMinutes = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
export const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

let LOCALE = "en-GB";
export const setLocale = (l: string) => { LOCALE = l; };
export const getLocale = () => LOCALE;
export const fmt = (k: string, o: Intl.DateTimeFormatOptions) => fromKey(k).toLocaleDateString(LOCALE, o);
export const fmtTime = (t?: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });
};
export const relDay = (k: string) => {
  const d = diffDays(k, todayKey());
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  if (d > 1 && d < 7) return fmt(k, { weekday: "long" });
  return fmt(k, { day: "numeric", month: "short" });
};
export const countdown = (k: string) => {
  const d = diffDays(k, todayKey());
  return d === 0 ? "today" : d > 0 ? `in ${d} day${d > 1 ? "s" : ""}` : `${-d} day${d < -1 ? "s" : ""} ago`;
};
