// 7. FLOW Research — public pages. Validated simulation results (pulled live) are kept
// separate from future concepts. No partners, clients, patents or real-world results exist.
import type { ReactNode } from "react";
import { api } from "../api";
import { Badge, Empty, ErrorBox, Provenance } from "../components/ui";
import { usePoll } from "../lib/usePoll";
import { fmtPct, fmtSignedPct } from "../lib/format";
import { useApp } from "../store";
import { CompareStrategies } from "./LabView";

const PAGES: [string, string][] = [
  ["overview", "Overview"],
  ["twin", "Digital twin"],
  ["learning", "How the AI learns"],
  ["evaluation", "Evaluation"],
  ["human", "Human integration"],
  ["results", "Benchmark results"],
  ["device", "Device concept"],
  ["docs", "Documentation"],
  ["partnerships", "Partnerships"],
  ["limitations", "Limitations"],
];

function H({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-8">
      <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.3em] text-accent">{kicker}</div>
      <h1 className="text-3xl font-semibold tracking-tight text-white md:text-4xl">{title}</h1>
      {children && <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-slate-400">{children}</p>}
    </header>
  );
}
function Card({ title, children, tone }: { title: string; children: ReactNode; tone?: string }) {
  return (
    <div className={`rounded-xl border ${tone ?? "border-ink-700"} bg-ink-900/60 p-5`}>
      <h3 className="mb-2 text-sm font-semibold text-slate-100">{title}</h3>
      <div className="text-[13px] leading-relaxed text-slate-400">{children}</div>
    </div>
  );
}

function Pipeline({ steps }: { steps: [string, string, string][] }) {
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-stretch">
      {steps.map(([n, t, d], i) => (
        <div key={n} className="flex flex-1 items-center gap-2">
          <div className="flex-1 rounded-xl border border-ink-700 bg-gradient-to-b from-ink-800 to-ink-900 p-4">
            <div className="font-mono text-[10px] text-accent">{n}</div>
            <div className="mt-1 text-sm font-semibold text-white">{t}</div>
            <div className="mt-1 text-[12px] leading-snug text-slate-400">{d}</div>
          </div>
          {i < steps.length - 1 && <div className="hidden text-accent/60 lg:block">→</div>}
        </div>
      ))}
    </div>
  );
}

function Overview() {
  const setRoute = useApp((s) => s.setRoute);
  return (
    <>
      <section className="relative mb-12 overflow-hidden rounded-2xl border border-ink-700 bg-[radial-gradient(ellipse_at_top_left,rgba(34,211,238,0.18),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(45,212,191,0.12),transparent_50%)] p-10">
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-30" viewBox="0 0 800 300" preserveAspectRatio="none">
          {Array.from({ length: 7 }, (_, i) => (
            <path key={i} d={`M0 ${70 + i * 28} C 200 ${40 + i * 30}, 420 ${120 + i * 22}, 800 ${60 + i * 30}`} stroke="#22d3ee" strokeOpacity={0.15 + i * 0.05} fill="none" strokeWidth={1} />
          ))}
        </svg>
        <div className="relative">
          <Badge tone="cyan">Research prototype · simulation only</Badge>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-white md:text-5xl">
            Can a few voluntary, legal driving hints make a motorway flow better?
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-slate-300">
            FLOW is a microscopic traffic-simulation laboratory for Florida's Turnpike / Homestead Extension (HEFT, SR 821) in Miami. It tests whether advice to a
            fraction of drivers — speed harmonisation, early lane positioning, merge cooperation, following distance — can reduce congestion{" "}
            <b className="text-white">without changing</b> schedules, destinations, demand, infrastructure or anyone's freedom to choose.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" onClick={() => setRoute("live")} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-ink-950 hover:bg-accent-soft">
              Open the control room
            </button>
            <button type="button" onClick={() => setRoute("research", "results")} className="rounded-md border border-ink-500 px-4 py-2 text-sm text-slate-200 hover:border-accent">
              See benchmark results
            </button>
          </div>
          <div className="mt-6">
            <Provenance />
          </div>
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="The problem">
          Recurrent motorway congestion is often triggered by small disturbances — late merges, lane changes near exits, abrupt braking — that propagate upstream as
          stop-and-go waves.
        </Card>
        <Card title="The hypothesis">
          If a fraction of drivers receive timely, safe, advisory hints, the disturbances that start waves can be damped. Demand, routes and departure times stay
          identical across compared scenarios.
        </Card>
        <Card title="The method">
          Two realities run in lockstep on the same trip list: A drives conventionally, B receives FLOW advice. Differences are measured over paired random seeds with
          confidence intervals.
        </Card>
      </div>
    </>
  );
}

