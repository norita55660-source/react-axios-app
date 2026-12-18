import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar as RBar, PieChart, Pie, Cell, LineChart, Line, Legend } from "recharts";

export const PALETTE = ["#ff4fc8", "#a78bfa", "#7dd3fc", "#fde68a", "#86efac", "#fb923c", "#f9a8d4", "#c4b5fd", "#5eead4", "#fca5a5"];
const axis = { stroke: "rgba(255,255,255,.35)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "rgba(25,10,40,.92)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 14, fontSize: 12, color: "#fff" }, itemStyle: { color: "#fff" }, labelStyle: { color: "rgba(255,255,255,.6)" }, cursor: { fill: "rgba(255,255,255,.05)" } };

export function AreaTrend({ data, x, y, height = 220, unit = "", domain }: { data: Record<string, unknown>[]; x: string; y: string; height?: number; unit?: string; domain?: [number | string, number | string] }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ left: -18, right: 8, top: 8 }}>
        <defs><linearGradient id={`g-${y}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff4fc8" stopOpacity={0.55} /><stop offset="1" stopColor="#a78bfa" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
        <XAxis dataKey={x} {...axis} /><YAxis {...axis} domain={domain ?? ["auto", "auto"]} />
        <Tooltip {...tip} formatter={(v) => [`${v}${unit}`, ""]} />
        <Area type="monotone" dataKey={y} stroke="#ff7ad9" strokeWidth={2.5} fill={`url(#g-${y})`} connectNulls dot={{ r: 3, fill: "#ff7ad9" }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Bars({ data, x, ys, height = 220, stacked, format }: { data: Record<string, unknown>[]; x: string; ys: { key: string; label: string; color?: string }[]; height?: number; stacked?: boolean; format?: (v: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -12, right: 8, top: 8 }}>
        <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
        <XAxis dataKey={x} {...axis} /><YAxis {...axis} width={format ? 76 : undefined} tickFormatter={format ? (v) => format(Number(v)) : undefined} />
        <Tooltip {...tip} formatter={(v, n) => [format ? format(Number(v)) : String(v), String(n)]} />
        {ys.length > 1 && <Legend wrapperStyle={{ fontSize: 11, color: "rgba(255,255,255,.6)" }} />}
        {ys.map((s, i) => <RBar key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? "a" : undefined} fill={s.color ?? PALETTE[i]} radius={stacked && i < ys.length - 1 ? 0 : [6, 6, 0, 0]} maxBarSize={36} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Lines({ data, x, ys, height = 220 }: { data: Record<string, unknown>[]; x: string; ys: { key: string; label: string }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: -18, right: 8, top: 8 }}>
        <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
        <XAxis dataKey={x} {...axis} /><YAxis {...axis} domain={["auto", "auto"]} />
        <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
        {ys.map((s, i) => <Line key={s.key} dataKey={s.key} name={s.label} stroke={PALETTE[i]} strokeWidth={2.2} connectNulls dot={{ r: 2.5 }} />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, height = 220, format }: { data: { name: string; value: number }[]; height?: number; format?: (v: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="88%" paddingAngle={3} stroke="none">
          {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
        </Pie>
        <Tooltip {...tip} formatter={(v, n) => [format ? format(Number(v)) : String(v), String(n)]} />
      </PieChart>
    </ResponsiveContainer>
  );
}
