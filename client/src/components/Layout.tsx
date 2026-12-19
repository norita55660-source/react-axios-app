import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, Search, Menu, X, LogOut, Plus, ChevronLeft, MoreHorizontal } from "lucide-react";
import { MODULES, GROUPS, moduleById } from "../modules/defs";
import { useStore, useSettings, useToasts, setUser, type Item } from "../lib/store";
import { api, IS_ARTIFACT } from "../lib/api";
import { cx, Modal, ConfirmHost } from "./ui";
import { Safe3D, Scene } from "./three/Lazy3D";
import { remindersFor, notifLog, tick, registerSW, type Reminder } from "../lib/notify";
import { fmtTime, nowMinutes, relDay } from "../lib/dates";
import { QuickAdd } from "./QuickAdd";

export const COLLECTION_ROUTE: Record<string, string> = {
  tasks: "tasks", subtasks: "tasks", events: "week", habits: "habits", routine: "routines", supplements: "supplements",
  subjects: "studies", chapters: "studies", study_sessions: "studies", workouts: "fitness", workout_exercises: "fitness", exercises: "fitness", measurements: "fitness",
  health_notes: "health", transactions: "finance", budgets: "finance", savings_goals: "savings", deposits: "savings", goals: "goals", milestones: "goals",
  vision: "vision", journal: "journal", projects: "projects", project_tasks: "projects", books: "books", book_notes: "books", ai_messages: "assistant",
};
for (const m of MODULES) for (const c of m.collections ?? []) { COLLECTION_ROUTE[c.id] = m.id; if (c.children) COLLECTION_ROUTE[c.children.collection] = m.id; }

export const DEFAULT_MOBILE = ["dashboard", "day", "week", "habits"];

function Avatar({ size = 36 }: { size?: number }) {
  const user = useStore((s) => s.user);
  return user?.avatar ? <img src={user.avatar} alt="" className="rounded-full object-cover ring-2 ring-white/20" style={{ width: size, height: size }} /> :
    <div className="grid place-items-center rounded-full bg-gradient-to-br from-accent to-accent-2 font-bold ring-2 ring-white/20" style={{ width: size, height: size }}>{user?.name?.[0]?.toUpperCase() ?? "?"}</div>;
}

