import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Bell, Download, Upload, Trash2, Check as CheckIcon } from "lucide-react";
import { PageHeader, Card, FieldWrap, ImageInput, cx, Modal, askConfirm } from "../components/ui";
import { useUser, useSettings, updateSettings, updateProfile, toast, loadSession, setUser } from "../lib/store";
import { api, IS_ARTIFACT } from "../lib/api";
import { THEMES } from "./themes";
import { CURRENCIES } from "../lib/money";
import { MODULES } from "../modules/defs";
import { WIDGETS, DEFAULT_WIDGETS } from "./widgets";
import { NOTIF_TYPES, requestPermission } from "../lib/notify";
import { DEFAULT_MOBILE } from "../components/Layout";

const LOCALES = [{ id: "en-GB", label: "English (UK) — 18/12/2026" }, { id: "en-US", label: "English (US) — 12/18/2026" }, { id: "fr-FR", label: "Français" }, { id: "fr-MA", label: "Français (Maroc)" }, { id: "ar-MA", label: "العربية (المغرب)" }, { id: "es-ES", label: "Español" }];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2">
      <span><span className="text-sm font-medium">{label}</span>{hint && <span className="block text-xs text-white/50">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cx("relative h-6 w-11 shrink-0 rounded-full transition", on ? "bg-accent shadow-glow" : "bg-white/15")}>
        <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all", on ? "left-[22px]" : "left-0.5")} />
      </button>
    </label>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section id={id} className="scroll-mt-24"><Card title={title}>{children}</Card></section>;
}

function Profile() {
  const user = useUser()!;
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: "", next: "" });
  const changePw = async () => {
    try { await api("/me/password", { body: pw }); toast("Password updated"); setPw({ current: "", next: "" }); }
    catch (e) { toast(e instanceof Error ? e.message : "Failed", "error"); }
  };
  return (
    <Section id="profile" title="Profile">
      <div className="flex flex-col gap-5 sm:flex-row">
        <div className="w-32 shrink-0"><ImageInput value={user.avatar} onChange={(avatar) => updateProfile({ avatar })} className="aspect-square rounded-full" /></div>
        <div className="flex-1 space-y-3">
          <FieldWrap label="Name"><div className="flex gap-2"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn-primary" disabled={!name.trim() || name === user.name} onClick={() => updateProfile({ name: name.trim() })}>Save</button></div></FieldWrap>
          {!IS_ARTIFACT && <FieldWrap label="Email"><input className="input opacity-60" value={user.email} disabled /></FieldWrap>}
        </div>
      </div>
      {IS_ARTIFACT ? <p className="mt-5 border-t border-white/10 pt-4 text-xs text-white/50">Your planner is private to your Claude account: only you can open your data, on any device where you're signed in to Claude.</p> : <form className="mt-5 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); changePw(); }}>
        <input type="password" autoComplete="current-password" className="input" placeholder="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} aria-label="Current password" />
        <input type="password" autoComplete="new-password" className="input" placeholder="New password (8+ characters)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} aria-label="New password" />
        <button className="btn-ghost" disabled={!pw.current || pw.next.length < 8}>Change password</button>
      </form>}
    </Section>
  );
}

function Notifications() {
  const s = useSettings();
  const prefs = s.notifications ?? {};
  const [perm, setPerm] = useState<string>("Notification" in window ? Notification.permission : "unsupported");
  const set = (k: string, v: boolean) => updateSettings({ notifications: { ...prefs, [k]: v } });
  return (
    <Section id="notifications" title="Notifications">
      <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-white/5 p-3 text-sm">
        <Bell size={16} className="text-accent-soft" />
        <span className="flex-1">{perm === "granted" ? "Browser notifications are allowed." : perm === "denied" ? "Browser notifications are blocked — allow them in your browser's site settings." : perm === "unsupported" ? "This browser doesn't support notifications; reminders appear in the bell menu." : "Allow browser notifications to get reminders as pop-ups."}</span>
        {perm === "default" && <button className="btn-primary py-1.5" onClick={async () => setPerm(await requestPermission())}>Allow</button>}
      </div>
      <Toggle on={prefs.browser !== false} onChange={(v) => set("browser", v)} label="Show pop-up notifications" hint="When off, reminders only appear in the in-app bell." />
      <div className="mt-2 grid gap-x-8 border-t border-white/10 pt-2 sm:grid-cols-2">
        {NOTIF_TYPES.map((t) => <Toggle key={t.id} on={prefs[t.id] !== false} onChange={(v) => set(t.id, v)} label={t.label} />)}
      </div>
      <p className="mt-3 text-xs text-white/45">Reminders fire while My Life OS is open in a tab (or installed as an app and running). Times come from each item's reminder field.</p>
    </Section>
  );
}

