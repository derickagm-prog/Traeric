// 2. Research Lab — experiment configuration, saved experiments, benchmark launcher, jobs and
// results browser (paired-seed comparisons with 95% CIs, equity, SENTINEL).
import { Fragment, useEffect, useMemo, useState } from "react";
import { api, errMsg } from "../api";
import type { BenchmarkBody, Comparison, Job, Report } from "../api";
import { ConfigForm } from "../components/ConfigForm";
import { EffectChart, POLICY_COLORS } from "../components/charts";
import { Badge, Button, Empty, ErrorBox, Field, NumInput, Panel, Provenance, Select, TextInput } from "../components/ui";
import { usePoll } from "../lib/usePoll";
import { downloadText, fmt, fmtDate, fmtPct, fmtSignedPct, isNum } from "../lib/format";
import { useApp } from "../store";

type Tab = "experiments" | "benchmark" | "jobs" | "results";

export function JobsTable({ filter, compact }: { filter?: (j: Job) => boolean; compact?: boolean }) {
  const jobs = usePoll(api.jobs, 3000, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const list = (jobs.data ?? []).filter(filter ?? (() => true));
  return (
    <div>
      {jobs.error && <ErrorBox>/api/jobs: {jobs.error}</ErrorBox>}
      {err && <ErrorBox>{err}</ErrorBox>}
      {!jobs.error && list.length === 0 && <Empty title="No jobs">Jobs appear here when a benchmark or training run is submitted.</Empty>}
      {list.length > 0 && (
        <table className="w-full text-[11px]">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-1 text-left font-medium">id</th>
              <th className="text-left font-medium">kind</th>
              <th className="text-left font-medium">state</th>
              <th className="text-left font-medium">progress</th>
              {!compact && <th className="text-left font-medium">updated</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((j) => {
              const frac = isNum(j.progress) ? j.progress : isNum(j.done) && isNum(j.total) && j.total > 0 ? j.done / j.total : null;
              const active = j.state === "queued" || j.state === "running";
              return (
                <Fragment key={j.id}>
                  <tr className="border-t border-ink-800 align-top">
                    <td className="py-1 font-mono text-slate-300">{j.id}</td>
                    <td>{j.kind}</td>
                    <td>
                      <Badge tone={j.state === "running" ? "cyan" : j.state === "finished" ? "green" : j.state === "failed" ? "red" : "slate"}>{j.state}</Badge>
                    </td>
                    <td className="w-40">
                      {frac !== null ? (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded bg-ink-700">
                            <div className="h-1.5 rounded bg-accent" style={{ width: `${Math.min(1, frac) * 100}%` }} />
                          </div>
                          <span className="font-mono text-[10px] text-slate-400">
                            {isNum(j.done) && isNum(j.total) ? `${j.done}/${j.total}` : fmtPct(frac, 0)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    {!compact && <td className="font-mono text-[10px] text-slate-500">{fmtDate(j.updated ?? j.created)}</td>}
                    <td className="text-right">
                      <Button
                        small
                        variant="danger"
                        busy={busy === j.id}
                        disabledReason={!active ? `job is ${j.state}` : null}
                        onClick={async () => {
                          setBusy(j.id);
                          setErr(null);
                          try {
                            await api.stopJob(j.id);
                            jobs.refresh();
                          } catch (e) {
                            setErr(errMsg(e));
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        Stop
                      </Button>
                    </td>
                  </tr>
                  {(j.error || (j.state === "failed" && j.log_tail)) && (
                    <tr>
                      <td colSpan={6} className="pb-2">
                        <ErrorBox>{(j.error ?? "") + (j.log_tail ? "\n" + j.log_tail.slice(-600) : "")}</ErrorBox>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function SavedExperiments() {
  const list = usePoll(api.experiments, 0, []);
  const { dual, playback, setRoute, setConfig } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Panel title="Saved experiments" right={<Button small onClick={list.refresh}>Refresh</Button>}>
      {list.error && <ErrorBox>{list.error}</ErrorBox>}
      {err && <ErrorBox>{err}</ErrorBox>}
      {list.data && list.data.length === 0 && <Empty title="No saved experiments">Use “Save Experiment” in the Live view or below.</Empty>}
      {list.data && list.data.length > 0 && (
        <table className="w-full text-[11px]">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-1 text-left font-medium">name</th>
              <th className="text-left font-medium">saved</th>
              <th className="text-left font-medium">config hash</th>
              <th className="text-left font-medium">demand hash</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.data.map((e) => (
              <tr key={e.name} className="border-t border-ink-800">
                <td className="py-1 text-slate-200">{e.name}</td>
                <td className="font-mono text-[10px] text-slate-500">{fmtDate(e.saved_utc)}</td>
                <td className="font-mono text-[10px]">{e.config_hash ?? "—"}</td>
                <td className="font-mono text-[10px]">{e.demand_hash ?? "—"}</td>
                <td className="space-x-1 text-right">
                  <Button
                    small
                    busy={busy === "load" + e.name}
                    onClick={async () => {
                      setBusy("load" + e.name);
                      setErr(null);
                      try {
                        const d = await api.experiment(e.name);
                        setConfig(d.config);
                      } catch (x) {
                        setErr(errMsg(x));
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    Load
                  </Button>
                  <Button
                    small
                    variant="primary"
                    busy={busy === "replay" + e.name}
                    title={`Deterministic replay in the live view (dual=${dual})`}
                    onClick={async () => {
                      setBusy("replay" + e.name);
                      setErr(null);
                      try {
                        await api.replay(e.name, dual, playback);
                        setRoute("live");
                      } catch (x) {
                        setErr(errMsg(x));
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    Replay
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function MultiChips<T extends string | number>({ all, value, onChange, fmtL }: { all: T[]; value: T[]; onChange: (v: T[]) => void; fmtL?: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-1">
      {all.map((v) => {
        const on = value.includes(v);
        return (
          <button
            key={String(v)}
            type="button"
            onClick={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])}
            className={`rounded border px-2 py-0.5 font-mono text-[10px] ${on ? "border-accent bg-accent/10 text-accent" : "border-ink-600 text-slate-400 hover:text-slate-200"}`}
          >
            {fmtL ? fmtL(v) : String(v)}
          </button>
        );
      })}
    </div>
  );
}

function BenchmarkLauncher({ onSubmitted }: { onSubmitted: () => void }) {
  const { options, config, benchPrefill, setBenchPrefill } = useApp();
  const [group, setGroup] = useState("");
  const [policies, setPolicies] = useState<string[]>(["P1", "P4"]);
  const [adoptions, setAdoptions] = useState<number[]>([0.1, 0.25, 0.5]);
  const [acceptances, setAcceptances] = useState("1.0");
  const [split, setSplit] = useState<BenchmarkBody["split"]>("validation");
  const [nSeeds, setNSeeds] = useState(5);
  const [workers, setWorkers] = useState(3);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (benchPrefill && config) {
      setPolicies(config.policy !== "P0" ? [config.policy] : ["P1"]);
      if (config.adoption > 0) setAdoptions([config.adoption]);
      setAcceptances(String(config.acceptance));
      setBenchPrefill(false);
    }
  }, [benchPrefill, config, setBenchPrefill]);
  if (!options || !config) return null;
  const accs = acceptances.split(",").map((s) => parseFloat(s.trim())).filter((v) => Number.isFinite(v) && v >= 0 && v <= 1);
  const nRuns = nSeeds * (1 + policies.length * adoptions.length * Math.max(1, accs.length));
  const reason = !policies.length ? "select at least one policy" : !adoptions.length ? "select at least one adoption level" : !accs.length ? "acceptances must be numbers in [0,1]" : null;
  return (
    <Panel title="Benchmark launcher" right={<span className="font-mono text-[10px] text-slate-500">base = current config “{config.name}” on {config.network}</span>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Policies (P0 baseline is always run)">
          <MultiChips all={Object.keys(options.policies).filter((p) => p !== "P0")} value={policies} onChange={setPolicies} />
        </Field>
        <Field label="Adoption levels">
          <MultiChips all={options.adoption_levels.filter((a) => a > 0)} value={adoptions} onChange={setAdoptions} fmtL={(a) => `${(a * 100).toFixed(0)}%`} />
        </Field>
        <Field label="Acceptances (comma-separated)">
          <TextInput value={acceptances} onChange={setAcceptances} />
        </Field>
        <Field label="Seed split">
          <Select<BenchmarkBody["split"]>
            value={split}
            onChange={setSplit}
            options={[
              { value: "validation", label: "validation" },
              { value: "test", label: "test (held out)" },
              { value: "train", label: "train" },
            ]}
          />
        </Field>
        <Field label="Seeds per arm">
          <NumInput value={nSeeds} step={1} min={1} onChange={(v) => setNSeeds(Math.max(1, Math.round(v)))} />
        </Field>
        <Field label="Parallel workers">
          <NumInput value={workers} step={1} min={1} onChange={(v) => setWorkers(Math.max(1, Math.round(v)))} />
        </Field>
        <Field label="Group name (optional)">
          <TextInput value={group} onChange={setGroup} placeholder="auto: bench_YYYYmmdd_HHMMSS" />
        </Field>
        <div className="flex items-end justify-between gap-2">
          <span className="text-[10px] text-slate-500">≈ {nRuns} SUMO runs (incl. P0 per seed, if the backend pairs that way)</span>
          <Button
            variant="primary"
            busy={busy}
            disabledReason={reason}
            onClick={async () => {
              setBusy(true);
              setRes(null);
              try {
                const body: BenchmarkBody = { base: config, policies, adoptions, acceptances: accs, split, n_seeds: nSeeds, workers };
                if (group.trim()) body.group = group.trim();
                const j = await api.benchmark(body);
                setRes({ ok: true, text: `Submitted job ${j.id} (${j.state})` });
                onSubmitted();
              } catch (e) {
                setRes({ ok: false, text: errMsg(e) });
              } finally {
                setBusy(false);
              }
            }}
          >
            Launch benchmark
          </Button>
        </div>
      </div>
      {res && <div className={`mt-2 text-[11px] ${res.ok ? "text-emerald-300" : "text-red-300"}`}>{res.text}</div>}
    </Panel>
  );
}

// ------------------------------------------------------------------ results
function effectTone(e: { direction: string; ci_excludes_zero: boolean }) {
  if (!e.ci_excludes_zero) return "text-slate-300";
  return e.direction === "improved" ? "text-emerald-400" : "text-rose-400";
}

function ComparisonBlock({ c }: { c: Comparison }) {
  const [open, setOpen] = useState(false);
  const s = c.sentinel ?? {};
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-950/40">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-700 px-3 py-2">
        <span className="font-mono text-sm font-semibold" style={{ color: POLICY_COLORS[c.policy] ?? "#e2e8f0" }}>
          {c.policy}
        </span>
        <span className="font-mono text-xs text-slate-300">@ {fmtPct(c.adoption, 0)} adoption · {fmtPct(c.acceptance, 0)} acceptance</span>
        <span className="text-[11px] text-slate-500">n = {c.n_seeds} paired seeds {c.seeds ? `(${c.seeds.join(", ")})` : ""}</span>
        {c.basis && <span className="text-[11px] text-slate-500">· effects {c.basis}</span>}
        {/placebo/i.test(c.policy) && <Badge tone="slate">placebo · noise floor, not a strategy</Badge>}
        <span className="ml-auto flex items-center gap-1">
          <span className="text-[10px] uppercase tracking-wider text-slate-500">SENTINEL</span>
          <Badge tone={(s.rejected ?? 0) > 0 ? "red" : "green"}>{(s.rejected ?? 0) > 0 ? `${s.rejected} rejected` : "no audit rejections"}</Badge>
        </span>
      </div>
      <table className="w-full text-[11px]">
        <thead className="text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-3 py-1 text-left font-medium">metric</th>
            <th className="text-right font-medium">{c.effects_naive ? "A (mean P0, placebo)" : "A (P0)"}</th>
            <th className="text-right font-medium">B</th>
            <th className="text-right font-medium">mean rel. change</th>
            <th className="text-right font-medium">95% CI</th>
            <th className="px-3 text-right font-medium">Wilcoxon p</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(c.effects).map(([k, e]) => (
            <tr key={k} className="border-t border-ink-800">
              <td className="px-3 py-[3px] text-slate-300">{e.label}</td>
              <td className="text-right font-mono tabular-nums text-slate-400">{fmt(e.mean_a, 2)}</td>
              <td className="text-right font-mono tabular-nums text-slate-200">{fmt(e.mean_b, 2)}</td>
              <td className={`text-right font-mono tabular-nums ${effectTone(e)}`}>
                {fmtSignedPct(e.mean_rel_change)}
                {e.ci_excludes_zero ? " ✱" : ""}
              </td>
              <td className="text-right font-mono tabular-nums text-slate-400">
                [{fmtSignedPct(e.ci95_rel?.[0])}, {fmtSignedPct(e.ci95_rel?.[1])}]
              </td>
              <td className="px-3 text-right font-mono tabular-nums text-slate-500">{fmt(e.wilcoxon_p, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-ink-700 px-3 py-2">
        <button type="button" className="text-[11px] text-accent hover:underline" onClick={() => setOpen(!open)}>
          {open ? "Hide" : "Show"} equity &amp; safety-filter detail
        </button>
        {open && (
          <div className="mt-2 grid grid-cols-1 gap-3 lg:grid-cols-3">
            {(["by_profile", "by_direction"] as const).map((k) => (
              <div key={k}>
                <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500">Equity {k.replace("_", " ")} (Δ system time, identical trips)</div>
                <table className="w-full text-[11px]">
                  <tbody>
                    {(c.equity?.[k] ?? []).map((r, i) => {
                      const name = String(r.profile ?? r.direction ?? Object.values(r)[0]);
                      return (
                        <tr key={i} className="border-t border-ink-800">
                          <td className="py-[2px] text-slate-300">{name}</td>
                          <td className={`text-right font-mono ${r.delta_s > 0 ? "text-rose-400" : "text-emerald-400"}`}>{fmt(r.delta_s, 1)} s</td>
                          <td className="text-right font-mono text-slate-500">{fmtPct(r.share_worse_60s, 1)} worse &gt;60 s</td>
                          <td className="text-right font-mono text-slate-600">n={fmt(r.n)}</td>
                        </tr>
                      );
                    })}
                    {!(c.equity?.[k] ?? []).length && (
                      <tr>
                        <td className="text-slate-500">—</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ))}
            <div>
              <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500">Worst OD group (n ≥ 20)</div>
              {(c.equity?.worst_od_group ?? []).map((r, i) => (
                <div key={i} className="font-mono text-[11px] text-slate-300">
                  {String(r.od)} · Δ {fmt(r.delta_s, 1)} s · n={fmt(r.n)}
                </div>
              ))}
              {!(c.equity?.worst_od_group ?? []).length && <div className="text-[11px] text-slate-500">—</div>}
              <div className="mb-1 mt-3 text-[10px] uppercase tracking-wider text-slate-500">Safety filter</div>
              <div className="text-[11px] text-slate-300">
                issued {fmt(s.recs_issued)} · accepted {fmt(s.recs_accepted)}
              </div>
              {Object.entries(s.filter_rejections ?? {}).map(([k, v]) => (
                <div key={k} className="flex justify-between text-[11px]">
                  <span className="text-slate-400">{k.replace(/_/g, " ")}</span>
                  <span className="font-mono">{fmt(v)}</span>
                </div>
              ))}
              {s.statuses && <div className="mt-1 text-[10px] text-slate-500">audit per seed: {s.statuses.join(", ")}</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function CompareStrategies({ report }: { report: Report }) {
  const metrics = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of report.comparisons) for (const [k, e] of Object.entries(c.effects)) m.set(k, e.label);
    return Array.from(m.entries());
  }, [report]);
  const accs = useMemo(() => Array.from(new Set(report.comparisons.map((c) => c.acceptance))).sort(), [report]);
  const [metric, setMetric] = useState(metrics[0]?.[0] ?? "");
  const [acc, setAcc] = useState(accs[accs.length - 1] ?? 1);
  useEffect(() => {
    if (!metrics.find((m) => m[0] === metric)) setMetric(metrics[0]?.[0] ?? "");
  }, [metrics, metric]);
  const policies = Array.from(new Set(report.comparisons.map((c) => c.policy))).sort();
  const groups = policies.map((p) => ({
    name: p,
    color: POLICY_COLORS[p] ?? "#e2e8f0",
    points: report.comparisons
      .filter((c) => c.policy === p && c.acceptance === acc && c.effects[metric])
      .map((c) => {
        const e = c.effects[metric];
        return { x: c.adoption, y: e.mean_rel_change, lo: e.ci95_rel[0], hi: e.ci95_rel[1], sig: e.ci_excludes_zero };
      }),
  }));
  return (
    <Panel
      title="Compare strategies — effect vs adoption"
      right={
        <div className="flex items-center gap-2">
          <select className="rounded border border-ink-600 bg-ink-950 px-1 py-0.5 text-[11px]" value={metric} onChange={(e) => setMetric(e.target.value)}>
            {metrics.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {accs.length > 1 && (
            <select className="rounded border border-ink-600 bg-ink-950 px-1 py-0.5 text-[11px]" value={acc} onChange={(e) => setAcc(+e.target.value)}>
              {accs.map((a) => (
                <option key={a} value={a}>
                  acceptance {(a * 100).toFixed(0)}%
                </option>
              ))}
            </select>
          )}
        </div>
      }
    >
      <EffectChart groups={groups} />
      <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
        {groups.map((g) => (
          <span key={g.name} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: g.color }} /> {g.name}
          </span>
        ))}
        <span>· whiskers = bootstrap 95% CI of (B−A)/A over paired seeds · filled dot = CI excludes zero (✱)</span>
      </div>
    </Panel>
  );
}

export function ResultsBrowser() {
  const groups = usePoll(api.results, 0, []);
  const [group, setGroup] = useState<string | null>(null);
  const report = usePoll(() => api.report(group!), 0, [group], !!group);
  const [dlErr, setDlErr] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <Panel title="Result groups" right={<Button small onClick={groups.refresh}>Refresh</Button>}>
        {groups.error && <ErrorBox>{groups.error}</ErrorBox>}
        {groups.data && groups.data.length === 0 && <Empty title="No validated results yet">Run a benchmark; stored runs and reports appear here.</Empty>}
        <div className="flex flex-wrap gap-1.5">
          {(groups.data ?? []).map((g) => (
            <button
              key={g.group}
              type="button"
              onClick={() => setGroup(g.group)}
              className={`rounded border px-2 py-1 text-left text-[11px] ${group === g.group ? "border-accent bg-accent/10 text-accent" : "border-ink-600 text-slate-300 hover:border-slate-400"}`}
            >
              <div className="font-mono">{g.group}</div>
              <div className="text-[10px] text-slate-500">
                {g.runs} runs · {g.report ? "report built" : "no report yet (built on open)"}
              </div>
            </button>
          ))}
        </div>
      </Panel>
      {group && (
        <>
          {report.loading && !report.data && <div className="text-xs text-slate-500">Loading report for {group}…</div>}
          {report.error && <ErrorBox>/api/reports/{group}: {report.error}</ErrorBox>}
          {report.data && report.data.group === group && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-400">
                  {report.data.n_runs ?? "?"} stored runs · baseline seeds {report.data.baseline_seeds?.join(", ") || "—"} · generated {report.data.generated_utc ?? "—"}
                </span>
                <span className="ml-auto" />
                <Button
                  onClick={async () => {
                    setDlErr(null);
                    try {
                      downloadText(`${group}.md`, await api.reportMarkdown(group));
                    } catch (e) {
                      setDlErr(errMsg(e));
                    }
                  }}
                >
                  ⇩ Export Report (.md)
                </Button>
              </div>
              {dlErr && <ErrorBox>{dlErr}</ErrorBox>}
              <div className="text-[10px] text-amber-300/80">{report.data.provenance}</div>
              {report.data.comparisons.length === 0 ? (
                <Empty title="No comparisons">The group has no policy arm paired with a P0 baseline seed.</Empty>
              ) : (
                <>
                  <CompareStrategies report={report.data} />
                  {report.data.comparisons.map((c, i) => (
                    <ComparisonBlock key={i} c={c} />
                  ))}
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export function LabView() {
  const benchPrefill = useApp((s) => s.benchPrefill);
  const config = useApp((s) => s.config);
  const { dual, playback, setRoute } = useApp();
  const [tab, setTab] = useState<Tab>(benchPrefill ? "benchmark" : "experiments");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (benchPrefill) setTab("benchmark");
  }, [benchPrefill]);
  const nameErr = !config?.name.trim() ? "enter an experiment name" : !/^[\w.-]+$/.test(config.name) ? "name: letters, digits, _ . - only" : null;

  return (
    <div className="grid h-full grid-cols-[360px_1fr]">
      <aside className="flex h-full flex-col overflow-hidden border-r border-ink-700 bg-ink-900">
        <div className="border-b border-ink-700 px-3 py-2">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">ExperimentConfig</div>
          <div className="text-[10px] text-slate-500">Shared with the Live view. Every field maps 1:1 to the backend contract.</div>
        </div>
        <div className="flex-1 overflow-auto">
          <ConfigForm />
        </div>
        <div className="space-y-1.5 border-t border-ink-700 p-3">
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              busy={busy === "save"}
              disabledReason={nameErr}
              onClick={async () => {
                setBusy("save");
                try {
                  const r = await api.saveExperiment(config!);
                  setMsg({ ok: true, text: `Saved ${r.saved} · ${r.config_hash}` });
                } catch (e) {
                  setMsg({ ok: false, text: errMsg(e) });
                } finally {
                  setBusy(null);
                }
              }}
            >
              Save Experiment
            </Button>
            <Button
              variant="primary"
              busy={busy === "live"}
              disabledReason={!config ? "options not loaded" : null}
              onClick={async () => {
                setBusy("live");
                try {
                  await api.liveStart(config!, dual, playback);
                  setRoute("live");
                } catch (e) {
                  setMsg({ ok: false, text: errMsg(e) });
                } finally {
                  setBusy(null);
                }
              }}
            >
              Run live →
            </Button>
          </div>
          {msg && <div className={`text-[11px] ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</div>}
        </div>
      </aside>
      <div className="flex h-full min-w-0 flex-col">
        <div className="flex items-center gap-1 border-b border-ink-700 bg-ink-900 px-4 py-2">
          <h1 className="mr-4 text-sm font-semibold text-slate-100">Experiment Laboratory</h1>
          {(
            [
              ["experiments", "Saved experiments"],
              ["benchmark", "Benchmark"],
              ["jobs", "Jobs"],
              ["results", "Results"],
            ] as [Tab, string][]
          ).map(([t, l]) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`rounded px-2.5 py-1 text-[11px] font-medium ${tab === t ? "bg-ink-700 text-accent" : "text-slate-400 hover:text-slate-200"}`}>
              {l}
            </button>
          ))}
          <div className="ml-auto">
            <Provenance compact />
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4">
          {tab === "experiments" && <SavedExperiments />}
          {tab === "benchmark" && (
            <>
              <BenchmarkLauncher onSubmitted={() => setTab("jobs")} />
              <Panel title="Recent jobs">
                <JobsTable compact />
              </Panel>
            </>
          )}
          {tab === "jobs" && (
            <Panel title="Jobs (GET /api/jobs, polled every 3 s)">
              <JobsTable />
            </Panel>
          )}
          {tab === "results" && <ResultsBrowser />}
        </div>
      </div>
    </div>
  );
}
