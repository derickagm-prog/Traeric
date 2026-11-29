// 3. AI Training (Learning Lab) — numeric policy search (no LLM in the loop).
import { useEffect, useState } from "react";
import { api, errMsg } from "../api";
import { LineChart } from "../components/charts";
import { Badge, Button, Empty, ErrorBox, Field, NumInput, Panel, Stat, TextInput } from "../components/ui";
import { usePoll } from "../lib/usePoll";
import { fmt, fmtClock, fmtSignedPct, isNum } from "../lib/format";
import { useApp } from "../store";
import { JobsTable } from "./LabView";

type Trial = Record<string, unknown>;

function asArray(v: unknown): Trial[] {
  return Array.isArray(v) ? (v as Trial[]) : [];
}
function short(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toPrecision(4);
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}
function ParamList({ p }: { p: unknown }) {
  if (!p || typeof p !== "object") return <span className="text-slate-500">—</span>;
  return (
    <span className="font-mono text-[10px] text-slate-400">
      {Object.entries(p as Record<string, unknown>).map(([k, v]) => (
        <span key={k} className="mr-2">
          {k}=<span className="text-slate-200">{short(v)}</span>
        </span>
      ))}
    </span>
  );
}

function SystemStrip() {
  const sys = usePoll(api.system, 3000, []);
  if (sys.error) return <div className="text-[11px] text-red-300">/api/system: {sys.error}</div>;
  const s = sys.data;
  return (
    <div className="grid grid-cols-4 gap-4">
      <Stat label="CPU" value={s ? `${fmt(s.cpu_percent, 0)} %` : "—"} sub={s ? `${s.cpus} logical cores` : undefined} />
      <Stat label="RAM" value={s ? `${fmt(s.ram_used_gb, 1)} / ${fmt(s.ram_total_gb, 1)} GB` : "—"} />
      <Stat label="GPU" value={s ? s.gpu ?? "none detected" : "—"} />
      <div className="h-full">
        {s && (
          <div className="mt-3 h-1.5 w-full rounded bg-ink-700">
            <div className="h-1.5 rounded bg-accent" style={{ width: `${Math.min(100, s.cpu_percent)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

function RunProgress({ run }: { run: string }) {
  const p = usePoll(() => api.learning(run), 3000, [run]);
  if (p.error) return <ErrorBox>/api/learning/{run}: {p.error}</ErrorBox>;
  if (!p.data) return <div className="text-xs text-slate-500">Loading…</div>;
  const d = p.data;
  const trials = asArray(d.trials);
  const discarded = asArray(d.discarded);
  const validation = asArray(d.validation);
  const best = isNum(d.best_value) ? (d.best_value as number) : null;
  const objective = typeof d.objective === "string" ? d.objective : "";
  const minimise = /lower is better/i.test(objective);
  // learning curve: every completed trial's objective, plus best-so-far over FEASIBLE trials (as defined by the backend)
  let run_best: number | null = null;
  const vals: [number, number | null][] = [];
  const bestSoFar: [number, number | null][] = [];
  trials.forEach((t, i) => {
    const x = isNum(t.trial) ? (t.trial as number) : i;
    const v = isNum(t.value) ? (t.value as number) : null;
    vals.push([x, v]);
    if (v !== null && t.feasible !== false && minimise) run_best = run_best === null ? v : Math.min(run_best, v);
    bestSoFar.push([x, run_best]);
  });
  const sel = d.selected as Record<string, unknown> | null | undefined;
  const res = d.resources as { cpu_percent?: number; ram_gb?: number } | undefined;
  const constraints = Array.isArray(d.constraints) ? (d.constraints as string[]) : [];
  const known = new Set(["trials", "discarded", "best_params", "best_value", "best_trial", "selected", "state", "kind", "trials_done", "validation", "objective", "constraints", "train_seeds", "validation_seeds", "resources", "elapsed_s", "elapsed_prev", "run", "base", "adoption"]);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-6 gap-4">
        <Stat label="State" value={short(d.state)} />
        <Stat label="Trials done" value={short(d.trials_done ?? trials.length)} />
        <Stat label="Best feasible objective" value={best !== null ? fmtSignedPct(best, 2) : "—"} sub={d.best_trial !== undefined ? `trial #${short(d.best_trial)}` : undefined} />
        <Stat label="Discarded" value={String(discarded.length)} />
        <Stat label="Elapsed" value={isNum(d.elapsed_s) ? fmtClock(d.elapsed_s) : "—"} />
        <Stat label="Job CPU / RAM" value={res ? `${fmt(res.cpu_percent, 0)}% · ${fmt(res.ram_gb, 1)} GB` : "—"} />
      </div>
      <Panel title="Setup">
        <div className="grid grid-cols-2 gap-4 text-[11px]">
          <div>
            <div className="text-slate-500">Method</div>
            <div className="text-slate-200">{short(d.kind)}</div>
            <div className="mt-1 text-slate-500">Objective</div>
            <div className="text-slate-200">{objective || "—"}</div>
            <div className="mt-1 text-slate-500">Seeds</div>
            <div className="font-mono text-slate-300">
              train {short(d.train_seeds)} · validation {short(d.validation_seeds)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Hard constraints (violations → discarded)</div>
            <ul className="list-inside list-disc text-slate-300">
              {constraints.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        </div>
      </Panel>
      <Panel title="Learning curve — objective per trial (training seeds)">
        <LineChart
          series={[
            { name: "trial", color: "#22d3ee", points: vals },
            ...(minimise ? [{ name: "best feasible so far", color: "#34d399", points: bestSoFar, dashed: true }] : []),
          ]}
          height={190}
          xLabel="trial #"
        />
        <div className="mt-1 text-[10px] text-slate-500">Objective values are relative changes vs P0 reported by the backend. Training-seed performance is not evidence of success; see validation below.</div>
      </Panel>
      <div className="grid grid-cols-2 gap-3">
        <Panel title="Best policy on training seeds">
          <ParamList p={d.best_params} />
        </Panel>
        <Panel title="Selected policy after validation (unseen seeds)">
          {sel ? (
            <div className="space-y-1 text-[11px]">
              <Badge tone={sel.generalises ? "green" : "amber"}>{sel.generalises ? "generalises" : "not validated"}</Badge>
              <div className="text-slate-300">{short(sel.note)}</div>
              <div className="font-mono text-slate-400">
                trial #{short(sel.trial)} · train {fmtSignedPct(sel.train_value)} · validation {fmtSignedPct(sel.val_value)}
                {Array.isArray(sel.val_ci) ? ` [${fmtSignedPct((sel.val_ci as number[])[0])}, ${fmtSignedPct((sel.val_ci as number[])[1])}]` : ""}
              </div>
              <ParamList p={sel.params} />
            </div>
          ) : (
            <span className="text-[11px] text-slate-500">{validation.length ? "No candidate passed validation." : "Not selected yet — validation runs after the search."}</span>
          )}
        </Panel>
      </div>
      <Panel title={`Trials (${trials.length})`}>
        {trials.length === 0 ? (
          <Empty title="No trials yet" />
        ) : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-[11px]">
              <thead className="sticky top-0 bg-ink-900 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-1 text-left font-medium">#</th>
                  <th className="text-left font-medium">status</th>
                  <th className="text-right font-medium">objective</th>
                  <th className="pl-3 text-left font-medium">params</th>
                  <th className="text-left font-medium">constraint violations</th>
                </tr>
              </thead>
              <tbody>
                {trials.map((t, i) => {
                  const viol = Array.isArray(t.violations) ? (t.violations as string[]) : [];
                  return (
                    <tr key={i} className={`border-t border-ink-800 align-top ${t.trial === d.best_trial ? "bg-emerald-500/5" : ""}`}>
                      <td className="py-[3px] font-mono">{short(t.trial ?? i)}</td>
                      <td>
                        <Badge tone={t.feasible === false ? "red" : "green"}>{t.feasible === false ? "discarded" : "feasible"}</Badge>
                      </td>
                      <td className="text-right font-mono">{isNum(t.value) ? fmtSignedPct(t.value, 2) : short(t.value)}</td>
                      <td className="pl-3">
                        <ParamList p={t.params} />
                      </td>
                      <td className="text-[10px] text-rose-300">{viol.join("; ")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {discarded.length > 0 && (
        <Panel title={`Discarded policies (${discarded.length})`}>
          <div className="max-h-60 overflow-auto">
            {discarded.map((x, i) => (
              <div key={i} className="border-t border-ink-800 py-1 text-[11px]">
                <span className="font-mono text-slate-500">#{short(x.trial)} </span>
                <span className="text-rose-300">{short(x.reason)}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {Object.keys(d).some((k) => !known.has(k)) && (
        <details className="text-[11px] text-slate-500">
          <summary className="cursor-pointer">Other progress fields</summary>
          <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap font-mono text-[10px]">
            {JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => !known.has(k))), null, 1)}
          </pre>
        </details>
      )}
    </div>
  );
}

export function LearningView() {
  const config = useApp((s) => s.config);
  const [run, setRun] = useState("lab1");
  const [nTrials, setNTrials] = useState(40);
  const [trainSeeds, setTrainSeeds] = useState(3);
  const [valSeeds, setValSeeds] = useState(3);
  const [maxMin, setMaxMin] = useState(60);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const runs = usePoll(api.learningRuns, 5000, []);
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    if (!sel && runs.data?.length) setSel(String(runs.data[runs.data.length - 1].run));
  }, [runs.data, sel]);

  return (
    <div className="h-full overflow-auto p-4">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-lg font-semibold text-slate-100">Learning Lab</h1>
            <p className="text-xs text-slate-500">
              Numeric optimisation of policy parameters on <b>training</b> seeds, selection on disjoint <b>validation</b> seeds. Test seeds stay untouched for the
              final benchmark. No LLM decides per-vehicle actions.
            </p>
          </div>
        </div>
        <Panel title="System resources (GET /api/system)">
          <SystemStrip />
        </Panel>
        <Panel title="Start training (POST /api/training/start, kind = learning)" right={<span className="font-mono text-[10px] text-slate-500">base = current config “{config?.name}” · {config?.network}</span>}>
          <div className="grid grid-cols-5 gap-3">
            <Field label="Run name">
              <TextInput value={run} onChange={setRun} />
            </Field>
            <Field label="Trials">
              <NumInput value={nTrials} min={1} onChange={(v) => setNTrials(Math.max(1, Math.round(v)))} />
            </Field>
            <Field label="Train seeds">
              <NumInput value={trainSeeds} min={1} onChange={(v) => setTrainSeeds(Math.max(1, Math.round(v)))} />
            </Field>
            <Field label="Validation seeds">
              <NumInput value={valSeeds} min={1} onChange={(v) => setValSeeds(Math.max(1, Math.round(v)))} />
            </Field>
            <Field label="Max minutes">
              <NumInput value={maxMin} min={1} onChange={(v) => setMaxMin(Math.max(1, v))} />
            </Field>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <Button
              variant="primary"
              busy={busy}
              disabledReason={!config ? "options not loaded" : !/^[\w.-]+$/.test(run) ? "run name: letters, digits, _ . - only" : null}
              onClick={async () => {
                setBusy(true);
                setMsg(null);
                try {
                  const j = await api.trainingStart({ kind: "learning", run, base: config!, n_trials: nTrials, train_seeds: trainSeeds, val_seeds: valSeeds, max_minutes: maxMin });
                  setMsg({ ok: true, text: `Submitted ${j.id} (${j.state})` });
                  setSel(run);
                } catch (e) {
                  setMsg({ ok: false, text: errMsg(e) });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Start Training
            </Button>
            {msg && <span className={`text-[11px] ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</span>}
          </div>
        </Panel>
        <Panel title="Training jobs (Stop Training = POST /api/jobs/{id}/stop, checkpoints kept)">
          <JobsTable filter={(j) => j.kind === "learning" || j.kind === "ppo"} />
        </Panel>
        <Panel title="Runs (GET /api/learning)">
          {runs.error && <ErrorBox>{runs.error}</ErrorBox>}
          {runs.data && runs.data.length === 0 && <Empty title="No Learning Lab runs yet">Start a training run above. Progress is read from its checkpoint progress file.</Empty>}
          <div className="flex flex-wrap gap-1.5">
            {(runs.data ?? []).map((r) => (
              <button
                key={String(r.run)}
                type="button"
                onClick={() => setSel(String(r.run))}
                className={`rounded border px-2 py-1 text-left text-[11px] ${sel === r.run ? "border-accent bg-accent/10 text-accent" : "border-ink-600 text-slate-300"}`}
              >
                <div className="font-mono">{String(r.run)}</div>
                <div className="text-[10px] text-slate-500">
                  {short(r.state)} · {short(r.trials_done)} trials · best {short(r.best_value)}
                </div>
              </button>
            ))}
          </div>
        </Panel>
        {sel && <RunProgress run={sel} />}
      </div>
    </div>
  );
}
