import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { loadSession, loadData, useStore, useSettings } from "./lib/store";
import { setLocale } from "./lib/dates";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";
import Auth from "./pages/Auth";
import Onboarding from "./pages/Onboarding";
import { moduleById } from "./modules/defs";
import { IS_ARTIFACT } from "./lib/api";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const MyDay = lazy(() => import("./pages/MyDay"));
const Week = lazy(() => import("./pages/Week"));
const Month = lazy(() => import("./pages/Month"));
const Tasks = lazy(() => import("./pages/Tasks"));
const Habits = lazy(() => import("./pages/Habits"));
const Routines = lazy(() => import("./pages/Routines"));
const Supplements = lazy(() => import("./pages/Supplements"));
const Prayers = lazy(() => import("./pages/Prayers"));
const Studies = lazy(() => import("./pages/Studies"));
const Fitness = lazy(() => import("./pages/Fitness"));
const Health = lazy(() => import("./pages/Health"));
const Goals = lazy(() => import("./pages/Goals"));
const Vision = lazy(() => import("./pages/Vision"));
const Journal = lazy(() => import("./pages/Journal"));
const Finance = lazy(() => import("./pages/Finance"));
const Savings = lazy(() => import("./pages/Savings"));
const Projects = lazy(() => import("./pages/Projects"));
const Books = lazy(() => import("./pages/Books"));
const Assistant = lazy(() => import("./pages/Assistant"));
const Analytics = lazy(() => import("./pages/Analytics"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const Generic = lazy(() => import("./pages/Generic"));

function GenericRoute() {
  const { id } = useParams();
  const m = id ? moduleById(id) : undefined;
  if (!m?.collections) return <Navigate to="/" replace />;
  return <Generic key={m.id} module={m} />;
}

const Loading = () => <div className="grid min-h-[50vh] place-items-center"><Spinner className="h-8 w-8" /></div>;

export default function App() {
  const user = useStore((s) => s.user);
  const loaded = useStore((s) => s.loaded);
  const error = useStore((s) => s.error);
  const settings = useSettings();
  useEffect(() => { loadSession(); }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme ?? "orchid";
    root.dataset.motion = settings.motion ?? "full";
    setLocale(settings.locale ?? "en-GB");
    root.lang = (settings.locale ?? "en-GB").slice(0, 2);
  }, [settings.theme, settings.motion, settings.locale]);

  if (!loaded) return <div className="grid h-full place-items-center"><Spinner className="h-10 w-10" /></div>;
  if (!user && IS_ARTIFACT) return (
    <div className="grid h-full place-items-center p-6 text-center"><div className="glass max-w-sm p-6"><p className="h-display text-2xl">My Life OS</p><p className="mt-2 text-sm text-white/70">{error ?? "Open this link while signed in to Claude."}</p><button className="btn-primary mt-4" onClick={() => loadSession()}>Try again</button></div></div>
  );
  if (!user) return <Auth />;
  if (error) return (
    <div className="grid h-full place-items-center p-6 text-center"><div className="glass max-w-sm p-6"><p className="font-semibold">Couldn't load your planner</p><p className="mt-1 text-sm text-white/60">{error}</p><button className="btn-primary mt-4" onClick={loadData}>Try again</button></div></div>
  );
  return (
    <Layout>
      {!settings.onboarded && <Onboarding />}
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="/day" element={<MyDay />} />
          <Route path="/week" element={<Week />} />
          <Route path="/calendar" element={<Month />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/habits" element={<Habits />} />
          <Route path="/routines" element={<Routines />} />
          <Route path="/supplements" element={<Supplements />} />
          <Route path="/prayers" element={<Prayers />} />
          <Route path="/studies" element={<Studies />} />
          <Route path="/fitness" element={<Fitness />} />
          <Route path="/health" element={<Health />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/vision" element={<Vision />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/finance" element={<Finance />} />
          <Route path="/savings" element={<Savings />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/books" element={<Books />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/:id" element={<GenericRoute />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