function Twin() {
  return (
    <>
      <H kicker="Digital twin" title="From OpenStreetMap to a running simulation">
        The road network is real geometry; everything that moves on it is simulated. Each stage is reproducible and stored with its configuration hash.
      </H>
      <Pipeline
        steps={[
          ["01 · GEO", "OpenStreetMap", "Motorway, ramps, lane counts and speed limits are extracted from OSM. Missing tags are logged, never silently filled."],
          ["02 · SUMO", "netconvert → SUMO", "Geometry becomes a SUMO network; entries and exits become OD interfaces along a km reference line."],
          ["03 · TraCI", "Live control loop", "Synthetic trips are inserted; every control interval the policy observes the state through TraCI."],
          ["04 · Policies", "P0 … P5", "Conventional baseline, speed harmonisation, exit positioning, merge cooperation, combined, learned."],
          ["05 · SENTINEL", "Safety filter", "Hard constraints: never above the limit, gentle deceleration, no closed lanes, minimum gaps, abstain when uncertain."],
          ["06 · BRIDGE", "Driver instruction", "Accepted recommendations become short, advisory text/voice/LED/haptic cues."],
        ]}
      />
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card title="Dual reality">Reality A (P0) and Reality B (chosen policy) share an identical trip file — same vehicles, origins, destinations and requested departure times.</Card>
        <Card title="Nothing is removed">Vehicles waiting to enter (insertion backlog) are counted in every metric. No vehicle is deleted to make a strategy look better.</Card>
      </div>
    </>
  );
}

function Learning() {
  return (
    <>
      <H kicker="How the AI learns" title="Numeric optimisation, honest splits">
        Control decisions are numeric — heuristics, Bayesian optimisation, and (planned) reinforcement learning. Language models never decide per-vehicle actions.
      </H>
      <Pipeline
        steps={[
          ["Stage 1", "Heuristics", "Hand-designed policies P1–P4 with interpretable parameters."],
          ["Stage 2", "Bayesian optimisation", "The Learning Lab searches policy parameters on training seeds; unsafe or degenerate trials are discarded with reasons."],
          ["Stage 3", "Reinforcement learning", "Planned. Same safety filter, same evaluation protocol."],
        ]}
      />
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Card title="Train">Disjoint seed range used for parameter search only. Success here is not evidence.</Card>
        <Card title="Validation">Separate seeds used to select one candidate policy.</Card>
        <Card title="Test">Held-out seeds, touched once, for the reported benchmark.</Card>
      </div>
    </>
  );
}

function Evaluation() {
  return (
    <>
      <H kicker="Evaluation" title="How strategies are compared">
        Every number comes from stored SUMO runs with an experiment id, seed and configuration hash.
      </H>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Paired seeds">Each policy run is paired with a P0 run on the same seed (identical trips). Effects are relative changes (B − A) / A per pair.</Card>
        <Card title="Confidence intervals">Bootstrap 95% CIs over seeds and a Wilcoxon signed-rank p-value. A ✱ marks a CI that excludes zero; with few seeds, results are preliminary.</Card>
        <Card title="Equity">On identical trips: who gains and who loses, by driver profile, direction and origin–destination group. Averages can hide losers.</Card>
        <Card title="Safety & ablations">SENTINEL audits every run; filter rejections are reported. Combined policies are compared against their components.</Card>
        <Card title="Negative results">Null and negative effects are reported exactly like positive ones.</Card>
        <Card title="Metrics">System time per requested trip, person-hours, completed trips, entry wait, hard/emergency braking, lane changes, congestion km·h, CO₂ estimate.</Card>
      </div>
    </>
  );
}

function Human() {
  return (
    <>
      <H kicker="Human integration" title="Advice, never control">
        <Badge tone="violet">concept</Badge> FLOW only ever suggests. Drivers keep full control and can ignore any hint.
      </H>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Simulated drivers">Synthetic profiles (prudent, normal, impatient, aggressive, distracted, commercial) accept or ignore advice with profile-specific probabilities.</Card>
        <Card title="Non-distracting by design">One active instruction at a time; at most one new instruction per 8 s; wording is advisory (“when safe”).</Card>
        <Card title="Abstain when unsure">If localisation, connectivity or sensing is insufficient, the system says nothing specific rather than guessing.</Card>
        <Card title="Explore it">Use FLOW Drive to see exactly what one simulated driver would receive, under GPS error, latency, a blocked camera or lost connection.</Card>
      </div>
    </>
  );
}

