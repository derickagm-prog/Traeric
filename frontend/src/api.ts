// Typed client for the FLOW backend. Mirrors docs/API_CONTRACT.md — the only interface
// the frontend relies on. Every number shown in the UI comes from one of these calls.

export type Reality = "A" | "B";
export type Dir = "NB" | "SB";

// ------------------------------------------------------------------ config
export interface DemandConfig {
  rate_veh_s: number;
  arrival: "poisson" | "constant";
  time_profile: string;
  custom_profile: number[] | null;
  start_hour: number;
  origin_weights: Record<string, number>;
  destination_weights: Record<string, number>;
  direction_multipliers: Record<string, number>;
  boundary_weight: number;
  distance_decay_km: number;
  min_trip_km: number;
}

export interface Incident {
  edge?: string | null;
  km: number | null;
  direction: Dir | null;
  lanes_closed: number;
  start_s: number;
  end_s: number;
  kind: "lane_closure" | "incident";
}

export interface CommsConfig {
  latency_s: number;
  loss_prob: number;
  gps_error_m: number;
}

export interface ExperimentConfig {
  name: string;
  network: string;
  seed: number;
  step_length: number;
  duration_s: number;
  cooldown_s: number;
  demand: DemandConfig;
  class_mix: Record<string, number> | null;
  profile_mix: Record<string, number> | null;
  adoption: number;
  acceptance: number;
  policy: string;
  policy_params: Record<string, unknown>;
  control_interval_s: number;
  incidents: Incident[];
  comms: CommsConfig;
}

export interface Options {
  policies: Record<string, string>;
  time_profiles: Record<string, number[]>;
  profiles: string[];
  classes: string[];
  default_class_mix: Record<string, number>;
  default_profile_mix: Record<string, number>;
  networks: string[];
  adoption_levels: number[];
  defaults: ExperimentConfig;
}

export interface SystemInfo {
  cpu_percent: number;
  cpus: number;
  ram_used_gb: number;
  ram_total_gb: number;
  gpu: string | null;
}

// ------------------------------------------------------------------ network
export interface LineProps {
  id: string;
  kind: "mainline" | "ramp";
  dir: Dir;
  lanes: number;
  speed: number;
  name: string;
  km_start: number;
  km_end: number;
  osm: string;
}
export interface PointProps {
  id: string;
  kind: "entry" | "exit";
  name: string;
  dir: Dir;
  km: number;
  connection: "local" | "motorway" | "external";
  edge: string;
}
export interface GeoFeature {
  type: "Feature";
  geometry: { type: "LineString"; coordinates: [number, number][] } | { type: "Point"; coordinates: [number, number] };
  properties: LineProps | PointProps;
}
export interface NetworkGeoJSON {
  type: "FeatureCollection";
  features: GeoFeature[];
}

export interface Interface {
  id: string;
  edge: string;
  lon: number;
  lat: number;
  kind: string;
  connection: string;
  dir: Dir;
  km: number;
  name: string;
}
export interface Interfaces {
  network: string;
  reference_line_km: number;
  entries: Interface[];
  exits: Interface[];
  od_pairs: number;
  provenance: string;
}

// ------------------------------------------------------------------ live
export type LiveState = "idle" | "running" | "paused" | "finished" | "error";

export interface RealityStatus {
  t: number;
  policy: string;
  adoption: number;
  acceptance: number;
  network: string;
  seed: number;
  demand_hash: string;
}
export interface LiveStatus {
  state: LiveState;
  speed: number;
  error: string | null;
  realities: Partial<Record<Reality, RealityStatus>>;
  wall_elapsed_s: number;
}

export interface StepMetrics {
  t: number;
  active: number;
  pending: number;
  departed: number;
  arrived: number;
  departed_total: number;
  arrived_total: number;
  mean_speed: number | null;
  speed_std: number | null;
  mean_speed_nb: number | null;
  mean_speed_sb: number | null;
  congested_km: number;
  lane_changes: number;
  hard_brakes: number;
  emergency_brakes: number;
  collisions: number;
  teleports: number;
  co2_g_s: number;
  fuel_g_s: number;
  connected_active: number;
  recs_issued: number;
  recs_accepted: number;
  recs_rejected_safety: number;
}
export interface Cumulative {
  requested: number;
  departed: number;
  arrived: number;
  lane_changes: number;
  hard_brakes: number;
  emergency_brakes: number;
  co2_kg: number;
  teleports: number;
  collisions: number;
  recs_issued: number;
  recs_accepted: number;
  recs_ignored: number;
  recs_rejected_safety: number;
  recs_lost: number;
  filter_rejections: Record<string, number>;
}
export interface RealityFrame {
  t: number;
  ids: string[];
  pos: number[];
  speed: number[];
  angle?: number[];
  flags: number[];
  metrics: Partial<StepMetrics>;
  cumulative: Partial<Cumulative>;
}
export interface FrameMsg {
  type: "frame";
  state: LiveState;
  realities: Partial<Record<Reality, RealityFrame>>;
}
export type StatusMsg = { type: "status" } & LiveStatus;
export type WsMsg = FrameMsg | StatusMsg;

