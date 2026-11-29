import { Fragment, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { Cumulative, Reality, StepMetrics, VehicleDetail } from "../api";
import { liveBus } from "../lib/live";
import { decodeEntities, fmt, fmtClock, fmtSigned, isNum, kmh, mph } from "../lib/format";
import { DEFAULT_PALETTE, type Palette, useApp } from "../store";
import { LineChart } from "./charts";
import { Badge, Toggle } from "./ui";

// ------------------------------------------------------------------ metrics dashboard
type Better = "higher" | "lower" | null;
interface Row {
  label: string;
  unit?: string;
  get: (m: Partial<StepMetrics>, c: Partial<Cumulative>) => number | null | undefined;
  digits?: number;
  better?: Better;
  group: string;
}
const ROWS: Row[] = [
  { group: "Flow", label: "Active vehicles", get: (m) => m.active, better: null },
  { group: "Flow", label: "Waiting to enter (backlog)", get: (m) => m.pending, better: "lower" },
  { group: "Flow", label: "Inflow this step", unit: "veh", get: (m) => m.departed },
  { group: "Flow", label: "Outflow this step", unit: "veh", get: (m) => m.arrived },
  { group: "Flow", label: "Requested (cum.)", get: (_m, c) => c.requested },
  { group: "Flow", label: "Departed (cum.)", get: (_m, c) => c.departed },
  { group: "Flow", label: "Arrived (cum.)", get: (_m, c) => c.arrived, better: "higher" },
  { group: "Speed", label: "Mean speed", unit: "mph", get: (m) => mph(m.mean_speed), digits: 1, better: "higher" },
  { group: "Speed", label: "Mean speed NB", unit: "mph", get: (m) => mph(m.mean_speed_nb), digits: 1, better: "higher" },
  { group: "Speed", label: "Mean speed SB", unit: "mph", get: (m) => mph(m.mean_speed_sb), digits: 1, better: "higher" },
  { group: "Speed", label: "Speed std", unit: "mph", get: (m) => mph(m.speed_std), digits: 1, better: "lower" },
  { group: "Speed", label: "Congested length", unit: "km", get: (m) => m.congested_km, digits: 1, better: "lower" },
  { group: "Safety", label: "Hard brakes (cum.)", get: (_m, c) => c.hard_brakes, better: "lower" },
  { group: "Safety", label: "Emergency brakes (cum.)", get: (_m, c) => c.emergency_brakes, better: "lower" },
  { group: "Safety", label: "Lane changes (cum.)", get: (_m, c) => c.lane_changes, better: "lower" },
  { group: "Safety", label: "Collisions (cum.)", get: (_m, c) => c.collisions, better: "lower" },
  { group: "Safety", label: "Teleports (cum.)", get: (_m, c) => c.teleports, better: "lower" },
  { group: "Energy", label: "CO₂ (cum.)", unit: "kg", get: (_m, c) => c.co2_kg, digits: 1, better: "lower" },
  { group: "FLOW", label: "Connected active", get: (m) => m.connected_active },
  { group: "FLOW", label: "Recs issued", get: (_m, c) => c.recs_issued },
  { group: "FLOW", label: "Recs accepted", get: (_m, c) => c.recs_accepted },
  { group: "FLOW", label: "Recs ignored", get: (_m, c) => c.recs_ignored },
  { group: "FLOW", label: "Rejected by safety filter", get: (_m, c) => c.recs_rejected_safety },
  { group: "FLOW", label: "Lost in comms", get: (_m, c) => c.recs_lost },
];

export function MetricsDashboard() {
  useApp((s) => s.frameSeq);
  const a = liveBus.present.A ? liveBus.realities.A.curr : null;
  const b = liveBus.present.B ? liveBus.realities.B.curr : null;
  if (!a && !b) return <div className="flex h-full items-center justify-center text-xs text-slate-500">No live session — metrics appear when SUMO frames arrive.</div>;
  const groups = Array.from(new Set(ROWS.map((r) => r.group)));
  const fr = (b?.cumulative.filter_rejections ?? {}) as Record<string, number>;
  const frA = (a?.cumulative.filter_rejections ?? {}) as Record<string, number>;
  return (
    <div className="grid h-full grid-cols-1 gap-x-6 overflow-auto lg:grid-cols-3">
      {[groups.slice(0, 1), groups.slice(1, 3), groups.slice(3)].map((gs, ci) => (
        <table key={ci} className="w-full text-[11px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-slate-500">
              <th className="py-1 text-left font-medium">metric</th>
              <th className="text-right font-medium text-reala">A</th>
              <th className="text-right font-medium text-realb">B</th>
              <th className="text-right font-medium">Δ B−A</th>
            </tr>
          </thead>
          <tbody>
            {gs.map((g) => (
              <Fragment key={g}>
                <tr>
                  <td colSpan={4} className="pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-accent/80">
                    {g}
                  </td>
                </tr>
                {ROWS.filter((r) => r.group === g).map((r) => {
                  const va = a ? r.get(a.metrics, a.cumulative) : null;
                  const vb = b ? r.get(b.metrics, b.cumulative) : null;
                  const d = isNum(va) && isNum(vb) ? vb - va : null;
                  let tone = "text-slate-400";
                  if (d !== null && d !== 0 && r.better) tone = (r.better === "higher") === d > 0 ? "text-emerald-400" : "text-rose-400";
                  return (
                    <tr key={r.label} className="border-t border-ink-800">
                      <td className="py-[3px] text-slate-300">
                        {r.label}
                        {r.unit && <span className="text-slate-600"> [{r.unit}]</span>}
                      </td>
                      <td className="text-right font-mono tabular-nums text-slate-300">{fmt(va, r.digits ?? 0)}</td>
                      <td className="text-right font-mono tabular-nums text-slate-100">{fmt(vb, r.digits ?? 0)}</td>
                      <td className={`text-right font-mono tabular-nums ${tone}`}>{fmtSigned(d, r.digits ?? 0)}</td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
            {ci === 2 && (
              <tr>
                <td colSpan={4} className="pt-2">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent/80">Safety filter rejections (cum.)</div>
                  {Object.keys({ ...fr, ...frA }).length === 0 ? (
                    <div className="text-[11px] text-slate-500">none</div>
                  ) : (
                    Object.keys({ ...fr, ...frA }).map((k) => (
                      <div key={k} className="flex justify-between border-t border-ink-800 py-[3px]">
                        <span className="text-slate-300">{k.replace(/_/g, " ")}</span>
                        <span className="font-mono">
                          <span className="text-reala">{fmt(frA[k] ?? (a ? 0 : null))}</span> / <span className="text-realb">{fmt(fr[k] ?? (b ? 0 : null))}</span>
                        </span>
                      </div>
                    ))
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ live time series
export function LiveCharts() {
  useApp((s) => s.frameSeq);
  const ha = liveBus.history.A;
  const hb = liveBus.history.B;
  const mk = (key: "mean_speed" | "active" | "pending" | "congested_km", conv?: (v: number) => number) => {
    const s = [];
    if (liveBus.present.A && ha.length) s.push({ name: "A", color: "#94a3b8", points: ha.map((p) => [p.t, p[key] === null ? null : conv ? conv(p[key]!) : p[key]] as [number, number | null]) });
    if (liveBus.present.B && hb.length) s.push({ name: "B", color: "#2dd4bf", points: hb.map((p) => [p.t, p[key] === null ? null : conv ? conv(p[key]!) : p[key]] as [number, number | null]) });
    return s;
  };
  const charts: [string, ReturnType<typeof mk>][] = [
    ["Mean speed [mph]", mk("mean_speed", (v) => v * 2.23694)],
    ["Active vehicles", mk("active")],
    ["Waiting to enter (backlog)", mk("pending")],
    ["Congested length [km]", mk("congested_km")],
  ];
  return (
    <div className="grid h-full grid-cols-2 gap-3 overflow-auto xl:grid-cols-4">
      {charts.map(([t, s]) => (
        <div key={t} className="rounded border border-ink-700 bg-ink-950/50 p-2">
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-500">
            <span>{t}</span>
            <span className="font-mono normal-case">
              <span className="text-reala">A</span> <span className="text-realb">B</span>
            </span>
          </div>
          <LineChart series={s} height={150} xFormat={(x) => fmtClock(x)} yMin={0} />
        </div>
      ))}
      <div className="col-span-full text-[10px] text-slate-600">
        Client keeps the last {liveBus.history.A.length || liveBus.history.B.length} received frames (max 900) — sampled at the WebSocket rate, not every SUMO step.
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ legend / display settings
export function Legend() {
  const { palette, setPalette, colorMode, setColorMode, interpolate, setInterpolate, pitch3d, setPitch3d, showSegments, setShowSegments, fps, setFps, selection } = useApp();
  const [open, setOpen] = useState(true);
  // collapse automatically while a vehicle card is open (they share the left edge)
  useEffect(() => setOpen(!selection), [selection?.vid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-950/90 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 shadow-xl hover:text-accent">
        {(["conventional", "connected", "slow", "congested", "selected"] as (keyof Palette)[]).map((k) => (
          <span key={k} className="h-2 w-2 rounded-full" style={{ background: palette[k] }} />
        ))}
        Legend ▴
      </button>
    );
  const items: [keyof Palette, string, boolean][] = [
    ["conventional", "Conventional", true],
    ["connected", "Connected (FLOW user)", true],
    ["acting", "Acting on accepted advice", true],
    ["slow", "Slow  < 60% of 60 mph", colorMode === "speed"],
    ["congested", "Congested  < 30%", colorMode === "speed"],
    ["selected", "Selected vehicle", true],
  ];
  return (
    <div className="w-60 rounded-lg border border-ink-700 bg-ink-950/90 p-2.5 text-[11px] shadow-xl backdrop-blur">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Legend</span>
        <span className="flex items-center gap-2">
          <button type="button" className="text-[10px] text-slate-500 hover:text-accent" onClick={() => setPalette(DEFAULT_PALETTE)}>
            reset colours
          </button>
          <button type="button" className="text-[11px] text-slate-500 hover:text-accent" onClick={() => setOpen(false)} title="Collapse">
            ▾
          </button>
        </span>
      </div>
      <div className="mb-2 grid grid-cols-2 gap-1 rounded bg-ink-800 p-0.5">
        {(["speed", "connectivity"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setColorMode(m)}
            className={`rounded px-1.5 py-0.5 text-[10px] ${colorMode === m ? "bg-ink-600 text-accent" : "text-slate-400"}`}
          >
            by {m}
          </button>
        ))}
      </div>
      <div className="space-y-1">
        {items.map(([k, label, active]) => (
          <label key={k} className={`flex items-center gap-2 ${active ? "" : "opacity-35"}`}>
            <input type="color" value={palette[k]} onChange={(e) => setPalette({ ...palette, [k]: e.target.value })} className="h-3.5 w-3.5 cursor-pointer rounded-full border-0 bg-transparent p-0" />
            <span className="text-slate-300">{label}</span>
          </label>
        ))}
      </div>
      <div className="mt-2 space-y-1.5 border-t border-ink-700 pt-2">
        <Toggle checked={interpolate} onChange={setInterpolate} label="Interpolate between last 2 SUMO frames" title="Positions are blended between the two most recent real frames (display lags by ≤ 1 frame). Never extrapolated." />
        <Toggle checked={showSegments} onChange={setShowSegments} label="Colour mainline by segment speed" />
        <Toggle checked={pitch3d} onChange={setPitch3d} label="3D perspective" />
        <label className="flex items-center justify-between text-slate-400">
          <span>Frame rate</span>
          <select className="rounded border border-ink-600 bg-ink-950 px-1 font-mono text-[10px]" value={fps} onChange={(e) => setFps(+e.target.value)}>
            {[2, 5, 10, 15, 20].map((f) => (
              <option key={f} value={f}>
                {f} fps
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-2 flex items-center gap-3 border-t border-ink-700 pt-2 text-[10px] text-slate-500">
        <span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-cyan-300" /> mainline</span>
        <span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-slate-500" /> ramp</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> entry</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-orange-500" /> exit</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ vehicle card
function Kv({ k, v, mono = true }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-ink-800 py-[3px]">
      <span className="shrink-0 text-slate-500">{k}</span>
      <span className={`truncate text-right ${mono ? "font-mono tabular-nums" : ""} text-slate-200`}>{v}</span>
    </div>
  );
}

export function VehicleCard() {
  const sel = useApp((s) => s.selection);
  const setSel = useApp((s) => s.setSelection);
  const setRoute = useApp((s) => s.setRoute);
  const [data, setData] = useState<VehicleDetail | null>(null);
  const [gone, setGone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const realities = (Object.keys(useApp((s) => s.status?.realities) ?? {}) as Reality[]).sort();

  useEffect(() => {
    setData(null);
    setGone(false);
    setErr(null);
    if (!sel) return;
    let stop = false;
    let timer: number | undefined;
    const tick = async () => {
      let next = 1000;
      try {
        const d = await api.vehicle(sel.reality, sel.vid);
        if (stop) return;
        setData(d);
        setGone(false);
        setErr(null);
      } catch (e) {
        if (stop) return;
        const st = (e as { status?: number }).status;
        if (st === 404) setGone(true);
        else setErr(String((e as Error).message));
        next = 3000; // vehicle gone / error: keep checking, but slower
      }
      if (!stop) timer = window.setTimeout(tick, next);
    };
    tick();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [sel?.reality, sel?.vid]);

  const rec = data?.recommendation;
  const conf = useMemo(() => (rec && isNum(rec.confidence) ? rec.confidence : null), [rec]);
  if (!sel) return null;
  return (
    <div className="pointer-events-auto flex max-h-full w-[300px] flex-col rounded-lg border border-violet-500/40 bg-ink-950/95 text-[11px] shadow-2xl backdrop-blur">
      <div className="flex items-center justify-between border-b border-ink-700 px-3 py-2">
        <div>
          <div className="text-[10px] uppercase tracking-[0.14em] text-violet-300">Selected vehicle</div>
          <div className="font-mono text-sm text-slate-100">{sel.vid}</div>
        </div>
        <div className="flex items-center gap-1">
          {realities.length > 1 &&
            realities.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSel({ reality: r, vid: sel.vid })}
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${sel.reality === r ? "border-violet-400 text-violet-200" : "border-ink-600 text-slate-500"}`}
                title={`Same trip in Reality ${r}`}
              >
                {r}
              </button>
            ))}
          <button type="button" className="ml-1 px-1 text-slate-500 hover:text-slate-200" onClick={() => setSel(null)} title="Deselect">
            ✕
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
        {gone && (
          <div className="rounded border border-ink-600 bg-ink-800/60 px-2 py-2 text-slate-300">
            Arrived / left network in Reality {sel.reality} (or not yet inserted). The backend returns 404 for this id.
          </div>
        )}
        {err && <div className="text-red-300">{err}</div>}
        {!data && !gone && !err && <div className="text-slate-500">Loading /api/live/vehicle/{sel.reality}/{sel.vid}…</div>}
        {data && !gone && (
          <>
            <div className="mb-2 flex flex-wrap gap-1">
              <Badge tone={data.connected ? "green" : "slate"}>{data.connected ? "connected" : "conventional"}</Badge>
              <Badge>{data.vclass}</Badge>
              <Badge>{data.profile}</Badge>
              <Badge tone="violet">reality {sel.reality}</Badge>
            </div>
            <Kv k="Origin" v={decodeEntities(data.origin)} mono={false} />
            <Kv k="Destination" v={decodeEntities(data.destination)} mono={false} />
            <Kv k="Lane" v={`${data.lane} / ${data.n_lanes ?? "—"} (0 = rightmost)`} />
            <Kv k="Speed" v={`${fmt(mph(data.speed_mps), 1)} mph · ${fmt(kmh(data.speed_mps), 0)} km/h`} />
            <Kv k="Limit" v={data.limit_mps ? `${fmt(mph(data.limit_mps), 0)} mph · ${fmt(kmh(data.limit_mps), 0)} km/h` : "—"} />
            <Kv k="Accel" v={`${fmt(data.accel, 2)} m/s²`} />
            <Kv k="Position" v={`${data.dir ?? "—"} · km ${fmt(data.km, 2)}`} />
            <Kv k="Distance to exit" v={isNum(data.distance_to_exit_m) && data.distance_to_exit_m >= 0 ? `${fmt(data.distance_to_exit_m / 1000, 2)} km · ${fmt(data.distance_to_exit_m / 1609.34, 2)} mi` : "—"} />
            <Kv k="Est. remaining" v={isNum(data.est_remaining_s) ? fmtClock(data.est_remaining_s) : "—"} />
            <Kv k="Requested depart / elapsed" v={`${fmtClock(data.requested_depart)} / ${fmtClock(data.elapsed_s)}`} />
            <Kv k="Accept probability" v={fmt(data.accept_prob, 2)} />
            <Kv k="Lane changes · hard brakes" v={`${fmt(data.stats?.lane_changes)} · ${fmt(data.stats?.hard_brakes)}`} />
            <Kv k="Recs (acc / ign)" v={`${fmt(data.stats?.recs)} (${fmt(data.stats?.recs_accepted)} / ${fmt(data.stats?.recs_ignored)})`} />
            <div className="mt-2 rounded border border-ink-700 bg-ink-900 p-2">
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Current recommendation</div>
              {rec ? (
                <>
                  <div className="text-[12px] font-medium text-slate-100">{rec.text || "—"}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone="cyan">{rec.reason}</Badge>
                    <Badge tone={rec.status === "accepted" || rec.status === "acting" ? "green" : rec.status === "ignored" ? "amber" : "slate"}>{rec.status}</Badge>
                  </div>
                  {rec.explanation && <div className="mt-1 text-slate-400">{rec.explanation}</div>}
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-slate-500">confidence</span>
                    <div className="h-1.5 flex-1 rounded bg-ink-700">
                      <div className="h-1.5 rounded bg-accent" style={{ width: `${(conf ?? 0) * 100}%` }} />
                    </div>
                    <span className="font-mono">{fmt(conf, 2)}</span>
                  </div>
                  {rec.safety_constraints?.length > 0 && <div className="mt-1 text-[10px] text-slate-500">Safety: {rec.safety_constraints.join(" · ")}</div>}
                </>
              ) : (
                <div className="text-slate-500">{data.connected ? "No active recommendation." : "Not a FLOW user — receives no recommendations."}</div>
              )}
            </div>
            <button type="button" className="mt-2 w-full rounded border border-ink-600 py-1 text-[11px] text-slate-300 hover:border-accent/60 hover:text-accent" onClick={() => setRoute("drive")}>
              Open in FLOW Drive emulator →
            </button>
          </>
        )}
      </div>
    </div>
  );
}
