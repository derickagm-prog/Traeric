// ExperimentConfig editor (contract §ExperimentConfig). `compact` = Live control panel subset.
import { useEffect, useState } from "react";
import { api } from "../api";
import type { Dir, ExperimentConfig, Incident, Interfaces, Options } from "../api";
import { usePoll } from "../lib/usePoll";
import { decodeEntities } from "../lib/format";
import { useApp } from "../store";
import { Button, Collapsible, Field, NumInput, Select, Slider, TextInput, Toggle, inputClass } from "./ui";

type Patch = (fn: (c: ExperimentConfig) => ExperimentConfig) => void;

export function AdoptionField({ cfg, patch, options }: { cfg: ExperimentConfig; patch: Patch; options: Options }) {
  return (
    <Field label="Adoption (share of connected drivers)" hint={`${(cfg.adoption * 100).toFixed(0)} %`}>
      <Slider value={cfg.adoption} min={0} max={1} step={0.01} onChange={(v) => patch((c) => ({ ...c, adoption: v }))} />
      <div className="mt-1 flex flex-wrap gap-1">
        {options.adoption_levels.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => patch((c) => ({ ...c, adoption: a }))}
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
              Math.abs(cfg.adoption - a) < 1e-9 ? "border-accent bg-accent/10 text-accent" : "border-ink-600 text-slate-400 hover:text-slate-200"
            }`}
          >
            {(a * 100).toFixed(0)}%
          </button>
        ))}
      </div>
    </Field>
  );
}

function IncidentsEditor({ cfg, patch }: { cfg: ExperimentConfig; patch: Patch }) {
  const set = (i: number, p: Partial<Incident>) =>
    patch((c) => ({ ...c, incidents: c.incidents.map((x, j) => (j === i ? { ...x, ...p } : x)) }));
  return (
    <div className="space-y-2">
      {cfg.incidents.length === 0 && <div className="text-[11px] text-slate-500">No incidents configured.</div>}
      {cfg.incidents.map((inc, i) => (
        <div key={i} className="rounded border border-ink-700 bg-ink-950/50 p-2">
          <div className="grid grid-cols-3 gap-1.5">
            <Field label="km">
              <NumInput value={inc.km} step={0.1} min={0} onChange={(v) => set(i, { km: v })} />
            </Field>
            <Field label="dir">
              <Select<Dir> value={(inc.direction ?? "NB") as Dir} onChange={(v) => set(i, { direction: v })} options={[{ value: "NB", label: "NB" }, { value: "SB", label: "SB" }]} />
            </Field>
            <Field label="lanes closed">
              <NumInput value={inc.lanes_closed} step={1} min={1} onChange={(v) => set(i, { lanes_closed: Math.max(1, Math.round(v)) })} />
            </Field>
            <Field label="start s">
              <NumInput value={inc.start_s} step={60} min={0} onChange={(v) => set(i, { start_s: v })} />
            </Field>
            <Field label="end s">
              <NumInput value={inc.end_s} step={60} min={0} onChange={(v) => set(i, { end_s: v })} />
            </Field>
            <Field label="kind">
              <Select<Incident["kind"]>
                value={inc.kind}
                onChange={(v) => set(i, { kind: v })}
                options={[{ value: "lane_closure", label: "lane closure" }, { value: "incident", label: "incident" }]}
              />
            </Field>
          </div>
          <div className="mt-1.5 text-right">
            <Button small variant="danger" onClick={() => patch((c) => ({ ...c, incidents: c.incidents.filter((_, j) => j !== i) }))}>
              Remove
            </Button>
          </div>
        </div>
      ))}
      <Button
        small
        onClick={() =>
          patch((c) => ({
            ...c,
            incidents: [...c.incidents, { km: 8, direction: "NB", lanes_closed: 1, start_s: 600, end_s: 1500, kind: "lane_closure" }],
          }))
        }
      >
        + Add incident
      </Button>
    </div>
  );
}

function MixEditor({
  title,
  keys,
  value,
  defaults,
  onChange,
}: {
  title: string;
  keys: string[];
  value: Record<string, number> | null;
  defaults: Record<string, number>;
  onChange: (v: Record<string, number> | null) => void;
}) {
  const cur = value ?? defaults;
  const total = keys.reduce((s, k) => s + (cur[k] ?? 0), 0);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] text-slate-400">{title}</span>
        <Toggle checked={value === null} onChange={(v) => onChange(v ? null : { ...defaults })} label={<span className="text-[10px]">use backend default</span>} />
      </div>
      <div className={`space-y-1 ${value === null ? "opacity-50" : ""}`}>
        {keys.map((k) => (
          <div key={k} className="grid grid-cols-[84px_1fr_44px] items-center gap-2">
            <span className="truncate text-[11px] text-slate-300">{k}</span>
            <Slider value={cur[k] ?? 0} min={0} max={1} step={0.01} onChange={(v) => onChange({ ...cur, [k]: v })} />
            <span className="text-right font-mono text-[10px] text-slate-400">{total > 0 ? (((cur[k] ?? 0) / total) * 100).toFixed(0) : 0}%</span>
          </div>
        ))}
      </div>
      <div className="mt-1 text-[10px] text-slate-500">Shares shown normalised (raw weights sent as entered; sum = {total.toFixed(2)}).</div>
    </div>
  );
}

function ProfileEditor({ cfg, patch, options }: { cfg: ExperimentConfig; patch: Patch; options: Options }) {
  const custom = cfg.demand.custom_profile;
  const base = options.time_profiles[cfg.demand.time_profile] ?? options.time_profiles.flat ?? Array(24).fill(1);
  const prof = custom ?? base;
  const max = Math.max(2, ...prof);
  const setH = (h: number, v: number) => {
    const p = [...prof];
    p[h] = Math.max(0, +v.toFixed(2));
    patch((c) => ({ ...c, demand: { ...c.demand, custom_profile: p } }));
  };
  const onBar = (h: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (!custom) return;
    const r = e.currentTarget.getBoundingClientRect();
    setH(h, ((r.bottom - e.clientY) / r.height) * max);
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] text-slate-400">24-hour demand multipliers (synthetic)</span>
        <Toggle
          checked={custom !== null}
          onChange={(v) => patch((c) => ({ ...c, demand: { ...c.demand, custom_profile: v ? [...base] : null } }))}
          label={<span className="text-[10px]">custom profile</span>}
        />
      </div>
      <div className="flex h-24 items-end gap-[2px] rounded border border-ink-700 bg-ink-950 p-1">
        {prof.map((v, h) => (
          <div
            key={h}
            className={`relative flex h-full flex-1 items-end ${custom ? "cursor-ns-resize" : ""}`}
            onMouseDown={(e) => onBar(h, e)}
            onMouseMove={(e) => e.buttons === 1 && onBar(h, e)}
            title={`${String(h).padStart(2, "0")}:00 × ${v.toFixed(2)}`}
          >
            <div
              className={`w-full rounded-t-sm ${Math.floor(cfg.demand.start_hour) === h ? "bg-accent" : custom ? "bg-teal-500/70" : "bg-slate-500/60"}`}
              style={{ height: `${(v / max) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-0.5 flex justify-between font-mono text-[9px] text-slate-600">
        <span>00h</span>
        <span>06h</span>
        <span>12h</span>
        <span>18h</span>
        <span>23h</span>
      </div>
      {custom && (
        <div className="mt-1 text-[10px] text-slate-500">Drag on the bars to edit. Highlighted bar = start hour. Overrides the named time profile.</div>
      )}
    </div>
  );
}

