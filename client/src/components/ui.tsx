import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check as CheckIcon, X, Star, Upload, Loader2, Plus } from "lucide-react";
import clsx from "clsx";
import { uploadImage } from "../lib/api";
import { toast } from "../lib/store";

export const cx = clsx;

export function Card({ children, className, title, icon, action, pad = true, ...rest }: { children?: ReactNode; className?: string; title?: ReactNode; icon?: ReactNode; action?: ReactNode; pad?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <section className={cx("glass", pad && "p-5", className)} {...rest}>
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          <h3 className="label flex items-center gap-2">{icon}{title}</h3>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, tagline, actions, eyebrow }: { title: ReactNode; tagline?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="label mb-1">{eyebrow}</div>}
        <h1 className="h-display text-4xl leading-tight text-white md:text-5xl">{title}</h1>
        {tagline && <p className="mt-1 text-white/60">{tagline}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** The heart of the app: a real, independent, keyboard-accessible checkbox with a satisfying animation. */
export function Check({ checked, onChange, size = 22, label, className }: { checked: boolean; onChange: (v: boolean) => void; size?: number; label?: string; className?: string }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={checked} aria-label={label}
      onClick={(e) => { e.stopPropagation(); onChange(!checked); if (!checked && navigator.vibrate) navigator.vibrate(8); }}
      className={cx("relative shrink-0 rounded-full border-2 transition-all duration-200", checked ? "border-transparent" : "border-white/35 hover:border-accent-soft", className)}
      style={{ width: size, height: size, background: checked ? "linear-gradient(135deg, rgb(var(--accent)), rgb(var(--accent-2)))" : "transparent", boxShadow: checked ? "0 0 14px rgb(var(--accent) / .6)" : undefined }}
    >
      <AnimatePresence>
        {checked && (
          <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 500, damping: 22 }} className="absolute inset-0 grid place-items-center text-white">
            <CheckIcon size={size * 0.62} strokeWidth={3.2} />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export function Ring({ value, size = 64, stroke = 7, children, className }: { value: number; size?: number; stroke?: number; children?: ReactNode; className?: string }) {
  const id = useId();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className={cx("relative inline-grid place-items-center", className)} style={{ width: size, height: size }} role="img" aria-label={`${Math.round(v)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <defs><linearGradient id={id}><stop offset="0" stopColor="rgb(var(--accent))" /><stop offset="1" stopColor="rgb(var(--accent-2))" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.1)" strokeWidth={stroke} fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={`url(#${id})`} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v / 100) }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ filter: "drop-shadow(0 0 6px rgb(var(--accent) / .6))" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children ?? <span className="text-sm font-bold">{Math.round(v)}%</span>}</div>
    </div>
  );
}

export function Bar({ value, className, thin }: { value: number; className?: string; thin?: boolean }) {
  return (
    <div className={cx("overflow-hidden rounded-full bg-white/10", thin ? "h-1.5" : "h-2.5", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className="h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(100, value))}%` }} transition={{ duration: 0.7 }}
        style={{ background: "linear-gradient(90deg, rgb(var(--accent-2)), rgb(var(--accent)))", boxShadow: "0 0 12px rgb(var(--accent) / .5)" }} />
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div role="dialog" aria-modal="true" initial={{ y: 40, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 30, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className={cx("glass-strong flex max-h-[92dvh] w-full flex-col rounded-b-none bg-ink-900/90 sm:rounded-3xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <h2 className="h-display text-xl">{title}</h2>
              <button className="btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
            {footer && <div className="pb-safe flex justify-end gap-2 border-t border-white/10 px-5 py-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function FieldWrap({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-white/60">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-white/40">{hint}</span>}
    </label>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode }[]; className?: string }) {
  const id = useId();
  return (
    <div className={cx("no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-white/10 bg-black/20 p-1", className)} role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)} className={cx("relative whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition", value === t.value ? "text-white" : "text-white/55 hover:text-white")}>
          {value === t.value && <motion.span layoutId={id} className="absolute inset-0 rounded-full bg-white/15 shadow-glow" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
          <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-white/15 px-6 py-10 text-center">
      {icon && <div className="mb-1 grid h-14 w-14 place-items-center rounded-2xl bg-white/[.07] text-accent-soft animate-floaty">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {hint && <p className="max-w-sm text-sm text-white/55">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Stars({ value, onChange, size = 16 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  return (
    <div className="inline-flex gap-0.5" role={onChange ? "radiogroup" : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => onChange?.(n === value ? 0 : n)} className="disabled:cursor-default">
          <Star size={size} className={n <= value ? "fill-amber-300 text-amber-300" : "text-white/25"} />
        </button>
      ))}
    </div>
  );
}

const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];
export function DaysPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="flex gap-1.5">
      {[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const on = value.includes(d);
        return <button type="button" key={d} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])} className={cx("h-9 w-9 rounded-full text-xs font-bold transition", on ? "bg-accent text-white shadow-glow" : "bg-white/10 text-white/60 hover:bg-white/20")}>{DAY_LABELS[d]}</button>;
      })}
    </div>
  );
}

export function TagsInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [t, setT] = useState("");
  const add = () => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(""); };
  return (
    <div className="input flex flex-wrap items-center gap-1.5 py-2">
      {value.map((v) => <span key={v} className="chip">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}><X size={11} /></button></span>)}
      <input className="min-w-[6rem] flex-1 bg-transparent outline-none" value={t} placeholder={placeholder ?? "Type and press Enter"} onChange={(e) => setT(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !t && value.length) onChange(value.slice(0, -1)); }} />
    </div>
  );
}

