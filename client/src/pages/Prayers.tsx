import { useState } from "react";
import { MapPin, Navigation, Bell } from "lucide-react";
import { motion } from "framer-motion";
import { PageHeader, Card, Ring, cx, FieldWrap, Stat, askConfirm } from "../components/ui";
import { useLogs, toggleLog, useSettings, updateSettings, toast } from "../lib/store";
import { addDays, fmt, fmtTime, minutes, nowMinutes, range, todayKey } from "../lib/dates";
import { PRAYERS, METHODS, prayerTimes } from "../lib/prayer";
import { has, pct } from "../lib/stats";

// Quick picks (city-centre coordinates) — handy where the browser can't share location.
const CITIES: [string, number, number][] = [
  ["Casablanca", 33.5731, -7.5898], ["Rabat", 34.0209, -6.8416], ["Marrakech", 31.6295, -7.9811], ["Fès", 34.0331, -5.0003],
  ["Tanger", 35.7595, -5.834], ["Agadir", 30.4278, -9.5981], ["Meknès", 33.8935, -5.5473], ["Oujda", 34.6814, -1.9086],
  ["Kénitra", 34.261, -6.5802], ["Tétouan", 35.5785, -5.3684], ["Salé", 34.0531, -6.7985], ["El Jadida", 33.2316, -8.5007],
  ["Béni Mellal", 32.3373, -6.3498], ["Nador", 35.1681, -2.9335], ["Laâyoune", 27.1253, -13.1625], ["Mohammedia", 33.6866, -7.3829],
];

