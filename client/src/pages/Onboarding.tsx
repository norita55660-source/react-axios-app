import { useState } from "react";
import { Modal, Check } from "../components/ui";
import { updateSettings, updateProfile, createItems, useUser } from "../lib/store";
import { PRESET_ROUTINE } from "../lib/presets";
import { THEMES } from "./themes";

export default function Onboarding() {
  const user = useUser();
  const [name, setName] = useState(user?.name ?? "");
  const [theme, setTheme] = useState("orchid");
  const [prayers, setPrayers] = useState(true);
  const [routine, setRoutine] = useState(true);
  const finish = async () => {
    if (name && name !== user?.name) await updateProfile({ name });
    if (routine) await createItems(PRESET_ROUTINE);
    await updateSettings({ onboarded: true, theme, trackPrayers: prayers, currency: "MAD", weekStart: 1, waterGoal: 8, sleepGoal: 8 });
  };
  return (
    <Modal open onClose={() => updateSettings({ onboarded: true })} title="Welcome to My Life OS ✨" footer={<button className="btn-primary" onClick={finish}>Let's begin</button>}>
      <div className="space-y-5">
        <label className="block"><span className="label">What should I call you?</span><input className="input mt-2" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div>
          <span className="label">Pick your vibe</span>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {THEMES.map((t) => (
              <button key={t.id} onClick={() => { setTheme(t.id); document.documentElement.dataset.theme = t.id; }} className={`rounded-2xl border p-3 text-left text-sm font-semibold transition ${theme === t.id ? "border-white/60 shadow-glow" : "border-white/10"}`} style={{ background: t.preview }}>{t.label}</button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-3"><Check checked={prayers} onChange={setPrayers} label="Track the five daily prayers" /><span className="text-sm">Track the five daily prayers</span></label>
        <label className="flex items-center gap-3"><Check checked={routine} onChange={setRoutine} label="Add starter morning & evening routine" /><span className="text-sm">Add a starter morning & evening routine (you can edit it)</span></label>
        <p className="text-xs text-white/45">Currency defaults to Moroccan dirham (MAD); change it anytime in Settings.</p>
      </div>
    </Modal>
  );
}
