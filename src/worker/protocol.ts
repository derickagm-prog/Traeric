import type {
  Discovery,
  InterventionLevel,
  Laws,
  OrganismDetail,
  Sample,
  Snapshot,
  SpeciesSummary,
  Totals,
  UEvent,
  UniverseConfig,
} from '../engine/types';
import { TICKS_PER_DAY, TICKS_PER_YEAR } from '../engine/types';

/** Things the creator can do to a universe. Every one is validated and logged by the engine. */
export type Intervention =
  | { kind: 'inject'; x: number; y: number; radius: number; amount: number }
  | { kind: 'drain'; x: number; y: number; radius: number }
  | { kind: 'spawn'; x: number; y: number; genome: number[] | null; energy: number }
  | { kind: 'smite'; id: number }
  /** radius < 0 writes the signal on every node. */
  | { kind: 'message'; value: number; x: number; y: number; radius: number }
  | { kind: 'addSource'; x: number; y: number }
  | { kind: 'removeSource'; x: number; y: number }
  | { kind: 'law'; key: string; value: number }
  | { kind: 'op'; op: number; enabled: boolean };

export type ToWorker =
  | { type: 'create'; config: UniverseConfig }
  | { type: 'restore'; snapshot: Snapshot; branchSeed?: string }
  | { type: 'run'; running: boolean }
  /** Cycles per second; 0 means as fast as the host allows. */
  | { type: 'speed'; tps: number }
  | { type: 'step'; count: number }
  | { type: 'select'; id: number | null; epoch: number }
  /** Select whatever organism is at, or right next to, this node. */
  | { type: 'pick'; x: number; y: number; epoch: number }
  | { type: 'intervene'; action: Intervention }
  | { type: 'snapshot'; reqId: number }
  | { type: 'destroy' };

export interface LiveStats {
  tick: number;
  population: number;
  livingSpecies: number;
  reservoir: number;
  cellEnergy: number;
  organismEnergy: number;
  /** reservoir + cellEnergy + organismEnergy. */
  totalEnergy: number;
  /** What the total must be under the law of conservation. */
  expectedEnergy: number;
  memUsed: number;
  memoryCapacity: number;
  maxPopulation: number;
  popPeak: number;
  totals: Totals;
  /** Latest history sample, or null before the first one. */
  latest: Sample | null;
  /** Host cost of the simulation. */
  measuredTps: number;
  msPerTick: number;
  branchedAt: number;
}

export type SelectedOrganism = OrganismDetail & { deathCause?: string; deathTick?: number };

/**
 * One picture of the universe, posted about 12 times a second.
 * Every array describes real simulation state; nothing is decorative.
 */
export interface Frame {
  tick: number;
  size: number;
  running: boolean;
  tps: number;
  /** Free energy on each node, clamped to 255. Index = y * size + x. */
  cells: Uint8Array;
  /** Signal stored on each node (0 = none). */
  signal: Uint8Array;
  /** 1 where the signal was written by the creator. */
  signalCreator: Uint8Array;
  /** Per living organism, all the same length. */
  orgX: Uint16Array;
  orgY: Uint16Array;
  orgId: Uint32Array;
  orgSpecies: Uint32Array;
  orgFounder: Uint32Array;
  orgEnergy: Uint16Array;
  orgLen: Uint8Array;
  /** Node index of every processing core. */
  sources: Uint32Array;
  /** Flat [kind, x1, y1, x2, y2] records of things that happened since the last frame. Kinds: see PULSE. */
  pulses: Int16Array;
  stats: LiveStats;
  selected: SelectedOrganism | null;
  /** Id the worker currently has selected, and the selection request it answers. */
  selectedId: number | null;
  selectEpoch: number;
  /** Events since the previous frame; the full log if `reset`. */
  events: UEvent[];
  /** Present only when it changed. */
  history?: Sample[];
  discoveries?: Discovery[];
  topSpecies?: SpeciesSummary[];
  laws?: Laws;
  /** True on the first frame of a created, restored or branched universe. */
  reset: boolean;
  config: UniverseConfig;
  interventionLevel: InterventionLevel;
}

export type FromWorker =
  | { type: 'frame'; frame: Frame }
  | { type: 'snapshot'; reqId: number; snapshot: Snapshot }
  | { type: 'result'; ok: boolean; reason?: string; action: Intervention; id?: number }
  | { type: 'error'; message: string };

export interface SpeedPreset {
  key: string;
  label: string;
  /** Cycles per second; 0 = maximum. */
  tps: number;
}

const DAY_S = 86400;

/** One cycle is one digital hour. Rates are targets; the host may not keep up. */
export const SPEED_PRESETS: SpeedPreset[] = [
  { key: 'realtime', label: 'Real time', tps: TICKS_PER_DAY / DAY_S },
  { key: 'month', label: '1 day = 1 month', tps: (30 * TICKS_PER_DAY) / DAY_S },
  { key: 'year', label: '1 day = 1 year', tps: TICKS_PER_YEAR / DAY_S },
  { key: 'year5', label: '1 day = 5 years', tps: (5 * TICKS_PER_YEAR) / DAY_S },
  { key: 'year100', label: '1 day = 100 years', tps: (100 * TICKS_PER_YEAR) / DAY_S },
  { key: 'year1000', label: '1 day = 1,000 years', tps: (1000 * TICKS_PER_YEAR) / DAY_S },
  { key: 'watch', label: 'Watchable (60 cycles/s)', tps: 60 },
  { key: 'max', label: 'Maximum', tps: 0 },
];