function WeightsEditor({ title, items, value, onChange }: { title: string; items: Interfaces["entries"]; value: Record<string, number>; onChange: (v: Record<string, number>) => void }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] text-slate-400">{title}</span>
        <span className="text-[10px] text-slate-500">{Object.keys(value).length} overrides</span>
      </div>
      <div className="max-h-48 space-y-0.5 overflow-auto rounded border border-ink-700 bg-ink-950/60 p-1.5">
        {items.map((it) => (
          <div key={it.id} className="grid grid-cols-[1fr_64px_20px] items-center gap-1.5">
            <span className="truncate text-[11px] text-slate-300" title={`${it.id} · ${it.kind} · ${it.connection}`}>
              <span className="font-mono text-[10px] text-slate-500">{it.dir} {it.km.toFixed(1)}</span> {decodeEntities(it.name)}
            </span>
            <input
              type="number"
              step={0.1}
              min={0}
              placeholder="default"
              className={inputClass + " !py-0.5"}
              value={value[it.id] ?? ""}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                const next = { ...value };
                if (Number.isFinite(v)) next[it.id] = v;
                else delete next[it.id];
                onChange(next);
              }}
            />
            {value[it.id] !== undefined ? (
              <button
                type="button"
                className="text-[11px] text-slate-500 hover:text-red-300"
                onClick={() => {
                  const next = { ...value };
                  delete next[it.id];
                  onChange(next);
                }}
              >
                ×
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function PolicyParams({ cfg, patch }: { cfg: ExperimentConfig; patch: Patch }) {
  const [text, setText] = useState(JSON.stringify(cfg.policy_params ?? {}, null, 1));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setText(JSON.stringify(cfg.policy_params ?? {}, null, 1)), [cfg.policy_params]);
  return (
    <Field label="policy_params (JSON)" hint={err ?? "applied on blur"}>
      <textarea
        className={inputClass + " h-20 resize-y"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          try {
            const v = JSON.parse(text || "{}");
            if (typeof v !== "object" || Array.isArray(v) || v === null) throw new Error("must be an object");
            setErr(null);
            patch((c) => ({ ...c, policy_params: v }));
          } catch (e) {
            setErr("invalid JSON");
          }
        }}
      />
    </Field>
  );
}

export function ConfigForm({ compact }: { compact?: boolean }) {
  const options = useApp((s) => s.options);
  const cfg = useApp((s) => s.config);
  const patch = useApp((s) => s.patchConfig);
  const ifaces = usePoll(() => api.interfaces(cfg!.network), 0, [cfg?.network], !compact && !!cfg);
  if (!options || !cfg) return <div className="p-3 text-xs text-slate-500">Loading options from /api/options…</div>;
  const d = cfg.demand;
  const setD = (p: Partial<ExperimentConfig["demand"]>) => patch((c) => ({ ...c, demand: { ...c.demand, ...p } }));
  const policyOpts = Object.entries(options.policies).map(([k, v]) => ({ value: k, label: `${k} — ${v}` }));

  return (
    <div>
      <Collapsible title="Scenario">
        {!compact && (
          <Field label="Experiment name">
            <TextInput value={cfg.name} onChange={(v) => patch((c) => ({ ...c, name: v }))} />
          </Field>
        )}
        <Field label="Network (real OSM geometry)">
          <Select value={cfg.network} onChange={(v) => patch((c) => ({ ...c, network: v }))} options={options.networks.map((n) => ({ value: n, label: n }))} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Duration" hint="s">
            <NumInput value={cfg.duration_s} step={60} min={60} onChange={(v) => patch((c) => ({ ...c, duration_s: v }))} />
          </Field>
          <Field label="Cooldown" hint="s">
            <NumInput value={cfg.cooldown_s} step={60} min={0} onChange={(v) => patch((c) => ({ ...c, cooldown_s: v }))} />
          </Field>
          <Field label="Seed">
            <NumInput value={cfg.seed} step={1} min={0} onChange={(v) => patch((c) => ({ ...c, seed: Math.round(v) }))} />
          </Field>
          {!compact ? (
            <Field label="Step length" hint="s">
              <NumInput value={cfg.step_length} step={0.1} min={0.1} onChange={(v) => patch((c) => ({ ...c, step_length: v }))} />
            </Field>
          ) : (
            <Field label="Start hour">
              <NumInput value={d.start_hour} step={0.5} min={0} max={23.5} onChange={(v) => setD({ start_hour: v })} />
            </Field>
          )}
        </div>
      </Collapsible>

      <Collapsible title="Demand (synthetic)">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Rate" hint="veh/s">
            <NumInput value={d.rate_veh_s} step={0.1} min={0} max={20} onChange={(v) => setD({ rate_veh_s: v })} />
          </Field>
          <Field label="Time profile">
            <Select value={d.time_profile} onChange={(v) => setD({ time_profile: v })} options={Object.keys(options.time_profiles).map((k) => ({ value: k, label: k }))} />
          </Field>
          {!compact && (
            <>
              <Field label="Start hour">
                <NumInput value={d.start_hour} step={0.5} min={0} max={23.5} onChange={(v) => setD({ start_hour: v })} />
              </Field>
              <Field label="Arrival process">
                <Select<"poisson" | "constant"> value={d.arrival} onChange={(v) => setD({ arrival: v })} options={[{ value: "poisson", label: "poisson" }, { value: "constant", label: "constant" }]} />
              </Field>
              <Field label="Boundary weight">
                <NumInput value={d.boundary_weight} step={0.5} min={0} onChange={(v) => setD({ boundary_weight: v })} />
              </Field>
              <Field label="Distance decay" hint="km">
                <NumInput value={d.distance_decay_km} step={1} min={0.1} onChange={(v) => setD({ distance_decay_km: v })} />
              </Field>
              <Field label="Min trip" hint="km">
                <NumInput value={d.min_trip_km} step={0.5} min={0} onChange={(v) => setD({ min_trip_km: v })} />
              </Field>
              <Field label="NB / SB multipliers">
                <div className="grid grid-cols-2 gap-1">
                  {(["NB", "SB"] as const).map((k) => (
                    <NumInput
                      key={k}
                      value={d.direction_multipliers[k] ?? 1}
                      step={0.1}
                      min={0}
                      onChange={(v) => setD({ direction_multipliers: { ...d.direction_multipliers, [k]: v } })}
                    />
                  ))}
                </div>
              </Field>
            </>
          )}
        </div>
        {!compact && <ProfileEditor cfg={cfg} patch={patch} options={options} />}
        {compact && d.custom_profile && <div className="text-[10px] text-amber-300">Custom 24-h profile active (edit in Research Lab).</div>}
      </Collapsible>

      <Collapsible title="Strategy">
        <Field label="Policy (Reality B)">
          <Select value={cfg.policy} onChange={(v) => patch((c) => ({ ...c, policy: v }))} options={policyOpts} />
        </Field>
        <AdoptionField cfg={cfg} patch={patch} options={options} />
        <Field label="Acceptance multiplier" hint={`${(cfg.acceptance * 100).toFixed(0)} %`}>
          <Slider value={cfg.acceptance} min={0} max={1} step={0.05} onChange={(v) => patch((c) => ({ ...c, acceptance: v }))} />
        </Field>
        {!compact && (
          <>
            <Field label="Control interval" hint="s">
              <NumInput value={cfg.control_interval_s} step={0.5} min={0.5} onChange={(v) => patch((c) => ({ ...c, control_interval_s: v }))} />
            </Field>
            <PolicyParams cfg={cfg} patch={patch} />
          </>
        )}
      </Collapsible>

      {!compact && (
        <Collapsible title="Population mix (synthetic)">
          <MixEditor title="Vehicle classes" keys={options.classes} value={cfg.class_mix} defaults={options.default_class_mix} onChange={(v) => patch((c) => ({ ...c, class_mix: v }))} />
          <MixEditor title="Driver profiles" keys={options.profiles} value={cfg.profile_mix} defaults={options.default_profile_mix} onChange={(v) => patch((c) => ({ ...c, profile_mix: v }))} />
        </Collapsible>
      )}

      {!compact && (
        <Collapsible title="Origin / destination weights" defaultOpen={false}>
          {ifaces.error && <div className="text-[11px] text-red-300">Interfaces unavailable: {ifaces.error}</div>}
          {ifaces.data && (
            <>
              <div className="text-[10px] text-slate-500">
                {ifaces.data.entries.length} entries · {ifaces.data.exits.length} exits · {ifaces.data.od_pairs} OD pairs · {ifaces.data.provenance}. Empty = backend gravity-model default.
              </div>
              <WeightsEditor title="Origin weights (entries)" items={ifaces.data.entries} value={d.origin_weights} onChange={(v) => setD({ origin_weights: v })} />
              <WeightsEditor title="Destination weights (exits)" items={ifaces.data.exits} value={d.destination_weights} onChange={(v) => setD({ destination_weights: v })} />
            </>
          )}
        </Collapsible>
      )}

      <Collapsible title={`Incidents (${cfg.incidents.length})`} defaultOpen={!compact}>
        <IncidentsEditor cfg={cfg} patch={patch} />
      </Collapsible>

      <Collapsible title="Communications" defaultOpen={!compact}>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Latency" hint="s">
            <NumInput value={cfg.comms.latency_s} step={0.5} min={0} onChange={(v) => patch((c) => ({ ...c, comms: { ...c.comms, latency_s: v } }))} />
          </Field>
          <Field label="Loss" hint="p">
            <NumInput value={cfg.comms.loss_prob} step={0.05} min={0} max={1} onChange={(v) => patch((c) => ({ ...c, comms: { ...c.comms, loss_prob: Math.min(1, Math.max(0, v)) } }))} />
          </Field>
          <Field label="GPS err" hint="m">
            <NumInput value={cfg.comms.gps_error_m} step={1} min={0} onChange={(v) => patch((c) => ({ ...c, comms: { ...c.comms, gps_error_m: v } }))} />
          </Field>
        </div>
      </Collapsible>
    </div>
  );
}
