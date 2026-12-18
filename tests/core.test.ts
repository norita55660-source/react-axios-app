import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuick } from "../client/src/lib/parse";
import { occurrences } from "../client/src/lib/recur";
import { streak, bestStreak, rate, pct } from "../client/src/lib/stats";
import { sum, money } from "../client/src/lib/money";
import { prayerTimes } from "../client/src/lib/prayer";
import { addDays, todayKey, startOfWeek, diffDays, toKey } from "../client/src/lib/dates";
import type { Item } from "../client/src/lib/store";

const item = (data: Record<string, unknown>, extra: Partial<Item> = {}): Item => ({ id: extra.id ?? Math.random().toString(36), collection: "events", parent_id: null, title: "x", data, done: false, done_at: null, position: 0, created_at: "2020-01-01T00:00:00Z", updated_at: "", ...extra });
// Thursday 17 Dec 2026, 09:00 local
const REF = new Date(2026, 11, 17, 9, 0);

test("parse: 'Pilates thu 12pm' becomes a timed event on the next Thursday", () => {
  const [p] = parseQuick("Pilates thu 12pm", REF);
  assert.equal(p.kind, "event");
  assert.equal(p.title.toLowerCase(), "pilates");
  assert.equal(p.time, "12:00");
  const d = new Date(p.date! + "T00:00"); assert.equal(d.getDay(), 4);
  assert.equal(p.category, "sport");
});

test("parse: French time '18h30' and 'demain'", () => {
  const [p] = parseQuick("dentiste demain 18h30", REF);
  assert.equal(p.time, "18:30");
  assert.equal(p.date, "2026-12-18");
});

test("parse: a line without date or time is a task", () => {
  const [p] = parseQuick("buy birthday gift for Sara", REF);
  assert.equal(p.kind, "task");
  assert.equal(p.date, null);
});

test("parse: 'every day 6pm' repeats daily", () => {
  const [p] = parseQuick("walk every day 6pm", REF);
  assert.equal(p.repeat, "daily");
  assert.equal(p.time, "18:00");
});

test("recur: weekly event, exdates and until are respected", () => {
  const e = item({ date: "2026-12-01", repeat: "weekly", time: "10:00", exdates: ["2026-12-15"], until: "2026-12-29" });
  const occ = occurrences([e], "2026-11-25", "2027-01-31").map((o) => o.date);
  assert.deepEqual(occ, ["2026-12-01", "2026-12-08", "2026-12-22", "2026-12-29"]);
});

test("recur: weekdays skip Saturday and Sunday", () => {
  const e = item({ date: "2026-12-14", repeat: "weekdays" });
  const occ = occurrences([e], "2026-12-14", "2026-12-20");
  assert.equal(occ.length, 5);
});

test("stats: streak counts consecutive completed days, today optional", () => {
  const t = todayKey();
  const logs = new Map<string, number>([[`h|${addDays(t, -1)}`, 1], [`h|${addDays(t, -2)}`, 1], [`h|${addDays(t, -4)}`, 1]]);
  assert.equal(streak(logs, "h"), 2);
  logs.set(`h|${t}`, 1);
  assert.equal(streak(logs, "h"), 3);
  assert.equal(bestStreak(logs, "h", 10), 3);
});

test("stats: scheduled days are skipped, not counted as misses", () => {
  const t = todayKey();
  const sched = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== new Date(addDays(t, -1) + "T00:00").getDay());
  const h = item({ days: sched }, { id: "h" });
  const logs = new Map<string, number>([[`h|${t}`, 1], [`h|${addDays(t, -2)}`, 1]]);
  assert.equal(streak(logs, "h", h), 2);
});

test("stats: completion rate", () => {
  const t = todayKey();
  const a = item({}, { id: "a" }), b = item({}, { id: "b" });
  const logs = new Map<string, number>([[`a|${t}`, 1]]);
  assert.equal(rate(logs, [a, b], 1), 50);
  assert.equal(pct(1, 3), 33);
  assert.equal(pct(0, 0), 0);
});

test("money: sums without floating point drift and formats MAD", () => {
  assert.equal(sum([0.1, 0.2]), 0.3);
  assert.equal(sum([19.99, 0.01, -5]), 15);
  assert.match(money(1234.5, "MAD"), /1[\s,.\u202f\u00a0]?234[.,]50/);
});

test("dates: week start and day differences", () => {
  assert.equal(startOfWeek("2026-12-17", 1), "2026-12-14");
  assert.equal(startOfWeek("2026-12-17", 0), "2026-12-13");
  assert.equal(diffDays("2027-01-01", "2026-12-17"), 15);
  assert.equal(toKey(new Date(2026, 0, 5)), "2026-01-05");
});

test("prayer: times for Casablanca are ordered and plausible", () => {
  const t = prayerTimes("2026-12-17", { lat: 33.5731, lng: -7.5898, method: "morocco", madhab: "shafi" })!;
  assert.ok(t, "times computed");
  const order = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
  for (let i = 1; i < order.length; i++) assert.ok(t[order[i]] > t[order[i - 1]], `${order[i]} after ${order[i - 1]}`);
  // Mid-December in Casablanca: Fajr ~06:3x, Maghrib ~17:3x (local clock of the test machine may differ, so check spacing instead)
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const span = m(t.maghrib) - m(t.fajr);
  assert.ok(span > 600 && span < 700, `fajr→maghrib ${span} min`);
});

test("prayer: no location → null (never guessed)", () => {
  assert.equal(prayerTimes("2026-12-17", {}), null);
});