function Widgets() {
  const s = useSettings();
  const saved: { id: string; hidden?: boolean }[] = s.widgets?.length ? s.widgets : DEFAULT_WIDGETS.map((id) => ({ id }));
  const all: { id: string; hidden?: boolean }[] = [...saved.filter((w) => WIDGETS[w.id]), ...DEFAULT_WIDGETS.filter((id) => !saved.some((w) => w.id === id)).map((id) => ({ id, hidden: true }))];
  return (
    <Section id="widgets" title="Dashboard widgets">
      <div className="grid gap-x-8 sm:grid-cols-2">{all.map((w) => <Toggle key={w.id} on={!w.hidden} label={WIDGETS[w.id].label} onChange={(v) => updateSettings({ widgets: all.map((x) => (x.id === w.id ? { ...x, hidden: !v } : x)) })} />)}</div>
      <p className="mt-2 text-xs text-white/45">Reorder widgets with “Customize” on the dashboard. <button className="link" onClick={() => updateSettings({ widgets: [] })}>Reset to default</button></p>
    </Section>
  );
}

function Navigation() {
  const s = useSettings();
  const hidden = s.hiddenModules ?? [];
  const pins = s.mobileNav?.length ? s.mobileNav : DEFAULT_MOBILE;
  const mods = MODULES.filter((m) => m.id !== "settings");
  return (
    <Section id="sidebar" title="Sidebar & mobile menu">
      <p className="mb-2 text-sm text-white/60">Hide modules you don't use. Pin up to 4 to the mobile bottom bar.</p>
      <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
        {mods.map((m) => { const I = m.icon; const shown = !hidden.includes(m.id); const pinned = pins.includes(m.id); return (
          <div key={m.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-white/5">
            <I size={15} className="text-white/60" /><span className={cx("flex-1 text-sm", !shown && "text-white/35 line-through")}>{m.label}</span>
            <button className={cx("chip py-0.5 text-[11px]", pinned && "border-accent/60 bg-accent/20 text-white")} disabled={!pinned && pins.length >= 4} onClick={() => updateSettings({ mobileNav: pinned ? pins.filter((x) => x !== m.id) : [...pins, m.id] })} aria-pressed={pinned}>{pinned ? "Pinned" : "Pin"}</button>
            <button className="chip py-0.5 text-[11px]" onClick={() => updateSettings({ hiddenModules: shown ? [...hidden, m.id] : hidden.filter((x) => x !== m.id) })} aria-pressed={!shown}>{shown ? "Hide" : "Show"}</button>
          </div>); })}
      </div>
    </Section>
  );
}

function DataSection() {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false); const [confirm, setConfirm] = useState("");
  const exportData = async () => {
    const data = await api("/export");
    if (IS_ARTIFACT) {
      try { const { artifactDownload } = await import("../lib/artifactBackend"); await artifactDownload(`my-life-os-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2)); toast("Backup saved"); }
      catch (e) { toast(e instanceof Error ? e.message : "Download refused", "error"); }
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `my-life-os-backup-${new Date().toISOString().slice(0, 10)}.json` }); a.click(); URL.revokeObjectURL(url);
  };
  const importData = async (f?: File) => {
    if (!f) return;
    if (!(await askConfirm("Restoring a backup REPLACES all the data currently in your account. Continue?"))) { if (file.current) file.current.value = ""; return; }
    setBusy(true);
    try {
      const json = JSON.parse(await f.text());
      const r = await api<{ items: number; logs: number }>("/import", { body: json });
      await loadSession(); toast(`Restored ${r.items} items and ${r.logs} history entries`);
    } catch (e) { toast(e instanceof SyntaxError ? "That file isn't a valid backup" : e instanceof Error ? e.message : "Import failed", "error"); }
    finally { setBusy(false); if (file.current) file.current.value = ""; }
  };
  return (
    <Section id="data" title="Your data">
      <div className="flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={exportData}><Download size={15} />Export backup (JSON)</button>
        <button className="btn-ghost" disabled={busy} onClick={() => file.current?.click()}><Upload size={15} />{busy ? "Restoring…" : "Restore a backup"}</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => importData(e.target.files?.[0])} />
      </div>
      <p className="mt-2 text-xs text-white/45">Restoring a backup replaces everything currently in your account. Uploaded images are referenced, not embedded, in the JSON.</p>
      <div className="mt-5 border-t border-white/10 pt-4"><button className="btn-ghost text-rose-200" onClick={() => setDel(true)}><Trash2 size={15} />{IS_ARTIFACT ? "Erase all my data" : "Delete my account"}</button></div>
      <Modal open={del} onClose={() => setDel(false)} title="Delete your account?" footer={<><button className="btn-ghost" onClick={() => setDel(false)}>Cancel</button><button className="btn-primary !bg-rose-500" disabled={confirm !== "DELETE"} onClick={async () => { await api("/me", { method: "DELETE" }); if (IS_ARTIFACT) { setDel(false); setConfirm(""); await loadSession(); toast("All your data was erased"); } else setUser(null); }}>Delete forever</button></>}>
        <p className="text-sm text-white/70">This permanently deletes your account, every item, history and uploaded image. Export a backup first if you want to keep anything.</p>
        <FieldWrap label='Type "DELETE" to confirm'><input className="input mt-2" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></FieldWrap>
      </Modal>
    </Section>
  );
}

export default function SettingsPage() {
  const s = useSettings();
  const loc = useLocation();
  useEffect(() => { if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: "smooth" }); }, [loc.hash]);
  const motionReduced = s.motion === "reduced";
  return (
    <div>
      <PageHeader eyebrow="Settings" title="Make it yours" />
      <nav className="no-scrollbar mb-5 flex gap-1.5 overflow-x-auto">{[["profile", "Profile"], ["appearance", "Appearance"], ["widgets", "Widgets"], ["sidebar", "Sidebar"], ["notifications", "Notifications"], ["calendar", "Calendar & region"], ["data", "Data"]].map(([id, l]) => <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }} className="chip whitespace-nowrap py-1 text-xs">{l}</a>)}</nav>
      <div className="mx-auto max-w-4xl space-y-5">
        <Profile />
        <Section id="appearance" title="Appearance">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {THEMES.map((t) => (
              <button key={t.id} onClick={() => updateSettings({ theme: t.id })} className={cx("relative overflow-hidden rounded-2xl border p-3 text-left transition", (s.theme ?? "orchid") === t.id ? "border-white/60 shadow-glow" : "border-white/10 hover:border-white/30")} aria-pressed={(s.theme ?? "orchid") === t.id}>
                <div className="mb-2 h-14 rounded-xl" style={{ background: t.preview }} />
                <span className="text-sm font-semibold">{t.label}</span>
                {(s.theme ?? "orchid") === t.id && <CheckIcon size={16} className="absolute right-3 top-3" />}
              </button>
            ))}
          </div>
          <div className="mt-4 border-t border-white/10 pt-2">
            <Toggle on={!motionReduced} onChange={(v) => updateSettings({ motion: v ? "full" : "reduced" })} label="Animations" hint="Your device's “reduce motion” setting is always respected." />
            <Toggle on={s.enable3d !== false} onChange={(v) => updateSettings({ enable3d: v })} label="3D scenes" hint="Floating glass background, 3D progress orb and badges. Turn off on slower devices." />
          </div>
        </Section>
        <Widgets />
        <Navigation />
        <Notifications />
        <Section id="calendar" title="Calendar & region">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldWrap label="Week starts on"><select className="input" value={s.weekStart ?? 1} onChange={(e) => updateSettings({ weekStart: Number(e.target.value) })}>{[1, 0, 6].map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}</select></FieldWrap>
            <FieldWrap label="Day view starts at"><select className="input" value={s.dayStartHour ?? 6} onChange={(e) => updateSettings({ dayStartHour: Number(e.target.value) })}>{Array.from({ length: 12 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select></FieldWrap>
            <FieldWrap label="Currency"><select className="input" value={s.currency ?? "MAD"} onChange={(e) => updateSettings({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></FieldWrap>
            <FieldWrap label="Date & number format" hint="The interface text is in English; this changes how dates, times and amounts are written."><select className="input" value={s.locale ?? "en-GB"} onChange={(e) => updateSettings({ locale: e.target.value })}>{LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></FieldWrap>
            <FieldWrap label="Daily water goal (glasses)"><input type="number" min={1} max={30} className="input" value={s.waterGoal ?? 8} onChange={(e) => Number(e.target.value) > 0 && updateSettings({ waterGoal: Number(e.target.value) })} /></FieldWrap>
            <FieldWrap label="Sleep goal (hours)"><input type="number" min={1} max={14} step={0.5} className="input" value={s.sleepGoal ?? 8} onChange={(e) => Number(e.target.value) > 0 && updateSettings({ sleepGoal: Number(e.target.value) })} /></FieldWrap>
          </div>
          <div className="mt-3 border-t border-white/10 pt-2">
            <Toggle on={s.trackPrayers !== false} onChange={(v) => updateSettings({ trackPrayers: v })} label="Track daily prayers" hint="Shows prayers on the dashboard and daily checklist. Location & calculation method are set on the Prayers page." />
          </div>
        </Section>
        <DataSection />
      </div>
    </div>
  );
}
