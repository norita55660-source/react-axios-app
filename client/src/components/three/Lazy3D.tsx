import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useSettings } from "../../lib/store";

export const Scene = lazy(() => import("./Scene"));
export const ProgressOrb = lazy(() => import("./ProgressOrb"));
export const BadgeWall = lazy(() => import("./Badge3D"));

const webgl = (() => {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
})();

function useMedia(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mm = window.matchMedia(q); const f = () => setM(mm.matches); mm.addEventListener("change", f); return () => mm.removeEventListener("change", f); }, [q]);
  return m;
}

/** 3D only when supported, enabled in Settings, motion allowed — `heavy` scenes also require a large screen. */
export function use3D(heavy = false) {
  const s = useSettings();
  const osReduced = useMedia("(prefers-reduced-motion: reduce)");
  const large = useMedia("(min-width: 768px)");
  return webgl && s.enable3d !== false && s.motion !== "reduced" && !osReduced && (!heavy || large);
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  componentDidCatch(e: unknown) { console.warn("3D disabled after error", e); }
  render() { return this.state.err ? this.props.fallback : this.props.children; }
}

export function Safe3D({ children, fallback, heavy }: { children: ReactNode; fallback: ReactNode; heavy?: boolean }) {
  const ok = use3D(heavy);
  if (!ok) return <>{fallback}</>;
  return <Boundary fallback={fallback}><Suspense fallback={fallback}>{children}</Suspense></Boundary>;
}
