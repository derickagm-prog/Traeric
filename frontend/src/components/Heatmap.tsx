// Space–time speed heatmap from /api/live/heatmap/{r}: x = km (NB reference), y = sim time,
// colour = mean speed / limit. Bins with no vehicles are drawn as "no data" (dark), never as free flow.
import { useEffect, useRef } from "react";
import type { Dir, SegmentRow } from "../api";
import { fmtClock, ratioColor } from "../lib/format";

export function Heatmap({ rows, dir, height = 150, title }: { rows: SegmentRow[]; dir: Dir; height?: number; title: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // bins may come in either order (SB is listed north→south); use the extent, not the last element
  const bins = rows.length ? rows[rows.length - 1][dir] ?? [] : [];
  const kmMax = bins.length ? Math.max(...bins.map((b) => b[0])) + 0.5 : 0;
  const t0 = rows.length ? rows[0].t : 0;
  const t1 = rows.length ? rows[rows.length - 1].t : 0;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#070a0f";
    ctx.fillRect(0, 0, w, h);
    if (!rows.length || !kmMax) return;
    const nr = rows.length;
    const rh = h / nr;
    rows.forEach((row, ri) => {
      const bs = row[dir] ?? [];
      const y = ri * rh;
      for (const [km0, sp, n, lim] of bs) {
        const x = (km0 / kmMax) * w;
        const bw = (0.5 / kmMax) * w;
        if (n > 0 && lim > 0) {
          const [r, g, b] = ratioColor(sp / lim);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        } else ctx.fillStyle = "#111823";
        ctx.fillRect(x, y, Math.ceil(bw) + 0.5, Math.ceil(rh) + 0.5);
      }
    });
  }, [rows, dir, kmMax]);

  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
        <span className="font-semibold uppercase tracking-wider text-slate-400">{title}</span>
        <span className="font-mono">
          {rows.length ? `${fmtClock(t0)} → ${fmtClock(t1)} · ${rows.length} rows` : "no rows yet"}
        </span>
      </div>
      <div className="relative">
        <canvas ref={ref} className="block w-full rounded border border-ink-700" style={{ height }} />
        {!rows.length && <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-500">Waiting for heatmap rows (every 10 sim-s)</div>}
      </div>
      <div className="mt-0.5 flex justify-between font-mono text-[9px] text-slate-600">
        <span>km 0</span>
        <span>{dir === "NB" ? "→ north" : "← south (NB-reference km)"} · time ↓</span>
        <span>km {kmMax ? kmMax.toFixed(1) : "—"}</span>
      </div>
    </div>
  );
}

export function SpeedRamp() {
  const stops = [0, 0.3, 0.55, 0.75, 0.9, 1.05];
  const grad = stops.map((s) => {
    const [r, g, b] = ratioColor(s);
    return `rgb(${r},${g},${b}) ${(s / 1.05) * 100}%`;
  });
  return (
    <div className="flex items-center gap-2 text-[10px] text-slate-500">
      <span>speed / limit</span>
      <div className="h-2 w-28 rounded" style={{ background: `linear-gradient(90deg, ${grad.join(",")})` }} />
      <span className="font-mono">0 → ≥1</span>
      <span className="ml-2 inline-block h-2 w-3 rounded-sm bg-[#111823] ring-1 ring-ink-600" />
      <span>no vehicles</span>
    </div>
  );
}