export interface Recommendation {
  id: string;
  text: string;
  voice: string | null;
  haptic: string;
  led: string;
  reason: string;
  explanation: string;
  context: Record<string, unknown>;
  confidence: number;
  valid_s: number;
  est_benefit: string;
  safety_constraints: string[];
  cancel_if: string[];
  status: string;
}
export interface VehicleDetail {
  id: string;
  origin: string;
  destination: string;
  origin_id: string;
  destination_id: string;
  edge: string;
  lane: number;
  n_lanes: number | null;
  speed_mps: number;
  limit_mps: number | null;
  accel: number;
  lon: number;
  lat: number;
  dir: Dir | null;
  km: number | null;
  requested_depart: number;
  elapsed_s: number;
  distance_to_exit_m: number | null;
  est_remaining_s: number | null;
  vclass: string;
  profile: string;
  connected: boolean;
  accept_prob: number;
  stats: { lane_changes?: number; hard_brakes?: number; recs?: number; recs_accepted?: number; recs_ignored?: number };
  recommendation: Recommendation | null;
}

/** [km0, mean_speed, n, limit] */
export type SegBin = [number, number, number, number];
export interface SegmentRow {
  t: number;
  NB?: SegBin[];
  SB?: SegBin[];
}

export interface DeviceView {
  vehicle: string;
  display: {
    n_lanes?: number;
    current_lane: number | null;
    recommended_lane: number | null;
    speed_mph: number;
    limit_mph?: number;
    suggested_speed_mph: number | null;
    distance_to_exit_mi: number | null;
    destination?: string;
    connection: string;
    connected_user?: boolean;
    confidence: number | null;
  };
  alert: { haptic: string; led: string; voice: string | null; text: string };
  instruction: Recommendation | null;
  faults: Record<string, unknown>;
  abstained: boolean;
  abstain_reason: string;
  note?: string;
}

// ------------------------------------------------------------------ jobs / results
export interface Job {
  id: string;
  kind: string;
  state: "queued" | "running" | "finished" | "failed" | "unknown" | string;
  progress?: number;
  done?: number;
  total?: number;
  result?: unknown;
  error?: string;
  log_tail?: string;
  created?: number;
  updated?: number;
}
export interface BenchmarkBody {
  group?: string;
  base: ExperimentConfig;
  policies: string[];
  adoptions: number[];
  acceptances: number[];
  split: "validation" | "test" | "train";
  n_seeds: number;
  workers: number;
}
export interface TrainingBody {
  kind: "learning";
  run: string;
  base: ExperimentConfig;
  n_trials: number;
  train_seeds: number;
  val_seeds: number;
  max_minutes: number;
}

export interface ResultGroup {
  group: string;
  runs: number;
  report: boolean;
}
export interface Effect {
  label: string;
  n?: number;
  mean_a: number;
  mean_b: number;
  mean_rel_change: number;
  ci95_rel: [number, number];
  wilcoxon_p: number | null;
  direction: "improved" | "worsened" | string;
  ci_excludes_zero: boolean;
}
export interface EquityRow {
  n: number;
  delta_s: number;
  share_worse_60s: number;
  [k: string]: unknown;
}
export interface Comparison {
  policy: string;
  adoption: number;
  acceptance: number;
  n_seeds: number;
  seeds?: number[];
  effects: Record<string, Effect>;
  /** effects vs mean of two conventional realisations (P0 + placebo) when the benchmark has a placebo arm */
  effects_robust?: Record<string, Effect> | null;
  /** the single-baseline effects, kept for reference after normalisation */
  effects_naive?: Record<string, Effect>;
  /** what `effects` is measured against */
  basis?: string;
  equity?: { by_profile?: EquityRow[]; by_direction?: EquityRow[]; worst_od_group?: EquityRow[] };
  sentinel?: {
    statuses?: string[];
    rejected?: number;
    filter_rejections?: Record<string, number>;
    recs_issued?: number;
    recs_accepted?: number;
  };
}
export interface Report {
  group: string;
  generated_utc?: string;
  n_runs?: number;
  baseline_seeds?: number[];
  baseline: Record<string, number>;
  comparisons: Comparison[];
  provenance: string;
  payload?: Record<string, unknown> | null;
}

export interface KbEvidence {
  type: string;
  id: string;
  title: string;
  snippet: string;
  score: number;
}
export interface KbAnswer {
  question: string;
  answer: string;
  evidence: KbEvidence[];
  sufficient: boolean;
  proposed_experiment?: unknown;
}

export type Discovery = Record<string, unknown>;
export type LearningProgress = Record<string, unknown>;

// ------------------------------------------------------------------ transport
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The backend's json.dumps may emit bare NaN/Infinity (not valid JSON). Map them to null so
 * that a missing value is shown as "—" instead of crashing the parser. Never invents numbers. */