function LocationForm() {
  const s = useSettings(); const p = s.prayer ?? {};
  const [f, setF] = useState({ lat: p.lat?.toString() ?? "", lng: p.lng?.toString() ?? "", city: p.city ?? "" });
  const save = (extra: Record<string, unknown> = {}) => updateSettings({ prayer: { ...p, lat: f.lat === "" ? undefined : Number(f.lat), lng: f.lng === "" ? undefined : Number(f.lng), city: f.city, ...extra } });
  const locate = () => navigator.geolocation?.getCurrentPosition(
    (pos) => { const lat = +pos.coords.latitude.toFixed(4), lng = +pos.coords.longitude.toFixed(4); setF({ ...f, lat: String(lat), lng: String(lng) }); updateSettings({ prayer: { ...p, lat, lng, city: f.city || "My location" } }); toast("Location saved"); },
    () => toast("Couldn't get your location — enter it manually", "error"),
  );
  const off = p.offsets ?? {};
  return (
    <div className="space-y-4">
      <button className="btn-primary w-full" onClick={locate}><Navigation size={15} />Use my current location</button>
      <FieldWrap label="Or pick a city"><select className="input" value={CITIES.find((c) => c[0] === f.city) ? f.city : ""} onChange={(e) => { const c = CITIES.find((x) => x[0] === e.target.value); if (!c) return; setF({ city: c[0], lat: String(c[1]), lng: String(c[2]) }); updateSettings({ prayer: { ...p, city: c[0], lat: c[1], lng: c[2] } }); toast(`Location set to ${c[0]}`); }}><option value="">Choose a city…</option>{CITIES.map((c) => <option key={c[0]} value={c[0]}>{c[0]}</option>)}</select></FieldWrap>
      <div className="grid grid-cols-3 gap-2">
        <FieldWrap label="City"><input className="input" value={f.city} placeholder="Rabat" onChange={(e) => setF({ ...f, city: e.target.value })} onBlur={() => save()} /></FieldWrap>
        <FieldWrap label="Latitude"><input className="input" inputMode="decimal" value={f.lat} placeholder="34.02" onChange={(e) => setF({ ...f, lat: e.target.value })} onBlur={() => save()} /></FieldWrap>
        <FieldWrap label="Longitude"><input className="input" inputMode="decimal" value={f.lng} placeholder="-6.84" onChange={(e) => setF({ ...f, lng: e.target.value })} onBlur={() => save()} /></FieldWrap>
      </div>
      <FieldWrap label="Calculation method"><select className="input" value={p.method ?? "morocco"} onChange={(e) => updateSettings({ prayer: { ...p, method: e.target.value } })}>{Object.entries(METHODS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select></FieldWrap>
      <FieldWrap label="Asr (madhab)"><select className="input" value={p.madhab ?? "shafi"} onChange={(e) => updateSettings({ prayer: { ...p, madhab: e.target.value as "shafi" | "hanafi" } })}><option value="shafi">Standard (Shafi, Maliki, Hanbali)</option><option value="hanafi">Hanafi</option></select></FieldWrap>
      <div>
        <div className="mb-1.5 text-xs font-semibold text-white/60">Fine-tune (minutes) — match your local mosque</div>
        <div className="grid grid-cols-5 gap-1.5">{PRAYERS.map((pr) => <label key={pr.id} className="text-center text-[11px] text-white/50">{pr.name}<input type="number" className="input mt-1 px-1 text-center" value={off[pr.id] ?? 0} onChange={(e) => updateSettings({ prayer: { ...p, offsets: { ...off, [pr.id]: Number(e.target.value) || 0 } } })} /></label>)}</div>
      </div>
      <p className="text-xs text-white/40">Times are calculated on your device with the open-source <i>adhan</i> astronomical library. The Morocco preset follows the Habous ministry angles (Fajr 19°, Isha 17°) — use fine-tuning if your mosque differs.</p>
    </div>
  );
}

export default function Prayers() {
  const s = useSettings(); const logs = useLogs();
  const today = todayKey();
  const [day, setDay] = useState(today);
  const times = prayerTimes(day, s.prayer);
  const enabled = s.trackPrayers !== false;
  const doneDay = (d: string) => PRAYERS.filter((p) => has(logs, `prayer:${p.id}`, d)).length;
  const last30 = range(addDays(today, -29), 30);
  const monthPct = pct(last30.reduce((a, d) => a + doneDay(d), 0), 150);
  const nm = nowMinutes();
  const next = day === today && times ? PRAYERS.find((p) => minutes(times[p.id])! > nm) : undefined;
  let fullStreak = 0; for (let d = doneDay(today) === 5 ? today : addDays(today, -1); doneDay(d) === 5; d = addDays(d, -1)) fullStreak++;
  if (!enabled) return (
    <div><PageHeader title="Prayers" /><Card><p className="text-white/70">Prayer tracking is turned off.</p><button className="btn-primary mt-3" onClick={() => updateSettings({ trackPrayers: true })}>Turn on</button></Card></div>
  );
  return (
    <div>
      <PageHeader title="Prayers" tagline={s.prayer?.city ? <span className="flex items-center gap-1"><MapPin size={13} />{s.prayer.city}</span> : "Set your location for exact prayer times"} />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {range(addDays(today, -6), 7).map((d) => (
              <button key={d} onClick={() => setDay(d)} className={cx("flex flex-1 flex-col items-center rounded-2xl border py-2 text-xs transition", d === day ? "border-accent/60 bg-white/10 shadow-glow" : "border-white/10 bg-white/[.03]")}>
                <span className="text-white/50">{fmt(d, { weekday: "short" })}</span><span className="font-bold">{fmt(d, { day: "numeric" })}</span>
                <span className="mt-1 flex gap-0.5">{PRAYERS.map((p) => <span key={p.id} className={cx("h-1.5 w-1.5 rounded-full", has(logs, `prayer:${p.id}`, d) ? "bg-accent" : "bg-white/15")} />)}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            {PRAYERS.map((p, i) => {
              const on = has(logs, `prayer:${p.id}`, day);
              const isNext = next?.id === p.id;
              return (
                <motion.button key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} onClick={() => toggleLog(`prayer:${p.id}`, day)} role="checkbox" aria-checked={on} aria-label={`${p.name} prayed`}
                  className={cx("glass flex flex-row items-center gap-4 p-4 text-left transition sm:flex-col sm:py-6 sm:text-center", on && "border-accent/50 shadow-glow", isNext && !on && "ring-2 ring-accent/60")}>
                  <div className={cx("grid h-12 w-12 place-items-center rounded-full border-2 text-xl transition", on ? "border-transparent bg-gradient-to-br from-accent to-accent-2" : "border-white/25")}>{on ? "✓" : <span className="text-base text-white/60">{p.ar.slice(2, 4)}</span>}</div>
                  <div className="flex-1"><div className="h-display text-xl">{p.name}</div><div className="font-display text-lg text-white/60" dir="rtl">{p.ar}</div>
                    <div className="mt-1 text-sm font-semibold text-accent-soft">{times ? fmtTime(times[p.id]) : "—"}</div>{isNext && <div className="text-[11px] text-white/50">next</div>}</div>
                </motion.button>
              );
            })}
          </div>
          <Card title="Last 30 days">
            <div className="grid grid-cols-10 gap-1.5" style={{ gridTemplateColumns: "repeat(15, minmax(0, 1fr))" }}>
              {last30.map((d) => { const n = doneDay(d); return <button key={d} onClick={() => setDay(d)} title={`${fmt(d, { day: "numeric", month: "short" })}: ${n}/5`} className="aspect-square rounded-md" style={{ background: n ? `rgb(var(--accent) / ${0.15 + (n / 5) * 0.85})` : "rgba(255,255,255,.06)" }} />; })}
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card className="flex items-center gap-5"><Ring value={pct(doneDay(day), 5)} size={96} stroke={9}><div className="h-display text-2xl">{doneDay(day)}/5</div></Ring><div><div className="label">{day === today ? "Today" : fmt(day, { weekday: "long" })}</div><div className="mt-1 text-sm text-white/60">{next ? <>Next: <b>{next.name}</b> at {fmtTime(times![next.id])}</> : doneDay(day) === 5 ? "All five prayed. Alhamdulillah." : ""}</div></div></Card>
          <div className="grid grid-cols-2 gap-3"><Stat label="30-day" value={`${monthPct}%`} sub="prayers logged" /><Stat label="Full days streak" value={fullStreak} sub="5/5 in a row" /></div>
          <Card title="Location & method" icon={<MapPin size={13} />}><LocationForm /></Card>
          <Card title="Reminders" icon={<Bell size={13} />}>
            <label className="flex items-center justify-between text-sm">Notify me at each prayer time<input type="checkbox" className="h-5 w-5 accent-pink-400" checked={s.notifications?.prayers !== false} onChange={(e) => updateSettings({ notifications: { ...s.notifications, prayers: e.target.checked } })} /></label>
            <p className="mt-2 text-xs text-white/40">Allow browser notifications in Settings → Notifications.</p>
            <button className="btn-ghost mt-3 text-xs" onClick={async () => { if (await askConfirm("Stop tracking prayers? Your history is kept.")) updateSettings({ trackPrayers: false }); }}>Turn off prayer tracking</button>
          </Card>
        </div>
      </div>
    </div>
  );
}
