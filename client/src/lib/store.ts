import { useSyncExternalStore, useMemo } from "react";
import { api, IS_ARTIFACT } from "./api";
import { todayKey, addDays } from "./dates";

export type Data = Record<string, any>;
export interface Item {
  id: string; collection: string; parent_id: string | null; title: string; data: Data;
  done: boolean; done_at: string | null; position: number; created_at: string; updated_at: string;
}
export interface User { id: string; email: string; name: string; avatar: string | null; settings: Settings; created_at: string }
export interface Settings {
  theme?: string; motion?: "full" | "reduced"; enable3d?: boolean;
  weekStart?: number; dayStartHour?: number; currency?: string; locale?: string;
  waterGoal?: number; sleepGoal?: number;
  widgets?: { id: string; hidden?: boolean }[];
  hiddenModules?: string[]; mobileNav?: string[];
  notifications?: Record<string, boolean>;
  prayer?: { lat?: number; lng?: number; city?: string; method?: string; madhab?: "shafi" | "hanafi"; offsets?: Record<string, number> };
  onboarded?: boolean;
  [k: string]: unknown;
}

type State = { user: User | null; items: Item[]; logs: Map<string, number>; loaded: boolean; error: string | null };
let state: State = { user: null, items: [], logs: new Map(), loaded: false, error: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (p: Partial<State>) => { state = { ...state, ...p }; emit(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}
export const getState = () => state;

// ── toasts ──
export type Toast = { id: number; text: string; tone?: "error" | "ok"; action?: { label: string; run: () => void } };
let toasts: Toast[] = [];
const tl = new Set<() => void>();
export const useToasts = () => useSyncExternalStore((l) => { tl.add(l); return () => tl.delete(l); }, () => toasts);
export function toast(text: string, tone: Toast["tone"] = "ok", action?: Toast["action"]) {
  const t = { id: Math.random(), text, tone, action };
  toasts = [...toasts, t]; tl.forEach((l) => l());
  setTimeout(() => { toasts = toasts.filter((x) => x !== t); tl.forEach((l) => l()); }, action ? 6000 : 3500);
}
const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Something went wrong", "error");

// ── session ──
export async function loadSession() {
  try {
    const { user } = await api<{ user: User }>("/auth/me");
    set({ user });
    await loadData();
  } catch (e) {
    set({ user: null, loaded: true, error: IS_ARTIFACT ? (e instanceof Error ? e.message : "Couldn't open your planner") : null });
  }
}
export async function loadData() {
  try {
    const [{ items }, { logs }] = await Promise.all([
      api<{ items: Item[] }>("/items"),
      api<{ logs: { key: string; day: string; value: number }[] }>(`/logs?from=${addDays(todayKey(), -400)}`),
    ]);
    set({ items, logs: new Map(logs.map((l) => [`${l.key}|${l.day}`, l.value])), loaded: true, error: null });
  } catch (e) { set({ loaded: true, error: e instanceof Error ? e.message : "Could not load your data" }); }
}
export const setUser = (user: User | null) => set({ user, ...(user ? {} : { items: [], logs: new Map() }) });

export async function updateSettings(patch: Partial<Settings>) {
  const prev = state.user;
  if (!prev) return;
  set({ user: { ...prev, settings: { ...prev.settings, ...patch } } });
  try { const { user } = await api<{ user: User }>("/me", { method: "PATCH", body: { settings: patch } }); set({ user }); }
  catch (e) { set({ user: prev }); fail(e); }
}
export async function updateProfile(patch: { name?: string; avatar?: string | null }) {
  try { const { user } = await api<{ user: User }>("/me", { method: "PATCH", body: patch }); set({ user }); toast("Profile saved"); }
  catch (e) { fail(e); }
}

// ── items (optimistic) ──
export type NewItem = { collection: string; title: string; data?: Data; parent_id?: string | null; done?: boolean; position?: number };
export async function createItem(n: NewItem): Promise<Item | null> {
  const now = new Date().toISOString();
  const temp: Item = { id: crypto.randomUUID(), parent_id: n.parent_id ?? null, data: n.data ?? {}, done: !!n.done, done_at: n.done ? now : null, position: n.position ?? Date.now(), created_at: now, updated_at: now, collection: n.collection, title: n.title };
  set({ items: [...state.items, temp] });
  try {
    const { item } = await api<{ item: Item }>("/items", { body: { ...n, id: temp.id, position: temp.position } });
    set({ items: state.items.map((i) => (i.id === temp.id ? item : i)) });
    return item;
  } catch (e) { set({ items: state.items.filter((i) => i.id !== temp.id) }); fail(e); return null; }
}
export async function createItems(list: NewItem[]) {
  try {
    const base = Date.now();
    const { items } = await api<{ items: Item[] }>("/items/bulk", { body: { items: list.map((n, i) => ({ ...n, position: n.position ?? base + i })) } });
    set({ items: [...state.items, ...items] });
    return items;
  } catch (e) { fail(e); return []; }
}
export async function updateItem(id: string, patch: { title?: string; data?: Data; done?: boolean; position?: number; parent_id?: string | null; replaceData?: boolean }) {
  const prev = state.items.find((i) => i.id === id);
  if (!prev) return;
  const next: Item = {
    ...prev, ...(patch.title !== undefined && { title: patch.title }), ...(patch.position !== undefined && { position: patch.position }),
    ...(patch.parent_id !== undefined && { parent_id: patch.parent_id }),
    data: patch.data ? (patch.replaceData ? patch.data : { ...prev.data, ...patch.data }) : prev.data,
    ...(patch.done !== undefined && { done: patch.done, done_at: patch.done ? prev.done_at ?? new Date().toISOString() : null }),
  };
  set({ items: state.items.map((i) => (i.id === id ? next : i)) });
  try {
    const { item } = await api<{ item: Item }>(`/items/${id}`, { method: "PATCH", body: patch });
    set({ items: state.items.map((i) => (i.id === id ? item : i)) });
  } catch (e) { set({ items: state.items.map((i) => (i.id === id ? prev : i)) }); fail(e); }
}
export async function deleteItem(id: string, opts: { undo?: boolean } = { undo: true }) {
  const before = state.items;
  const doomed = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const i of before) if (i.parent_id && doomed.has(i.parent_id) && !doomed.has(i.id)) { doomed.add(i.id); grew = true; } }
  const removed = before.filter((i) => doomed.has(i.id));
  set({ items: before.filter((i) => !doomed.has(i.id)) });
  try {
    await api(`/items/${id}`, { method: "DELETE" });
    if (opts.undo) {
      const top = removed.find((r) => r.id === id);
      toast(`Deleted “${top?.title || "item"}”`, "ok", {
        label: "Undo",
        run: async () => {
          // recreate parents before children so ownership checks pass
          const order = [...removed].sort((a, b) => depth(a, removed) - depth(b, removed));
          const items = await createItems(order.map((r) => ({ collection: r.collection, title: r.title, data: r.data, parent_id: r.parent_id, done: r.done, position: r.position, id: r.id } as NewItem)));
          if (items.length) toast("Restored");
        },
      });
    }
  } catch (e) { set({ items: before }); fail(e); }
}
const depth = (i: Item, list: Item[]): number => { let d = 0, p = i.parent_id; while (p) { d++; p = list.find((x) => x.id === p)?.parent_id ?? null; } return d; };

