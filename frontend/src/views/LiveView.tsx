// 1. Live Simulation — Control Room. Dual reality (A = P0 conventional, B = chosen policy,
// identical trips) on synchronised maps, metrics, charts and space–time heatmaps.
import { useEffect, useRef, useState } from "react";
import { api, errMsg } from "../api";
import type { Reality, SegmentRow } from "../api";
import { ConfigForm } from "../components/ConfigForm";
import { Heatmap, SpeedRamp } from "../components/Heatmap";
import { LiveMap } from "../components/LiveMap";
import { Legend, LiveCharts, MetricsDashboard, VehicleCard } from "../components/LivePanels";
import { Badge, Button, ErrorBox, Field, Provenance, Slider, TextInput, Toggle } from "../components/ui";
import { liveBus } from "../lib/live";
import { usePoll } from "../lib/usePoll";
import { fmt, fmtClock } from "../lib/format";
import { useApp } from "../store";

function RealityLabel({ r }: { r: Reality }) {
  const st = useApp((s) => s.status);
  const info = st?.realities?.[r];
  const isDual = !!(st?.realities?.A && st?.realities?.B);
  useApp((s) => s.frameSeq);
  const f = liveBus.present[r] ? liveBus.realities[r].curr : null;
  let title: string;
  if (!info) title = r === "A" ? "REALITY A — Conventional (P0)" : "REALITY B — FLOW Intelligence";
  else if (r === "A") title = `REALITY A — Conventional (${info.policy})`;
  else title = `REALITY B — ${isDual ? "FLOW Intelligence" : "Single reality"} (${info.policy} @ ${(info.adoption * 100).toFixed(0)}% adoption)`;
  return (
    <div className={`rounded-md border px-2.5 py-1.5 shadow-lg backdrop-blur ${r === "A" ? "border-slate-500/50 bg-ink-950/85" : "border-teal-400/50 bg-ink-950/85"}`}>
      <div className={`text-[11px] font-semibold tracking-[0.12em] ${r === "A" ? "text-slate-300" : "text-teal-300"}`}>{title}</div>
      <div className="font-mono text-[10px] text-slate-500">
        {info ? (
          <>
            t = {fmtClock(f?.t ?? info.t)} · {fmt(f?.ids.length)} veh · seed {info.seed} · demand {info.demand_hash}
            {info.acceptance !== 1 && ` · accept ${(info.acceptance * 100).toFixed(0)}%`}
          </>
        ) : (
          "no session"
        )}
      </div>
    </div>
  );
}