function Results() {
  const groups = usePoll(api.results, 0, []);
  const withReport = (groups.data ?? []).filter((g) => g.runs > 0);
  return (
    <>
      <H kicker="Benchmark results" title="Simulation results, pulled live from the lab">
        Results below are read directly from the backend (<span className="font-mono">/api/results</span>, <span className="font-mono">/api/reports</span>). Groups run on
        held-out <b>test</b> seeds are shown separately from validation/training groups, which are preliminary.
      </H>
      <div className="mb-4">
        <Provenance />
      </div>
      {groups.error && <ErrorBox>Backend unavailable: {groups.error}</ErrorBox>}
      {groups.data && withReport.length === 0 && <Empty title="No validated results yet">No benchmark has been stored. Nothing is shown until SUMO has produced results.</Empty>}
      <div className="space-y-6">
        {withReport.map((g) => (
          <GroupResult key={g.group} group={g.group} />
        ))}
      </div>
    </>
  );
}

function GroupResult({ group }: { group: string }) {
  const rep = usePoll(() => api.report(group), 0, [group]);
  if (rep.error) return <ErrorBox>{group}: {rep.error}</ErrorBox>;
  if (!rep.data) return <div className="text-xs text-slate-500">Loading {group}…</div>;
  const r = rep.data;
  const split = (r.payload as { split?: string } | null | undefined)?.split ?? "unknown";
  const heldOut = split === "test";
  return (
    <section className={`rounded-xl border p-5 ${heldOut ? "border-emerald-500/30" : "border-ink-700"} bg-ink-900/50`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-mono text-sm text-white">{group}</h2>
        <Badge tone={heldOut ? "green" : "amber"}>{heldOut ? "held-out test seeds" : `preliminary · ${split} seeds`}</Badge>
        <span className="text-[11px] text-slate-500">{r.n_runs} runs · generated {r.generated_utc}</span>
      </div>
      {r.comparisons.length === 0 ? (
        <div className="text-xs text-slate-500">No paired comparisons in this group.</div>
      ) : (
        <>
          <CompareStrategies report={r} />
          <table className="mt-3 w-full text-[12px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-1 text-left font-medium">strategy</th>
                <th className="text-left font-medium">n</th>
                {Object.values(r.comparisons[0].effects).slice(0, 4).map((e) => (
                  <th key={e.label} className="text-right font-medium">
                    {e.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.comparisons.map((c, i) => (
                <tr key={i} className="border-t border-ink-800">
                  <td className="py-1 font-mono">
                    {c.policy} @ {fmtPct(c.adoption, 0)}
                    {/placebo/i.test(c.policy) && <span className="ml-2 text-[10px] text-slate-500">(placebo = noise floor)</span>}
                  </td>
                  <td className="font-mono text-slate-500">{c.n_seeds}</td>
                  {Object.values(c.effects).slice(0, 4).map((e) => (
                    <td key={e.label} className={`text-right font-mono ${e.ci_excludes_zero ? (e.direction === "improved" ? "text-emerald-400" : "text-rose-400") : "text-slate-400"}`}>
                      {fmtSignedPct(e.mean_rel_change)} <span className="text-slate-600">[{fmtSignedPct(e.ci95_rel[0], 1)}, {fmtSignedPct(e.ci95_rel[1], 1)}]</span>
                      {e.ci_excludes_zero ? " ✱" : ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-1 text-[11px] text-slate-500">
            Effects measured {(r.comparisons.find((c) => c.policy !== "P0-placebo") ?? r.comparisons[0])?.basis ?? "vs P0"}.
          </div>
        </>
      )}
      <div className="mt-2 text-[10px] text-amber-300/70">{r.provenance}</div>
    </section>
  );
}

function Device() {
  return (
    <>
      <H kicker="Device concept" title="FLOW Drive — a future concept">
        <Badge tone="violet">FUTURE CONCEPT · not built · not tested</Badge>
      </H>
      <div className="mb-4 rounded-xl border border-violet-500/30 bg-violet-500/5 p-4 text-[13px] text-violet-100">
        This page describes an idea, not a product. No hardware exists, nothing has been road-tested, and no result on this site comes from a real device.
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Conceptual sensing">Front camera (lane detection), GPS, IMU, phone link over Bluetooth.</Card>
        <Card title="Conceptual output">Compact display, LED colour, soft/short haptic cue, optional voice.</Card>
        <Card title="Graceful degradation">Lane-level advice is withheld when GPS error exceeds 5 m or the camera is blocked; stale advice is dropped; offline means silent.</Card>
      </div>
      <p className="mt-4 text-[13px] text-slate-400">The emulator in the platform (FLOW Drive view) renders exactly what a simulated vehicle would receive under configurable faults.</p>
    </>
  );
}

function Docs() {
  const docs: [string, string][] = [
    ["CLAUDE.md", "Mission, scientific rules, safety rules, layout"],
    ["docs/API_CONTRACT.md", "Backend ⇄ frontend REST + WebSocket contract"],
    ["PROJECT_PLAN.md", "Project plan"],
    ["PROGRESS.md", "Progress log"],
    ["DECISIONS.md", "Architecture decisions"],
    ["DATA_SOURCES.md", "Data sources and provenance"],
    ["EXPERIMENT_LOG.md", "Experiment log"],
    ["SAFETY_REQUIREMENTS.md", "SENTINEL safety requirements"],
    ["KNOWN_LIMITATIONS.md", "Known limitations"],
    ["frontend/README.md", "How to run and the frontend architecture"],
  ];
  return (
    <>
      <H kicker="Documentation" title="Repository documents">
        Documents live in the project repository (paths relative to the repo root). Some may still be in preparation.
      </H>
      <div className="grid gap-2 md:grid-cols-2">
        {docs.map(([p, d]) => (
          <div key={p} className="flex items-center justify-between rounded-lg border border-ink-700 bg-ink-900/60 px-4 py-3">
            <span className="font-mono text-[13px] text-accent">{p}</span>
            <span className="text-[12px] text-slate-500">{d}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function Partnerships() {
  return (
    <>
      <H kicker="Partnerships" title="Collaboration" />
      <div className="rounded-xl border border-ink-600 bg-ink-900/70 p-6">
        <p className="text-lg font-medium text-white">FLOW is a research prototype. No partnerships, clients or pilots exist.</p>
        <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-slate-400">
          We would welcome collaboration with transportation researchers, agencies and practitioners — especially on calibrating demand against public traffic counts,
          reviewing the safety requirements, and designing human-factors studies. Collaboration would start with open review of the methods and data.
        </p>
      </div>
    </>
  );
}

function Limitations() {
  const items = [
    ["Synthetic demand", "Traffic demand and its daily profile are synthetic and not calibrated to FDOT counts. Results must not be read as predictions for real Miami traffic."],
    ["Simulation only", "All metrics come from SUMO microsimulation with modelled drivers. Real driver response to advice is unknown."],
    ["No road testing", "Nothing has been tested on public roads. No device exists."],
    ["Behaviour models", "Driver profiles and acceptance probabilities are assumptions, not measured behaviour."],
    ["Network coverage", "OSM tags may be incomplete; defaulted lane counts or speed limits are logged in the GEO validation report."],
    ["Statistical power", "Benchmarks with few seeds produce wide confidence intervals; treat them as preliminary."],
    ["Emissions", "CO₂ is a model estimate (HBEFA via SUMO), not a measurement."],
  ];
  return (
    <>
      <H kicker="Limitations" title="What this work does not show" />
      <div className="grid gap-3 md:grid-cols-2">
        {items.map(([t, d]) => (
          <Card key={t} title={t} tone="border-amber-500/20">
            {d}
          </Card>
        ))}
      </div>
    </>
  );
}

export function ResearchView() {
  const page = useApp((s) => s.researchPage);
  const setRoute = useApp((s) => s.setRoute);
  const body: Record<string, ReactNode> = {
    overview: <Overview />,
    twin: <Twin />,
    learning: <Learning />,
    evaluation: <Evaluation />,
    human: <Human />,
    results: <Results />,
    device: <Device />,
    docs: <Docs />,
    partnerships: <Partnerships />,
    limitations: <Limitations />,
  };
  return (
    <div className="flex h-full flex-col bg-[#06080c]">
      <nav className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-ink-700 bg-ink-950/80 px-6 py-2 backdrop-blur">
        <span className="mr-4 whitespace-nowrap text-sm font-semibold tracking-wide text-white">
          FLOW <span className="font-normal text-slate-500">Research</span>
        </span>
        {PAGES.map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setRoute("research", k)}
            className={`whitespace-nowrap rounded px-2.5 py-1 text-[12px] ${page === k ? "bg-ink-700 text-accent" : "text-slate-400 hover:text-slate-200"}`}
          >
            {l}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-6 py-10">{body[page] ?? <Overview />}</div>
        <footer className="border-t border-ink-800 px-6 py-6 text-center text-[11px] text-slate-600">
          FLOW — research and simulation platform only. FLOW never controls steering, throttle or brakes. Map data © OpenStreetMap contributors.
        </footer>
      </div>
    </div>
  );
}