function Sidebar({ onNavigate, collapsed }: { onNavigate?: () => void; collapsed?: boolean }) {
  const hidden = useSettings().hiddenModules ?? [];
  const user = useStore((s) => s.user);
  return (
    <nav className="flex h-full flex-col" aria-label="Main">
      <div className="flex items-center gap-3 px-3 pb-5 pt-2">
        <img src="/icon.svg" alt="" className="h-10 w-10 rounded-2xl shadow-glow" />
        {!collapsed && <div><div className="h-display text-xl leading-none">My Life OS</div><div className="mt-1 text-[11px] text-white/50">Plan · Build · Become</div></div>}
      </div>
      <div className="no-scrollbar -mx-1 flex-1 space-y-4 overflow-y-auto px-1 pb-4">
        {GROUPS.map((g) => {
          const mods = MODULES.filter((m) => m.group === g && (!hidden.includes(m.id) || m.id === "settings"));
          if (!mods.length) return null;
          return (
            <div key={g}>
              {!collapsed && <div className="label mb-1 px-3 text-[10px] text-white/35">{g}</div>}
              {mods.map((m) => (
                <NavLink key={m.id} to={`/${m.id === "dashboard" ? "" : m.id}`} end onClick={onNavigate} title={m.label}
                  className={({ isActive }) => cx("relative flex items-center gap-3 rounded-2xl px-3 py-2 text-[14px] font-medium transition", isActive ? "text-white" : "text-white/60 hover:bg-white/[.06] hover:text-white")}>
                  {({ isActive }) => (<>
                    {isActive && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-2xl border border-white/20 bg-white/[.14] shadow-glow" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                    <m.icon size={17} className="relative shrink-0" />
                    {!collapsed && <span className="relative truncate">{m.label}</span>}
                  </>)}
                </NavLink>
              ))}
            </div>
          );
        })}
      </div>
      <NavLink to="/settings" onClick={onNavigate} className="glass-inset mt-2 flex items-center gap-3 p-2.5 hover:bg-white/[.06]">
        <Avatar /> {!collapsed && <div className="min-w-0"><div className="truncate text-sm font-semibold">{user?.name}</div><div className="truncate text-[11px] text-white/45">{user?.email}</div></div>}
      </NavLink>
    </nav>
  );
}

function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const items = useStore((s) => s.items);
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const parentOf = (i: Item) => (i.parent_id ? items.find((p) => p.id === i.parent_id) : undefined);
  const res = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const mods = MODULES.filter((m) => m.label.toLowerCase().includes(s)).map((m) => ({ id: m.id, title: m.label, sub: "Open page", to: `/${m.id === "dashboard" ? "" : m.id}` }));
    const its = items.filter((i) => i.collection !== "ai_messages" && (i.title.toLowerCase().includes(s) || String(i.data.notes ?? i.data.body ?? i.data.content ?? "").toLowerCase().includes(s))).slice(0, 30)
      .map((i) => { const route = COLLECTION_ROUTE[i.collection] ?? COLLECTION_ROUTE[parentOf(i)?.collection ?? ""] ?? "dashboard"; return { id: i.id, title: i.title, sub: `${moduleById(route)?.label ?? route}${parentOf(i) ? ` › ${parentOf(i)!.title}` : ""}`, to: `/${route}` }; });
    return [...mods, ...its];
  }, [q, items]);
  return (
    <Modal open={open} onClose={() => { onClose(); setQ(""); }} title="Search everything">
      <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
        <input autoFocus className="input pl-9" placeholder="Tasks, notes, goals, pages…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></div>
      <div className="mt-3 max-h-[55vh] space-y-1 overflow-y-auto">
        {res.map((r) => <button key={r.id} className="flex w-full flex-col rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => { nav(r.to); onClose(); setQ(""); }}><span className="font-semibold">{r.title}</span><span className="text-xs text-white/45">{r.sub}</span></button>)}
        {q && !res.length && <p className="py-6 text-center text-sm text-white/50">No results</p>}
      </div>
    </Modal>
  );
}

function NotificationCenter({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const items = useStore((s) => s.items); const logs = useStore((s) => s.logs); void items; void logs; // recompute on change
  const now = nowMinutes();
  const upcoming = remindersFor().filter((r) => r.at >= now - 30);
  const past = notifLog();
  const Row = ({ r, faded }: { r: Reminder; faded?: boolean }) => (
    <button onClick={() => { nav(r.url); onClose(); }} className={cx("flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left hover:bg-white/10", faded && "opacity-60")}>
      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent shadow-glow" />
      <span className="flex-1"><span className="block text-sm font-semibold">{r.title}</span><span className="text-xs text-white/50">{r.body}</span></span>
      <span className="text-xs text-white/45">{fmtTime(`${String(Math.floor(Math.max(0, r.at) / 60)).padStart(2, "0")}:${String(Math.max(0, r.at) % 60).padStart(2, "0")}`)}</span>
    </button>
  );
  return (
    <Modal open={open} onClose={onClose} title="Notifications">
      <div className="label mb-2">Coming up today</div>
      {upcoming.length ? upcoming.map((r) => <Row key={r.key} r={r} />) : <p className="px-3 pb-3 text-sm text-white/50">Nothing else scheduled with a reminder today.</p>}
      <div className="label mb-2 mt-4">Recent</div>
      {past.length ? past.slice(0, 15).map((r) => <Row key={r.key} r={r} faded />) : <p className="px-3 text-sm text-white/50">Reminders you receive will appear here.</p>}
      <button className="link mt-4 px-3 text-sm" onClick={() => { nav("/settings#notifications"); onClose(); }}>Notification settings</button>
    </Modal>
  );
}

function Toasts() {
  const toasts = useToasts();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, scale: 0.95 }}
            className={cx("glass-strong pointer-events-auto flex items-center gap-4 rounded-full bg-ink-900/90 px-5 py-2.5 text-sm", t.tone === "error" && "border-rose-400/40 text-rose-100")}>
            {t.text}{t.action && <button className="font-bold text-accent-soft" onClick={t.action.run}>{t.action.label}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const [bell, setBell] = useState(false);
  const [quick, setQuick] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("lifeos.collapsed") === "1");
  const loc = useLocation();
  const nav = useNavigate();
  const settings = useSettings();
  const mobile = (settings.mobileNav?.length ? settings.mobileNav : DEFAULT_MOBILE).slice(0, 4).map(moduleById).filter((m): m is NonNullable<typeof m> => !!m);
  const [unread, setUnread] = useState(0);

  useEffect(() => { registerSW(); }, []);
  useEffect(() => {
    const run = () => tick(() => setUnread((n) => n + 1));
    run(); const t = setInterval(run, 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch(true); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") { e.preventDefault(); setQuick(true); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { setDrawer(false); window.scrollTo({ top: 0 }); }, [loc.pathname]);

  const current = MODULES.find((m) => `/${m.id}` === loc.pathname) ?? (loc.pathname === "/" ? MODULES[0] : undefined);
  const logout = async () => { await api("/auth/logout", { method: "POST" }); setUser(null); nav("/"); };

  return (
    <div className="min-h-full">
      <div className="pointer-events-none fixed inset-0 -z-0 opacity-60">
        <Safe3D heavy fallback={<div className="absolute right-[8%] top-[12%] h-56 w-56 rounded-full bg-gradient-to-br from-accent/40 to-accent-2/30 blur-3xl animate-floaty" />}><Scene /></Safe3D>
      </div>

      <aside className={cx("fixed inset-y-0 left-0 z-30 hidden p-3 transition-all lg:block", collapsed ? "w-[88px]" : "w-[264px]")}>
        <div className="glass h-full rounded-[28px] p-3">
          <Sidebar collapsed={collapsed} />
        </div>
        <button className="btn-icon absolute -right-1 top-9 h-7 w-7 border border-white/15 bg-ink-900" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => { setCollapsed(!collapsed); localStorage.setItem("lifeos.collapsed", collapsed ? "0" : "1"); }}>
          <ChevronLeft size={14} className={cx("transition", collapsed && "rotate-180")} />
        </button>
      </aside>

      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)}>
            <motion.div className="glass-strong h-full w-[82%] max-w-[300px] rounded-none rounded-r-[28px] bg-ink-900/95 p-3 pt-[max(env(safe-area-inset-top),.75rem)]" initial={{ x: -320 }} animate={{ x: 0 }} exit={{ x: -320 }} transition={{ type: "spring", stiffness: 380, damping: 36 }} onClick={(e) => e.stopPropagation()}>
              <button className="btn-icon absolute right-3 top-[max(env(safe-area-inset-top),.75rem)]" aria-label="Close menu" onClick={() => setDrawer(false)}><X size={18} /></button>
              <Sidebar onNavigate={() => setDrawer(false)} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className={cx("relative z-10 transition-all", collapsed ? "lg:pl-[88px]" : "lg:pl-[264px]")}>
        <header className="sticky top-0 z-20 px-3 pb-2 pt-[max(env(safe-area-inset-top),.5rem)] sm:px-6 lg:px-8">
          {/* Frosted band behind the bar (status-bar area included), fading out downwards: content scrolling up disappears under it. */}
          <div aria-hidden className="header-veil pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(100%+28px)]" />
          <div className="glass mx-auto mt-1 flex max-w-[1400px] items-center gap-2 rounded-full px-2 py-1.5">
            <button className="btn-icon lg:hidden" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu size={19} /></button>
            <div className="hidden items-center gap-2 pl-2 text-sm text-white/60 sm:flex">{current && <><current.icon size={15} />{current.label}</>}</div>
            <button onClick={() => setSearch(true)} className="mx-auto flex max-w-md flex-1 items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3.5 py-2 text-left text-sm text-white/45 hover:border-white/25">
              <Search size={15} /><span className="flex-1 truncate">Search…</span><kbd className="hidden rounded border border-white/15 px-1.5 text-[10px] sm:inline">⌘K</kbd>
            </button>
            <button className="btn-primary h-9 px-3 sm:px-4" onClick={() => setQuick(true)} aria-label="Quick add"><Plus size={16} /><span className="hidden sm:inline">Quick add</span></button>
            <button className="btn-icon relative" aria-label="Notifications" onClick={() => { setBell(true); setUnread(0); }}>
              <Bell size={18} />{unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold">{unread}</span>}
            </button>
            {!IS_ARTIFACT && <button className="btn-icon hidden sm:inline-grid" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={17} /></button>}
          </div>
        </header>
        <main className="mx-auto max-w-[1400px] px-3 pb-32 pt-6 sm:px-6 lg:px-8 lg:pb-12">
          <motion.div key={loc.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>{children}</motion.div>
        </main>
      </div>

      <div aria-hidden className="footer-veil pointer-events-none fixed inset-x-0 bottom-0 z-30 h-28 lg:hidden" />
      <nav className="glass pb-safe fixed inset-x-2 bottom-2 z-40 flex items-center justify-around rounded-[26px] px-1 pt-1.5 lg:hidden" aria-label="Quick navigation">
        {mobile.map((m) => (
          <NavLink key={m.id} to={`/${m.id === "dashboard" ? "" : m.id}`} end className={({ isActive }) => cx("flex min-w-[56px] flex-col items-center gap-0.5 rounded-2xl px-2 py-1 text-[10px] font-semibold", isActive ? "text-white" : "text-white/50")}>
            {({ isActive }) => <><span className={cx("grid h-8 w-12 place-items-center rounded-full transition", isActive && "bg-white/15 shadow-glow")}><m.icon size={19} /></span>{m.label}</>}
          </NavLink>
        ))}
        <button onClick={() => setDrawer(true)} className="flex min-w-[56px] flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold text-white/50"><span className="grid h-8 w-12 place-items-center"><MoreHorizontal size={19} /></span>More</button>
      </nav>

      <SearchDialog open={search} onClose={() => setSearch(false)} />
      <NotificationCenter open={bell} onClose={() => setBell(false)} />
      <QuickAdd open={quick} onClose={() => setQuick(false)} />
      <Toasts />
      <ConfirmHost />
    </div>
  );
}
export { relDay };