function ControlPanel() {
  const { config, dual, setDual, playback, setPlayback, status, backendUp, setRoute, setBenchPrefill, patchConfig } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const state = status?.state ?? null;
  const down = backendUp === false ? "backend unreachable (start uvicorn on :8000)" : null;

  const act = async (name: string, fn: () => Promise<unknown>, ok?: (r: unknown) => string) => {
    setBusy(name);
    setMsg(null);
    try {
      const r = await fn();
      if (ok) setMsg({ ok: true, text: ok(r) });
      const s = await api.liveStatus();
      useApp.getState().setStatus(s);
    } catch (e) {
      setMsg({ ok: false, text: `${name} failed: ${errMsg(e)}` });
    } finally {
      setBusy(null);
    }
  };

  // playback speed → POST /api/live/speed (debounced), only while a session exists
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!state || state === "idle") return;
    const id = window.setTimeout(() => api.liveSpeed(playback).catch(() => undefined), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback]);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-ink-700 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Simulation control</span>
          <Badge tone={state === "running" ? "green" : state === "paused" ? "amber" : state === "error" ? "red" : state === "finished" ? "cyan" : "slate"}>{state ?? "offline"}</Badge>
        </div>
        <Button
          variant="primary"
          className="w-full"
          busy={busy === "Start"}
          disabledReason={down || (!config ? "options not loaded" : null)}
          onClick={() => act("Start", () => api.liveStart(config!, dual, playback))}
        >
          ▶ Start Simulation
        </Button>
        <div className="grid grid-cols-3 gap-1.5">
          <Button busy={busy === "Pause"} disabledReason={down || (state !== "running" ? "simulation is not running" : null)} onClick={() => act("Pause", api.livePause)}>
            Pause
          </Button>
          <Button busy={busy === "Resume"} disabledReason={down || (state !== "paused" ? "simulation is not paused" : null)} onClick={() => act("Resume", api.liveResume)}>
            Resume
          </Button>
          <Button
            variant="danger"
            busy={busy === "Reset"}
            disabledReason={down || (!state || state === "idle" ? "no session to reset" : null)}
            onClick={() => act("Reset", async () => { const r = await api.liveReset(); useApp.getState().setSelection(null); return r; })}
          >
            Reset
          </Button>
        </div>
        <Field label="Playback speed" hint={playback === 0 ? "max (as fast as possible)" : `${playback}× real time`}>
          <Slider value={playback} min={0} max={60} step={1} onChange={setPlayback} />
        </Field>
        <Toggle checked={dual} onChange={setDual} label="Dual reality (A = P0 conventional vs B = policy, same trips)" />
        {status?.error && <ErrorBox>{status.error.slice(0, 600)}</ErrorBox>}
        {msg && (msg.ok ? <div className="text-[11px] text-emerald-300">{msg.text}</div> : <ErrorBox>{msg.text}</ErrorBox>)}
      </div>
      <div className="flex-1 overflow-auto">
        <ConfigForm compact />
      </div>
      <div className="space-y-2 border-t border-ink-700 p-3">
        <Field label="Experiment name">
          <TextInput value={config?.name ?? ""} onChange={(v) => patchConfig((c) => ({ ...c, name: v }))} />
        </Field>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            busy={busy === "Save"}
            disabledReason={down || (!config?.name.trim() ? "enter an experiment name" : !/^[\w.-]+$/.test(config.name) ? "name: letters, digits, _ . - only" : null)}
            onClick={() => act("Save", () => api.saveExperiment(config!), (r) => `Saved ${(r as { saved: string }).saved} (hash ${(r as { config_hash: string }).config_hash})`)}
          >
            Save Experiment
          </Button>
          <Button
            disabledReason={!config ? "options not loaded" : null}
            onClick={() => {
              setBenchPrefill(true);
              setRoute("lab");
            }}
            title="Open the Research Lab benchmark launcher with this configuration"
          >
            Run Benchmark →
          </Button>
        </div>
      </div>
    </div>
  );
}

type DockTab = "dashboard" | "charts" | "heatmap";

