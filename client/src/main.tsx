import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/plus-jakarta-sans";
import "./styles.css";
import App from "./App";
import { IS_ARTIFACT } from "./lib/api";

// In the artifact build the page can't change its path, only a plain #name. Routes map to names
// ("/week" ⇄ "#week"); "settings" is reserved by claude.ai, so it travels as "#prefs".
const toHash = (path: string) => { const n = path.replace(/^\//, ""); return n === "settings" ? "prefs" : n; };
const fromHash = (h: string) => { const n = h.replace(/^#/, "").replace(/[^a-z0-9-]/gi, ""); return "/" + (n === "prefs" ? "settings" : n); };

function HashSync() {
  const loc = useLocation(); const nav = useNavigate();
  useEffect(() => {
    const want = toHash(loc.pathname);
    if (location.hash.replace(/^#/, "") !== want) history.replaceState(null, "", want ? `#${want}` : location.pathname + location.search);
  }, [loc.pathname]);
  useEffect(() => {
    const on = () => { const p = fromHash(location.hash); if (p !== loc.pathname) nav(p); };
    addEventListener("hashchange", on); return () => removeEventListener("hashchange", on);
  });
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {IS_ARTIFACT
      ? <MemoryRouter initialEntries={[fromHash(location.hash)]}><HashSync /><App /></MemoryRouter>
      : <BrowserRouter><App /></BrowserRouter>}
  </StrictMode>,
);

// Native-app feel: hide the launch screen once the app has painted, and stop pinch / double-tap zoom
// (iOS Safari ignores user-scalable=no, so the gesture events are cancelled here as well).
const started = performance.now();
requestAnimationFrame(() => setTimeout(() => {
  const s = document.getElementById("splash");
  if (!s) return;
  s.classList.add("hide");
  setTimeout(() => s.remove(), 600);
}, Math.max(0, 450 - (performance.now() - started))));
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
if (matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) document.documentElement.dataset.standalone = "1";
