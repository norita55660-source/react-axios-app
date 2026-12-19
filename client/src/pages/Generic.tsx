import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader, Tabs } from "../components/ui";
import { CollectionView } from "../components/CollectionView";
import { useStore } from "../lib/store";
import type { ModuleDef } from "../modules/defs";

/** Any module defined purely by schema (exams, career, nutrition, beauty, travel…). Every tab is a real, persisted collection. */
export default function Generic({ module: m }: { module: ModuleDef }) {
  const cols = m.collections ?? [];
  const [params, setParams] = useSearchParams();
  const [tab, setTabState] = useState(() => (cols.some((c) => c.id === params.get("tab")) ? params.get("tab")! : cols[0]?.id));
  const items = useStore((s) => s.items);
  const setTab = (t: string) => { setTabState(t); setParams(t === cols[0]?.id ? {} : { tab: t }, { replace: true }); };
  const def = cols.find((c) => c.id === tab) ?? cols[0];
  const Icon = m.icon;
  return (
    <div>
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5"><Icon size={13} />{m.label}</span>} title={m.tagline} />
      {cols.length > 1 && (
        <div className="no-scrollbar mb-5 overflow-x-auto">
          <Tabs value={def.id} onChange={setTab} tabs={cols.map((c) => { const n = items.filter((i) => !i.parent_id && (i.collection === c.id || (c.source && i.collection === c.source.collection && Object.entries(c.source.data).every(([k, v]) => i.data[k] === v)))).length; return { value: c.id, label: <>{c.label}{n ? <span className="ml-1 text-white/40">{n}</span> : null}</> }; })} />
        </div>
      )}
      <CollectionView key={def.id} def={def} />
    </div>
  );
}