export async function duplicateItem(id: string) {
  const src = state.items.find((i) => i.id === id);
  if (!src) return;
  const copy = await createItem({ collection: src.collection, title: `${src.title} (copy)`, data: src.data, parent_id: src.parent_id, position: src.position + 0.5 });
  if (!copy) return;
  const kids = state.items.filter((i) => i.parent_id === id);
  if (kids.length) await createItems(kids.map((k) => ({ collection: k.collection, title: k.title, data: k.data, parent_id: copy.id, position: k.position })));
  toast("Duplicated");
  return copy;
}

// ── daily logs ──
export const logKey = (key: string, day: string) => `${key}|${day}`;
export const getLog = (key: string, day: string) => state.logs.get(logKey(key, day));
export async function setLog(key: string, day: string, value: number | null) {
  const prev = new Map(state.logs);
  const next = new Map(state.logs);
  if (value === null) next.delete(logKey(key, day)); else next.set(logKey(key, day), value);
  set({ logs: next });
  try { await api("/logs", { method: "PUT", body: { key, day, value } }); }
  catch (e) { set({ logs: prev }); fail(e); }
}
export const toggleLog = (key: string, day = todayKey()) => setLog(key, day, state.logs.has(logKey(key, day)) ? null : 1);

// ── selectors ──
export function useCollection(collection: string, parentId?: string | null) {
  const items = useStore((s) => s.items);
  return useMemo(() => items.filter((i) => i.collection === collection && (parentId === undefined || i.parent_id === parentId)).sort((a, b) => a.position - b.position), [items, collection, parentId]);
}
export function useChildren(parentId: string) {
  const items = useStore((s) => s.items);
  return useMemo(() => items.filter((i) => i.parent_id === parentId).sort((a, b) => a.position - b.position), [items, parentId]);
}
export const useLogs = () => useStore((s) => s.logs);
const EMPTY: Settings = {};
export const useSettings = () => useStore((s) => s.user?.settings ?? EMPTY);
export const useUser = () => useStore((s) => s.user);