/** Shows the whole photo (never cropped): the picture sits on a blurred copy of itself, so any shape fills the frame nicely. */
export function PhotoFrame({ src, className, children, dim }: { src: string; className?: string; children?: ReactNode; dim?: boolean }) {
  return (
    <div className={cx("relative overflow-hidden bg-black/40", className)}>
      <img src={src} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" loading="lazy" />
      <img src={src} alt="" className={cx("relative h-full w-full object-contain transition", dim && "opacity-60 saturate-50")} loading="lazy" />
      {children}
    </div>
  );
}

/** Pick a photo. The preview is big (the photo is what matters); the buttons stay small underneath. `round` for a profile photo. */
export function ImageInput({ value, onChange, className, round }: { value?: string | null; onChange: (url: string | null) => void; className?: string; round?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = () => ref.current?.click();
  return (
    <div className={cx("flex min-w-0 flex-col gap-2", round && "items-start", className)}>
      {round ? (
        <button type="button" onClick={pick} className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full" aria-label={value ? "Replace photo" : "Upload photo"}>
          {value ? <img src={value} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full w-full place-items-center bg-white/10 text-white/40"><Upload size={18} /></div>}
          {busy && <div className="absolute inset-0 grid place-items-center bg-black/50"><Loader2 className="animate-spin" size={18} /></div>}
        </button>
      ) : value ? (
        <button type="button" onClick={pick} className="block w-full overflow-hidden rounded-2xl border border-white/10" aria-label="Replace photo">
          <PhotoFrame src={value} className="aspect-[4/3] max-h-72 w-full">
            {busy && <div className="absolute inset-0 grid place-items-center bg-black/50"><Loader2 className="animate-spin" size={20} /></div>}
          </PhotoFrame>
        </button>
      ) : (
        <button type="button" onClick={pick} disabled={busy} className="grid aspect-[4/3] max-h-56 w-full place-items-center rounded-2xl border border-dashed border-white/20 bg-white/[.04] text-white/50 transition hover:border-accent-soft hover:text-white/80">
          {busy ? <Loader2 className="animate-spin" size={22} /> : <span className="flex flex-col items-center gap-1.5 text-sm"><Upload size={22} />Add a photo</span>}
        </button>
      )}
      {(value || round) && (
        <div className="flex min-w-0 flex-wrap gap-2">
          <button type="button" className="btn-ghost px-3 py-1.5 text-xs" disabled={busy} onClick={pick}><Upload size={13} />{value ? "Replace" : "Upload"}</button>
          {value && <button type="button" className="btn-ghost px-3 py-1.5 text-xs text-rose-200" onClick={() => onChange(null)}>Remove</button>}
        </div>
      )}
      <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        setBusy(true);
        try { onChange((await uploadImage(f)).url); } catch (err) { toast(err instanceof Error ? err.message : "Upload failed", "error"); } finally { setBusy(false); }
      }} />
    </div>
  );
}

export function Spinner({ className }: { className?: string }) { return <Loader2 className={cx("animate-spin text-accent-soft", className)} />; }

export function Stat({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cx("glass-inset p-4", className)}>
      <div className="label">{label}</div>
      <div className="h-display mt-1 text-3xl">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-white/50">{sub}</div>}
    </div>
  );
}

/** Inline "add" input used across checklists. */
export function AddInline({ placeholder, onAdd, className, autoFocus }: { placeholder: string; onAdd: (title: string) => void; className?: string; autoFocus?: boolean }) {
  const [v, setV] = useState("");
  return (
    <form className={cx("flex items-center gap-2 rounded-2xl border border-dashed border-white/15 px-3 py-2 focus-within:border-accent/50", className)} onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onAdd(v.trim()); setV(""); } }}>
      <Plus size={16} className="text-white/40" />
      <input autoFocus={autoFocus} className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/35" placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} aria-label={placeholder} />
      {v && <button className="text-xs font-semibold text-accent-soft">Add</button>}
    </form>
  );
}

/** In-app confirmation (window.confirm is blocked inside the claude.ai frame). Mount <ConfirmHost /> once. */
let pendingConfirm: ((q: { text: string; resolve: (v: boolean) => void } | null) => void) | null = null;
export function askConfirm(text: string): Promise<boolean> {
  return new Promise((resolve) => { if (pendingConfirm) pendingConfirm({ text, resolve }); else resolve(false); });
}
export function ConfirmHost() {
  const [q, setQ] = useState<{ text: string; resolve: (v: boolean) => void } | null>(null);
  useEffect(() => { pendingConfirm = setQ; return () => { pendingConfirm = null; }; }, []);
  const done = (v: boolean) => { q?.resolve(v); setQ(null); };
  return (
    <Modal open={!!q} onClose={() => done(false)} title="Are you sure?" footer={<><button className="btn-ghost" onClick={() => done(false)}>Cancel</button><button className="btn-primary" autoFocus onClick={() => done(true)}>Continue</button></>}>
      <p className="text-sm text-white/75">{q?.text}</p>
    </Modal>
  );
}
