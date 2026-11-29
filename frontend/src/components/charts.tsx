// Lightweight SVG charts (no charting dependency). They only plot values they are given.
import { useMemo, useState } from "react";

export interface Series {
  name: string;
  color: string;
  points: [number, number | null][];
  dashed?: boolean;
}

function niceTicks(lo: number, hi: number, n = 4): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  if (hi === lo) return [lo];
  const span = hi - lo;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

function shortNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(1) + "M";
  if (a >= 1e4) return (v / 1e3).toFixed(0) + "k";
  if (a >= 1e3) return (v / 1e3).toFixed(1) + "k";
  if (a >= 10 || a === 0) return v.toFixed(0);
  if (a >= 1) return v.toFixed(1);
  return v.toFixed(2);
}

export function LineChart({
  series,
  height = 110,
  yLabel,
  xLabel,
  xFormat,
  yMin,
  hLines = [],
}: {
  series: Series[];
  height?: number;
  yLabel?: string;
  xLabel?: string;
  xFormat?: (x: number) => string;
  yMin?: number;
  hLines?: { y: number; color: string; label?: string }[];
}) {
  const W = 360;
  const H = height;
  const m = { l: 34, r: 8, t: 8, b: 18 };
  const [hover, setHover] = useState<number | null>(null);

  const dom = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series)
      for (const [x, y] of s.points) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y !== null) {
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    for (const h of hLines) {
      y0 = Math.min(y0, h.y);
      y1 = Math.max(y1, h.y);
    }
    if (yMin !== undefined) y0 = Math.min(y0, yMin);
    if (y1 === y0) {
      y1 += 1;
      y0 -= y0 === 0 ? 0 : 1;
    }
    const pad = (y1 - y0) * 0.08;
    return { x0, x1: x1 === x0 ? x0 + 1 : x1, y0: yMin !== undefined ? y0 : y0 - pad, y1: y1 + pad };
  }, [series, hLines, yMin]);

  const empty = !series.some((s) => s.points.some((p) => p[1] !== null));
  if (empty) {
    return (
      <div className="flex items-center justify-center text-[11px] text-slate-500" style={{ height }}>
        No data yet
      </div>
    );
  }
  const sx = (x: number) => m.l + ((x - dom.x0) / (dom.x1 - dom.x0)) * (W - m.l - m.r);
  const sy = (y: number) => H - m.b - ((y - dom.y0) / (dom.y1 - dom.y0)) * (H - m.t - m.b);
  const yt = niceTicks(dom.y0, dom.y1, 3);
  const xt = niceTicks(dom.x0, dom.x1, 4);

  const paths = series.map((s) => {
    let d = "";
    let pen = false;
    for (const [x, y] of s.points) {
      if (y === null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
      pen = true;
    }
    return d;
  });

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const x = dom.x0 + ((px - m.l) / (W - m.l - m.r)) * (dom.x1 - dom.x0);
    setHover(x);
  };
  const hoverVals =
    hover === null
      ? null
      : series.map((s) => {
          let best: [number, number | null] | null = null;
          for (const p of s.points) if (!best || Math.abs(p[0] - hover) < Math.abs(best[0] - hover)) best = p;
          return best;
        });

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} preserveAspectRatio="none" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {yt.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} stroke="#1a2330" />
            <text x={m.l - 4} y={sy(v) + 3} textAnchor="end" className="fill-slate-500" fontSize="9" fontFamily="JetBrains Mono, monospace">
              {shortNum(v)}
            </text>
          </g>
        ))}
        {xt.map((v) => (
          <text key={v} x={sx(v)} y={H - 4} textAnchor="middle" className="fill-slate-500" fontSize="9" fontFamily="JetBrains Mono, monospace">
            {xFormat ? xFormat(v) : shortNum(v)}
          </text>
        ))}
        {hLines.map((h, i) => (
          <line key={i} x1={m.l} x2={W - m.r} y1={sy(h.y)} y2={sy(h.y)} stroke={h.color} strokeDasharray="3 3" strokeWidth={1} />
        ))}
        {paths.map((d, i) => (
          <path key={i} d={d} fill="none" stroke={series[i].color} strokeWidth={1.6} strokeDasharray={series[i].dashed ? "4 3" : undefined} vectorEffect="non-scaling-stroke" />
        ))}
        {series.map((s, i) =>
          s.points.length <= 40
            ? s.points.map(([x, y], j) => (y === null ? null : <circle key={`${i}-${j}`} cx={sx(x)} cy={sy(y)} r={2} fill={s.color} />))
            : null,
        )}
        {hover !== null && hover >= dom.x0 && hover <= dom.x1 && <line x1={sx(hover)} x2={sx(hover)} y1={m.t} y2={H - m.b} stroke="#3a475b" />}
      </svg>
      {yLabel && <div className="pointer-events-none absolute left-1 top-0 text-[9px] text-slate-500">{yLabel}</div>}
      {xLabel && <div className="pointer-events-none absolute bottom-0 right-1 text-[9px] text-slate-600">{xLabel}</div>}
      {hoverVals && hover !== null && hover >= dom.x0 && hover <= dom.x1 && (
        <div className="pointer-events-none absolute right-1 top-0 rounded border border-ink-600 bg-ink-950/90 px-1.5 py-0.5 font-mono text-[10px]">
          {hoverVals.map((p, i) =>
            p ? (
              <div key={i} style={{ color: series[i].color }}>
                {series[i].name}: {p[1] === null ? "—" : shortNum(p[1])} @ {xFormat ? xFormat(p[0]) : shortNum(p[0])}
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

export interface ErrPoint {
  x: number;
  y: number;
  lo: number;
  hi: number;
  sig?: boolean;
}

/** Effect vs adoption per policy, with 95% CI whiskers. Values are relative changes (fractions). */
export function EffectChart({ groups, height = 220 }: { groups: { name: string; color: string; points: ErrPoint[] }[]; height?: number }) {
  const W = 560;
  const H = height;
  const m = { l: 46, r: 10, t: 10, b: 26 };
  const all = groups.flatMap((g) => g.points);
  if (!all.length) return <div className="py-6 text-center text-xs text-slate-500">No comparisons for this selection</div>;
  const xs = Array.from(new Set(all.map((p) => p.x))).sort((a, b) => a - b);
  let y0 = Math.min(0, ...all.map((p) => p.lo));
  let y1 = Math.max(0, ...all.map((p) => p.hi));
  if (y0 === y1) {
    y0 -= 0.01;
    y1 += 0.01;
  }
  const pad = (y1 - y0) * 0.1;
  y0 -= pad;
  y1 += pad;
  const band = (W - m.l - m.r) / xs.length;
  const sx = (x: number, gi: number) => m.l + band * xs.indexOf(x) + band / 2 + (gi - (groups.length - 1) / 2) * Math.min(12, band / (groups.length + 1));
  const sy = (y: number) => H - m.b - ((y - y0) / (y1 - y0)) * (H - m.t - m.b);
  const yt = niceTicks(y0, y1, 4);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }}>
      {yt.map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} stroke={v === 0 ? "#475569" : "#1a2330"} />
          <text x={m.l - 5} y={sy(v) + 3} textAnchor="end" fontSize="10" className="fill-slate-500" fontFamily="JetBrains Mono, monospace">
            {(v * 100).toFixed(1)}%
          </text>
        </g>
      ))}
      {xs.map((x) => (
        <text key={x} x={m.l + band * xs.indexOf(x) + band / 2} y={H - 8} textAnchor="middle" fontSize="10" className="fill-slate-400" fontFamily="JetBrains Mono, monospace">
          {(x * 100).toFixed(0)}% adoption
        </text>
      ))}
      {groups.map((g, gi) => {
        const pts = [...g.points].sort((a, b) => a.x - b.x);
        const d = pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x, gi)},${sy(p.y)}`).join("");
        return (
          <g key={g.name}>
            <path d={d} stroke={g.color} strokeOpacity={0.5} fill="none" strokeWidth={1.2} />
            {pts.map((p) => (
              <g key={p.x}>
                <line x1={sx(p.x, gi)} x2={sx(p.x, gi)} y1={sy(p.lo)} y2={sy(p.hi)} stroke={g.color} strokeWidth={1.5} />
                <line x1={sx(p.x, gi) - 3} x2={sx(p.x, gi) + 3} y1={sy(p.lo)} y2={sy(p.lo)} stroke={g.color} />
                <line x1={sx(p.x, gi) - 3} x2={sx(p.x, gi) + 3} y1={sy(p.hi)} y2={sy(p.hi)} stroke={g.color} />
                <circle cx={sx(p.x, gi)} cy={sy(p.y)} r={p.sig ? 4 : 3} fill={p.sig ? g.color : "#05070a"} stroke={g.color} strokeWidth={1.5}>
                  <title>
                    {g.name} @ {(p.x * 100).toFixed(0)}%: {(p.y * 100).toFixed(2)}% [{(p.lo * 100).toFixed(2)}, {(p.hi * 100).toFixed(2)}]
                    {p.sig ? " ✱" : ""}
                  </title>
                </circle>
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export const POLICY_COLORS: Record<string, string> = {
  P0: "#94a3b8",
  "P0-placebo": "#64748b",
  P1: "#22d3ee",
  P2: "#a78bfa",
  P3: "#f472b6",
  P4: "#34d399",
  P5: "#fbbf24",
};