function HeatmapPanel({ realities }: { realities: Reality[] }) {
  const a = usePoll(() => api.heatmap("A"), 5000, [], realities.includes("A"));
  const b = usePoll(() => api.heatmap("B"), 5000, [], realities.includes("B"));
  const data: Record<Reality, SegmentRow[]> = { A: a.data ?? [], B: b.data ?? [] };
  if (!realities.length) return <div className="flex h-full items-center justify-center text-xs text-slate-500">No live session.</div>;
  return (
    <div className="h-full overflow-auto">
      <div className="mb-2 flex items-center justify-between">
        <SpeedRamp />
        <span className="text-[10px] text-slate-500">GET /api/live/heatmap/{"{A|B}"} every 5 s · rows every 10 sim-s · 500 m bins</span>
      </div>
      <div className={`grid gap-3 ${realities.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {realities.map((r) => (
          <div key={r} className="grid grid-cols-2 gap-2">
            <Heatmap rows={data[r]} dir="NB" title={`${r} · northbound`} height={170} />
            <Heatmap rows={data[r]} dir="SB" title={`${r} · southbound`} height={170} />
          </div>
        ))}
      </div>
      {(a.error || b.error) && <div className="mt-2 text-[11px] text-red-300">{a.error || b.error}</div>}
    </div>
  );
}

export function LiveView() {
  const config = useApp((s) => s.config);
  const status = useApp((s) => s.status);
  const dualPref = useApp((s) => s.dual);
  const showSegments = useApp((s) => s.showSegments);
  const wsConnected = useApp((s) => s.wsConnected);
  const backendUp = useApp((s) => s.backendUp);
  const [tab, setTab] = useState<DockTab>("dashboard");
  const [dockOpen, setDockOpen] = useState(true);

  const sessionRealities = (Object.keys(status?.realities ?? {}) as Reality[]).sort();
  const hasSession = sessionRealities.length > 0;
  const shown: Reality[] = hasSession ? sessionRealities : dualPref ? ["A", "B"] : ["B"];
  const network = (hasSession ? status!.realities[sessionRealities[0]]!.network : config?.network) ?? "heft_l1";

  const segA = usePoll(() => api.segments("A"), 2000, [], showSegments && sessionRealities.includes("A"));
  const segB = usePoll(() => api.segments("B"), 2000, [], showSegments && sessionRealities.includes("B"));
  const seg = (r: Reality): SegmentRow | null => {
    const d = (r === "A" ? segA : segB).data;
    return d && "t" in d ? (d as SegmentRow) : null;
  };

  return (
    <div className="grid h-full grid-cols-[300px_1fr]">
      <aside className="h-full overflow-hidden border-r border-ink-700 bg-ink-900">
        <ControlPanel />
      </aside>
      <div className="flex h-full min-w-0 flex-col">
        <div className="relative min-h-0 flex-1">
          <div className={`grid h-full ${shown.length > 1 ? "grid-cols-2 gap-px bg-ink-700" : "grid-cols-1"}`}>
            {shown.map((r) => (
              <LiveMap key={`${r}-${shown.length}`} reality={r} network={network} label={<RealityLabel r={r} />} segRow={seg(r)} />
            ))}
          </div>
          <div className="absolute bottom-8 left-3 z-20">
            <Legend />
          </div>
          <div className="pointer-events-none absolute bottom-[76px] left-3 top-[84px] z-30 flex flex-col">
            <VehicleCard />
          </div>
          {!hasSession && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-center">
              <div className="rounded-lg border border-ink-600 bg-ink-950/90 px-5 py-3 text-center shadow-2xl">
                <div className="text-sm font-medium text-slate-200">{backendUp === false ? "Backend disconnected" : "No live session"}</div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {backendUp === false
                    ? "Start the API: uvicorn backend.flow_api.app:app --port 8000"
                    : "Configure the scenario on the left and press Start Simulation. Vehicles are drawn only from SUMO frames."}
                </div>
              </div>
            </div>
          )}
          <div className="absolute bottom-8 right-3 z-20 flex flex-col items-end gap-1">
            <Provenance compact />
            <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${wsConnected ? "border-emerald-500/40 text-emerald-300" : "border-red-500/40 text-red-300"}`}>
              ws {wsConnected ? "connected" : "reconnecting…"}
            </span>
          </div>
        </div>
        <div className={`border-t border-ink-700 bg-ink-900 ${dockOpen ? "h-[300px]" : "h-9"} flex flex-col transition-[height]`}>
          <div className="flex h-9 shrink-0 items-center gap-1 border-b border-ink-700 px-2">
            {(["dashboard", "charts", "heatmap"] as DockTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTab(t);
                  setDockOpen(true);
                }}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${tab === t && dockOpen ? "bg-ink-700 text-accent" : "text-slate-400 hover:text-slate-200"}`}
              >
                {t === "dashboard" ? "Metrics A vs B" : t === "charts" ? "Time series" : "Space–time heatmap"}
              </button>
            ))}
            <span className="ml-3 hidden text-[10px] text-slate-500 xl:inline">
              Δ from a single live run (one seed) — indicative only. Use Research Lab benchmarks for paired-seed CIs.
            </span>
            <button type="button" className="ml-auto px-2 font-mono text-xs text-slate-500 hover:text-slate-200" onClick={() => setDockOpen(!dockOpen)}>
              {dockOpen ? "▾" : "▴"}
            </button>
          </div>
          {dockOpen && (
            <div className="min-h-0 flex-1 p-3">
              {tab === "dashboard" && <MetricsDashboard />}
              {tab === "charts" && <LiveCharts />}
              {tab === "heatmap" && <HeatmapPanel realities={sessionRealities} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
