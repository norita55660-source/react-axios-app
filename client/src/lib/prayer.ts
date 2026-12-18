import { CalculationMethod, Coordinates, Madhab, PrayerTimes, type CalculationParameters } from "adhan";
import { fromKey, pad } from "./dates";
import type { Settings } from "./store";

export const PRAYERS = [
  { id: "fajr", name: "Fajr", ar: "الفجر" },
  { id: "dhuhr", name: "Dhuhr", ar: "الظهر" },
  { id: "asr", name: "Asr", ar: "العصر" },
  { id: "maghrib", name: "Maghrib", ar: "المغرب" },
  { id: "isha", name: "Isha", ar: "العشاء" },
] as const;
export type PrayerId = (typeof PRAYERS)[number]["id"];

export const METHODS: Record<string, { label: string; make: () => CalculationParameters }> = {
  morocco: {
    label: "Morocco — Habous (Fajr 19°, Isha 17°)",
    make: () => { const p = CalculationMethod.Other(); p.fajrAngle = 19; p.ishaAngle = 17; p.methodAdjustments = { ...p.methodAdjustments, dhuhr: 5, maghrib: 5 }; return p; },
  },
  mwl: { label: "Muslim World League", make: () => CalculationMethod.MuslimWorldLeague() },
  egyptian: { label: "Egyptian General Authority", make: () => CalculationMethod.Egyptian() },
  karachi: { label: "University of Islamic Sciences, Karachi", make: () => CalculationMethod.Karachi() },
  ummalqura: { label: "Umm al-Qura, Makkah", make: () => CalculationMethod.UmmAlQura() },
  dubai: { label: "Dubai", make: () => CalculationMethod.Dubai() },
  isna: { label: "ISNA (North America)", make: () => CalculationMethod.NorthAmerica() },
  moonsighting: { label: "Moonsighting Committee", make: () => CalculationMethod.MoonsightingCommittee() },
  kuwait: { label: "Kuwait", make: () => CalculationMethod.Kuwait() },
  qatar: { label: "Qatar", make: () => CalculationMethod.Qatar() },
  singapore: { label: "Singapore", make: () => CalculationMethod.Singapore() },
  turkey: { label: "Turkey (Diyanet)", make: () => CalculationMethod.Turkey() },
  tehran: { label: "Tehran", make: () => CalculationMethod.Tehran() },
};

/** Returns HH:MM local times for the five prayers, or null when no location is configured. */
export function prayerTimes(day: string, cfg: Settings["prayer"]): Record<PrayerId, string> | null {
  if (cfg?.lat == null || cfg?.lng == null) return null;
  const params = (METHODS[cfg.method ?? "morocco"] ?? METHODS.morocco).make();
  params.madhab = cfg.madhab === "hanafi" ? Madhab.Hanafi : Madhab.Shafi;
  const off = cfg.offsets ?? {};
  params.adjustments = { ...params.adjustments, fajr: off.fajr ?? 0, dhuhr: off.dhuhr ?? 0, asr: off.asr ?? 0, maghrib: off.maghrib ?? 0, isha: off.isha ?? 0 };
  const d = fromKey(day);
  const pt = new PrayerTimes(new Coordinates(cfg.lat, cfg.lng), d, params);
  const f = (t: Date) => `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  return { fajr: f(pt.fajr), dhuhr: f(pt.dhuhr), asr: f(pt.asr), maghrib: f(pt.maghrib), isha: f(pt.isha) };
}
