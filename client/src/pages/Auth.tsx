import { useState } from "react";
import { motion } from "framer-motion";
import { api } from "../lib/api";
import { setUser, loadData, type User } from "../lib/store";
import { Safe3D, Scene } from "../components/three/Lazy3D";
import { Spinner } from "../components/ui";
import { CalendarDays, Repeat, Target, Sparkles } from "lucide-react";

export default function Auth() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const { user } = await api<{ user: User }>(`/auth/${mode}`, { body: mode === "login" ? { email: f.email, password: f.password } : f });
      setUser(user); await loadData();
    } catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(false); }
  };
  return (
    <div className="relative grid min-h-full lg:grid-cols-2">
      <div className="pointer-events-none fixed inset-0"><Safe3D heavy fallback={null}><Scene /></Safe3D></div>
      <div className="relative hidden flex-col justify-center p-14 lg:flex">
        <img src="/icon.svg" className="mb-8 h-16 w-16 rounded-3xl shadow-glow" alt="" />
        <h1 className="h-display text-6xl leading-[1.05]">My Life OS</h1>
        <p className="mt-4 max-w-md text-lg text-white/65">Plan your life. Build your future. Become your best self.</p>
        <div className="mt-10 grid max-w-md gap-3">
          {[[CalendarDays, "Type “Pilates thu 12pm” — it's planned"], [Repeat, "Habits, routines, prayers & supplements with real streaks"], [Target, "Goals, vision board, studies, finance — all in one place"], [Sparkles, "An AI assistant that knows your planner"]].map(([I, t], i) => {
            const Icon = I as typeof CalendarDays;
            return <motion.div key={i} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 * i }} className="glass flex items-center gap-3 rounded-2xl px-4 py-3 text-sm"><Icon size={18} className="text-accent-soft" />{t as string}</motion.div>;
          })}
        </div>
      </div>
      <div className="relative flex items-center justify-center p-5">
        <motion.form onSubmit={submit} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass-strong w-full max-w-md p-7 sm:p-9">
          <div className="mb-6 lg:hidden"><img src="/icon.svg" className="mb-4 h-12 w-12 rounded-2xl" alt="" /><h1 className="h-display text-4xl">My Life OS</h1></div>
          <h2 className="h-display text-3xl">{mode === "login" ? "Welcome back" : "Create your space"}</h2>
          <p className="mb-6 mt-1 text-sm text-white/55">{mode === "login" ? "Sign in to your planner." : "Your data stays private to your account."}</p>
          <div className="space-y-3">
            {mode === "register" && <input className="input" placeholder="Your first name" autoComplete="given-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required aria-label="Name" />}
            <input className="input" type="email" placeholder="Email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required aria-label="Email" />
            <input className="input" type="password" placeholder={mode === "register" ? "Password (8+ characters)" : "Password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required aria-label="Password" />
          </div>
          {err && <p className="mt-3 rounded-xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200" role="alert">{err}</p>}
          <button className="btn-primary mt-6 w-full py-3 text-base" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />}{mode === "login" ? "Sign in" : "Create account"}</button>
          <p className="mt-5 text-center text-sm text-white/55">
            {mode === "login" ? "New here? " : "Already have an account? "}
            <button type="button" className="link font-semibold" onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(null); }}>{mode === "login" ? "Create an account" : "Sign in"}</button>
          </p>
        </motion.form>
      </div>
    </div>
  );
}
