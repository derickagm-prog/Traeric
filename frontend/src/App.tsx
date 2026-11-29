import { useEffect, useState, type ReactNode } from "react";
import { api, errMsg } from "./api";
import { Badge } from "./components/ui";
import { useLiveSocket } from "./lib/live";
import { fmtClock } from "./lib/format";
import { type Route, useApp } from "./store";
import { DiscoveriesView } from "./views/DiscoveriesView";
import { DriveView } from "./views/DriveView";
import { KnowledgeView } from "./views/KnowledgeView";
import { LabView } from "./views/LabView";
import { LearningView } from "./views/LearningView";
import { LiveView } from "./views/LiveView";
import { ResearchView } from "./views/ResearchView";

const I = (d: string) => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const NAV: [Route, string, ReactNode][] = [
  ["live", "Live Simulation", I("M3 12h4l3-8 4 16 3-8h4")],
  ["lab", "Research Lab", I("M9 3v6L4 19a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-5-10V3M8 3h8M7 15h10")],
  ["learning", "AI Training", I("M12 3a4 4 0 0 0-4 4v1a4 4 0 0 0-3 7 4 4 0 0 0 7 4 4 4 0 0 0 7-4 4 4 0 0 0-3-7V7a4 4 0 0 0-4-4zM12 3v18")],
  ["discoveries", "Discoveries", I("M12 2l2.6 6.3L21 9l-5 4.5L17.5 21 12 17.3 6.5 21 8 13.5 3 9l6.4-.7z")],
  ["kb", "Knowledge Base", I("M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3")],
  ["drive", "FLOW Drive", I("M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2")],
  ["research", "FLOW Research", I("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18")],
];

function StatusBar() {
  const { backendUp, wsConnected, status } = useApp();
  const st = status?.state;
  const r = status?.realities ?? {};
  const t = r.B?.t ?? r.A?.t;
  return (
    <div className="flex h-9 shrink-0 items-center gap-3 border-b border-ink-700 bg-ink-950 px-3 text-[11px]">
      <span className="flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${backendUp ? "bg-emerald-400" : backendUp === false ? "bg-red-500" : "bg-slate-500"}`} />
        <span className="text-slate-400">API {backendUp ? "online" : backendUp === false ? "unreachable" : "…"}</span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? "bg-emerald-400" : "bg-red-500"}`} />
        <span className="text-slate-400">stream {wsConnected ? "live" : "offline"}</span>
      </span>
      <span className="h-4 w-px bg-ink-700" />
      <Badge tone={st === "running" ? "green" : st === "paused" ? "amber" : st === "error" ? "red" : st === "finished" ? "cyan" : "slate"}>{st ?? "no status"}</Badge>
      {t !== undefined && (
        <span className="font-mono text-slate-300">
          sim t {fmtClock(t)} · {status?.speed === 0 ? "max speed" : `${status?.speed}×`} · wall {fmtClock(status?.wall_elapsed_s)}
        </span>
      )}
      {r.B && (
        <span className="font-mono text-slate-500">
          {r.B.network} · B={r.B.policy} @ {(r.B.adoption * 100).toFixed(0)}% · seed {r.B.seed}
        </span>
      )}
      <span className="ml-auto hidden text-slate-600 md:inline">Simulation only · no real-world control</span>
    </div>
  );
}

export function App() {
  useLiveSocket();
  const route = useApp((s) => s.route);
  const setRoute = useApp((s) => s.setRoute);
  const options = useApp((s) => s.options);
  const backendUp = useApp((s) => s.backendUp);
  const [optErr, setOptErr] = useState<string | null>(null);

  useEffect(() => {
    if (options || backendUp === false) return;
    let stop = false;
    api
      .options()
      .then((o) => {
        if (stop) return;
        useApp.getState().setOptions(o);
        if (!useApp.getState().config) {
          const d = o.defaults;
          // Control-room starting point: backend defaults, with Reality B showing a FLOW policy
          // (P4 @ 25 %) so the dual view compares something. Every field stays editable.
          useApp.getState().setConfig({
            ...d,
            name: "control_room",
            policy: d.policy === "P0" && o.policies.P4 ? "P4" : d.policy,
            adoption: d.adoption === 0 ? 0.25 : d.adoption,
            demand: { ...d.demand, rate_veh_s: d.demand.rate_veh_s ?? 2 },
          });
        }
        setOptErr(null);
      })
      .catch((e) => !stop && setOptErr(errMsg(e)));
    return () => {
      stop = true;
    };
  }, [options, backendUp]);

  const view: Record<Route, ReactNode> = {
    live: <LiveView />,
    lab: <LabView />,
    learning: <LearningView />,
    discoveries: <DiscoveriesView />,
    kb: <KnowledgeView />,
    drive: <DriveView />,
    research: <ResearchView />,
  };

  return (
    <div className="flex h-full bg-ink-950 text-slate-200">
      <nav className="flex w-[60px] shrink-0 flex-col items-center gap-1 border-r border-ink-700 bg-ink-950 py-3">
        <button type="button" onClick={() => setRoute("research", "overview")} className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400/25 to-teal-500/10 ring-1 ring-cyan-400/40" title="FLOW">
          <svg viewBox="0 0 32 32" className="h-5 w-5">
            <path d="M5 21c6-10 14-10 22-2" stroke="#22d3ee" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M5 14c6-6 12-6 18-1" stroke="#2dd4bf" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".6" />
          </svg>
        </button>
        {NAV.map(([r, label, icon]) => (
          <button
            key={r}
            type="button"
            title={label}
            onClick={() => setRoute(r)}
            className={`group relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${route === r ? "bg-ink-700 text-accent" : "text-slate-500 hover:bg-ink-800 hover:text-slate-200"}`}
          >
            {route === r && <span className="absolute -left-[10px] h-5 w-[3px] rounded-r bg-accent" />}
            {icon}
            <span className="pointer-events-none absolute left-12 z-50 hidden whitespace-nowrap rounded border border-ink-600 bg-ink-900 px-2 py-1 text-[11px] text-slate-200 shadow-lg group-hover:block">{label}</span>
          </button>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <StatusBar />
        {optErr && route !== "research" && (
          <div className="border-b border-red-500/30 bg-red-500/5 px-3 py-1 text-[11px] text-red-300">Could not load /api/options: {optErr}. Configuration forms are unavailable until the backend responds.</div>
        )}
        <main className="min-h-0 flex-1">{view[route]}</main>
      </div>
    </div>
  );
}