export function parseLooseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const fixed = text.replace(/(?<=[:,\[]\s*)-?(NaN|Infinity)(?=\s*[,\]}])/g, "null");
    return JSON.parse(fixed) as T;
  }
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { "content-type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new ApiError(0, "backend unreachable");
  }
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      const j = JSON.parse(text);
      msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j);
    } catch {
      /* plain text */
    }
    throw new ApiError(res.status, `${res.status} ${msg || res.statusText}`.slice(0, 400));
  }
  return parseLooseJson<T>(text);
}
async function reqText(path: string): Promise<string> {
  const res = await fetch(path);
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  return res.text();
}

const enc = encodeURIComponent;

export const api = {
  health: () => req<{ ok: boolean; time: number }>("GET", "/api/health"),
  system: () => req<SystemInfo>("GET", "/api/system"),
  options: () => req<Options>("GET", "/api/options"),

  networkGeojson: (net: string) => req<NetworkGeoJSON>("GET", `/api/network/${enc(net)}/geojson`),
  interfaces: (net: string) => req<Interfaces>("GET", `/api/network/${enc(net)}/interfaces`),
  validation: (net: string) => req<Record<string, unknown>>("GET", `/api/network/${enc(net)}/validation`),

  liveStart: (config: ExperimentConfig, dual: boolean, speed: number) =>
    req<LiveStatus>("POST", "/api/live/start", { config, dual, speed }),
  livePause: () => req<LiveStatus>("POST", "/api/live/pause"),
  liveResume: () => req<LiveStatus>("POST", "/api/live/resume"),
  liveReset: () => req<LiveStatus>("POST", "/api/live/reset"),
  liveSpeed: (speed: number) => req<LiveStatus>("POST", `/api/live/speed?speed=${speed}`),
  liveStatus: () => req<LiveStatus>("GET", "/api/live/status"),
  vehicle: (r: Reality, vid: string) => req<VehicleDetail>("GET", `/api/live/vehicle/${r}/${enc(vid)}`),
  segments: (r: Reality) => req<SegmentRow | Record<string, never>>("GET", `/api/live/segments/${r}`),
  heatmap: (r: Reality) => req<SegmentRow[]>("GET", `/api/live/heatmap/${r}`),
  series: (r: Reality, every = 4) => req<StepMetrics[]>("GET", `/api/live/series/${r}?every=${every}`),
  device: (
    r: Reality,
    vid: string,
    f: { gps_error_m: number; latency_s: number; camera_blocked: boolean; connection_lost: boolean },
  ) =>
    req<DeviceView>(
      "GET",
      `/api/live/device/${r}/${enc(vid)}?gps_error_m=${f.gps_error_m}&latency_s=${f.latency_s}` +
        `&camera_blocked=${f.camera_blocked}&connection_lost=${f.connection_lost}`,
    ),

  saveExperiment: (cfg: ExperimentConfig) => req<{ saved: string; config_hash: string }>("POST", "/api/experiments", cfg),
  experiments: () =>
    req<{ name: string; saved_utc: number | null; config_hash: string | null; demand_hash: string | null }[]>(
      "GET",
      "/api/experiments",
    ),
  experiment: (name: string) => req<{ config: ExperimentConfig }>("GET", `/api/experiments/${enc(name)}`),
  replay: (name: string, dual: boolean, speed: number) =>
    req<LiveStatus>("POST", `/api/experiments/${enc(name)}/replay?dual=${dual}&speed=${speed}`),

  benchmark: (b: BenchmarkBody) => req<Job>("POST", "/api/benchmark", b),
  trainingStart: (b: TrainingBody) => req<Job>("POST", "/api/training/start", b),
  jobs: () => req<Job[]>("GET", "/api/jobs"),
  job: (id: string) => req<Job>("GET", `/api/jobs/${enc(id)}`),
  stopJob: (id: string) => req<Job>("POST", `/api/jobs/${enc(id)}/stop`),
  learningRuns: () => req<Record<string, unknown>[]>("GET", "/api/learning"),
  learning: (run: string) => req<LearningProgress>("GET", `/api/learning/${enc(run)}`),

  results: () => req<ResultGroup[]>("GET", "/api/results"),
  resultGroup: (g: string) => req<Record<string, unknown>[]>("GET", `/api/results/${enc(g)}`),
  // Prefer robust effects (vs P0 + placebo) wherever the backend provides them, so every view shows them.
  report: (g: string) =>
    req<Report>("GET", `/api/reports/${enc(g)}`).then((r) => ({
      ...r,
      comparisons: r.comparisons.map((c) =>
        c.effects_robust
          ? { ...c, effects_naive: c.effects, effects: c.effects_robust, basis: "vs mean(P0, P0-placebo)" }
          : { ...c, basis: c.policy === "P0-placebo" ? "placebo vs P0 (noise floor)" : "vs P0 (single realisation)" },
      ),
    })),
  reportMarkdown: (g: string) => reqText(`/api/reports/${enc(g)}/markdown`),
  discoveries: () => req<Discovery[]>("GET", "/api/discoveries"),
  generateDiscoveries: (g: string) => req<unknown>("POST", `/api/discoveries/generate/${enc(g)}`),
  kbSearch: (q: string) => req<KbAnswer>("GET", `/api/kb/search?q=${enc(q)}`),
};

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}
