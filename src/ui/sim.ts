import { useSyncExternalStore } from 'react';
import type {
  Discovery,
  InterventionLevel,
  Laws,
  Sample,
  Snapshot,
  SpeciesSummary,
  UEvent,
  UniverseConfig,
} from '../engine/types';
import type { Frame, FromWorker, Intervention, LiveStats, SelectedOrganism, ToWorker } from '../worker/protocol';
import * as storage from './storage';
import type { SavedMeta } from './storage';

/**
 * The creator's side of the universe: owns the simulation worker, keeps what
 * React needs in an observable state object, and hands raw frames to the
 * renderer without going through React.
 */

export interface SimState {
  phase: 'genesis' | 'universe';
  /** True once the first frame of the current universe has arrived. */
  ready: boolean;
  tick: number;
  size: number;
  running: boolean;
  /** Target cycles per second; 0 = maximum. */
  tps: number;
  stats: LiveStats | null;
  selectedId: number | null;
  selected: SelectedOrganism | null;
  /** Follow the selected organism with the camera. */
  follow: boolean;
  events: UEvent[];
  history: Sample[];
  discoveries: Discovery[];
  topSpecies: SpeciesSummary[];
  laws: Laws | null;
  config: UniverseConfig | null;
  interventionLevel: InterventionLevel;
  /** Strict observation: the interface refuses every intervention while this is on. */
  observerLock: boolean;
  /** The autosave (id 'autosave') and restore points, newest first. */
  saves: SavedMeta[];
  /** Outcome of the latest intervention or storage action, for a toast. */
  lastResult: { ok: boolean; message: string; at: number } | null;
}

const initial: SimState = {
  phase: 'genesis',
  ready: false,
  tick: 0,
  size: 0,
  running: false,
  tps: 10,
  stats: null,
  selectedId: null,
  selected: null,
  follow: false,
  events: [],
  history: [],
  discoveries: [],
  topSpecies: [],
  laws: null,
  config: null,
  interventionLevel: 'full',
  observerLock: false,
  saves: [],
  lastResult: null,
};

const MAX_CLIENT_EVENTS = 4000;
const AUTOSAVE_MS = 30000;

type FrameListener = (frame: Frame) => void;

class Sim {
  state: SimState = initial;
  /** Latest frame, for the renderer. */
  frame: Frame | null = null;
  private worker: Worker | null = null;
  private listeners = new Set<() => void>();
  private frameListeners = new Set<FrameListener>();
  private pending = new Map<number, (s: Snapshot) => void>();
  private reqId = 0;
  private selectEpoch = 0;
  private autosaveTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (typeof indexedDB !== 'undefined') void this.refreshSaves();
  }

  // ------------------------------------------------------------ subscription

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** Called with every frame, outside React. Returns an unsubscribe function. */
  onFrame(fn: FrameListener): () => void {
    this.frameListeners.add(fn);
    if (this.frame) fn(this.frame);
    return () => this.frameListeners.delete(fn);
  }

  private set(patch: Partial<SimState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  private toast(ok: boolean, message: string): void {
    this.set({ lastResult: { ok, message, at: Date.now() } });
  }

  // ------------------------------------------------------------------ worker

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<FromWorker>) => this.receive(ev.data);
    this.worker = w;
    return w;
  }

  private send(msg: ToWorker): void {
    this.ensureWorker().postMessage(msg);
  }

  private receive(msg: FromWorker): void {
    if (msg.type === 'frame') {
      if (this.state.phase !== 'universe') return;
      const f = msg.frame;
      this.frame = f;
      const s = this.state;
      const patch: Partial<SimState> = {
        ready: true,
        tick: f.tick,
        size: f.size,
        running: f.running,
        tps: f.tps,
        stats: f.stats,
        config: f.config,
        interventionLevel: f.interventionLevel,
      };
      // A frame that predates the latest select/pick must not undo it.
      if (f.reset) {
        this.selectEpoch = 0;
        patch.selected = null;
        patch.selectedId = null;
      } else if (f.selectEpoch >= this.selectEpoch) {
        patch.selected = f.selected;
        patch.selectedId = f.selectedId;
        if (f.selectedId === null && s.follow) patch.follow = false;
      }
      if (f.reset) {
        patch.events = f.events;
        patch.observerLock = f.interventionLevel === 'observer' ? true : s.observerLock;
      } else if (f.events.length) {
        const merged = s.events.concat(f.events);
        patch.events = merged.length > MAX_CLIENT_EVENTS ? merged.slice(merged.length - MAX_CLIENT_EVENTS) : merged;
      }
      if (f.history) patch.history = f.history;
      if (f.discoveries) patch.discoveries = f.discoveries;
      if (f.topSpecies) patch.topSpecies = f.topSpecies;
      if (f.laws) patch.laws = f.laws;
      this.set(patch);
      this.frameListeners.forEach((fn) => fn(f));
    } else if (msg.type === 'snapshot') {
      const resolve = this.pending.get(msg.reqId);
      this.pending.delete(msg.reqId);
      resolve?.(msg.snapshot);
    } else if (msg.type === 'error') {
      this.toast(false, msg.message);
      if (!this.state.ready) this.set({ ...initial, saves: this.state.saves, lastResult: this.state.lastResult });
    } else if (msg.type === 'result') {
      this.toast(msg.ok, msg.ok ? describe(msg.action) : (msg.reason ?? 'The universe refused.'));
      if (msg.ok && msg.action.kind === 'spawn' && msg.id) this.select(msg.id);
    }
  }

  private begin(): void {
    this.frame = null;
    this.set({
      ...initial,
      phase: 'universe',
      tps: this.state.tps,
      saves: this.state.saves,
      observerLock: false,
    });
    if (this.autosaveTimer) clearInterval(this.autosaveTimer);
    this.autosaveTimer = setInterval(() => void this.autosave(), AUTOSAVE_MS);
  }

  // ---------------------------------------------------------------- lifecycle

  /** BEGIN CREATION. */
  create(config: UniverseConfig, tps = 10): void {
    this.begin();
    this.send({ type: 'create', config });
    this.send({ type: 'speed', tps });
    this.send({ type: 'run', running: true });
  }

  private adopt(snapshot: Snapshot, branchSeed?: string): void {
    const tps = this.state.tps;
    this.begin();
    this.send({ type: 'restore', snapshot, branchSeed });
    this.send({ type: 'speed', tps });
    this.send({ type: 'run', running: false });
  }

  /** Leaves the current universe (after saving it) and returns to the origin screen. */
  async endUniverse(): Promise<void> {
    await this.autosave();
    if (this.autosaveTimer) clearInterval(this.autosaveTimer);
    this.autosaveTimer = null;
    this.send({ type: 'destroy' });
    this.frame = null;
    this.set({ ...initial, saves: this.state.saves });
  }

  // ---------------------------------------------------------------------- time

  setRunning(running: boolean): void {
    this.send({ type: 'run', running });
    this.set({ running });
    if (!running) void this.autosave();
  }

  /** Cycles per second; 0 = as fast as the host allows. */
  setSpeed(tps: number): void {
    this.send({ type: 'speed', tps });
    this.set({ tps });
  }

  /** Advances exactly `count` cycles, whether or not time is running. */
  step(count = 1): void {
    this.send({ type: 'step', count });
  }

  // --------------------------------------------------------------- observation

  select(id: number | null): void {
    this.send({ type: 'select', id, epoch: ++this.selectEpoch });
    this.set({ selectedId: id, selected: id === null ? null : this.state.selected, follow: id === null ? false : this.state.follow });
  }

  /** Selects the organism at, or next to, a node. */
  pick(x: number, y: number): void {
    this.send({ type: 'pick', x: Math.floor(x), y: Math.floor(y), epoch: ++this.selectEpoch });
  }

  setFollow(follow: boolean): void {
    this.set({ follow });
  }

  // -------------------------------------------------------------- intervention

  setObserverLock(locked: boolean): void {
    if (this.state.interventionLevel === 'observer') return;
    this.set({ observerLock: locked });
  }

  /** Whether the interface will currently pass this kind of intervention on. */
  canIntervene(kind: Intervention['kind'] | 'time'): boolean {
    const s = this.state;
    if (s.observerLock || s.interventionLevel === 'observer') return false;
    if (s.interventionLevel === 'messages') return kind === 'message';
    return true;
  }

  intervene(action: Intervention): void {
    if (!this.canIntervene(action.kind)) {
      this.toast(false, 'Strict observation is on. The creator can only watch.');
      return;
    }
    this.send({ type: 'intervene', action });
  }

  // --------------------------------------------------------------- persistence

  requestSnapshot(): Promise<Snapshot> {
    return new Promise((resolve) => {
      const reqId = ++this.reqId;
      this.pending.set(reqId, resolve);
      this.send({ type: 'snapshot', reqId });
    });
  }

  async refreshSaves(): Promise<void> {
    try {
      this.set({ saves: await storage.list() });
    } catch {
      /* storage unavailable: the universe still runs, it just is not kept */
    }
  }

  private async autosave(): Promise<void> {
    if (this.state.phase !== 'universe' || !this.state.ready) return;
    try {
      const snapshot = await this.requestSnapshot();
      await storage.save('autosave', 'Autosave', snapshot);
      await this.refreshSaves();
    } catch {
      /* ignore */
    }
  }

  /** Stores the present moment so history can later be restored or branched from it. */
  async saveRestorePoint(label: string): Promise<void> {
    try {
      const snapshot = await this.requestSnapshot();
      const id = `rp-${Date.now()}`;
      await storage.save(id, label.trim() || `Cycle ${snapshot.tick}`, snapshot);
      await this.refreshSaves();
      this.toast(true, `Restore point saved at cycle ${snapshot.tick}.`);
    } catch {
      this.toast(false, 'Could not save a restore point in this browser.');
    }
  }

  /**
   * Loads a saved universe. With `branchSeed`, history is shared up to the
   * saved moment and chance differs from then on.
   * Restoring replaces the present, so the strict-observation lock forbids it
   * once a universe is running.
   */
  async restore(id: string, branchSeed?: string): Promise<void> {
    if (this.state.phase === 'universe' && !this.canIntervene('time')) {
      this.toast(false, 'Strict observation is on. The creator can only watch.');
      return;
    }
    const snapshot = await storage.load(id);
    if (!snapshot) {
      this.toast(false, 'That saved universe no longer exists.');
      return;
    }
    this.adopt(snapshot, branchSeed);
    this.toast(true, branchSeed ? `Alternative universe branched at cycle ${snapshot.tick}.` : `Universe restored to cycle ${snapshot.tick}.`);
  }

  async deleteSave(id: string): Promise<void> {
    await storage.remove(id);
    await this.refreshSaves();
  }

  /** Downloads the whole universe as a JSON file (also readable by the headless runner). */
  async exportUniverse(): Promise<void> {
    const snapshot = await this.requestSnapshot();
    const blob = new Blob([JSON.stringify(snapshot)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `universe-${snapshot.config.seed}-cycle-${snapshot.tick}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async importUniverse(file: File): Promise<void> {
    try {
      const snapshot = JSON.parse(await file.text()) as Snapshot;
      if (snapshot.version !== 1 || !Array.isArray(snapshot.cells)) throw new Error('bad file');
      this.adopt(snapshot);
      this.toast(true, `Universe loaded at cycle ${snapshot.tick}.`);
    } catch {
      this.toast(false, 'That file is not a universe.');
    }
  }
}

function describe(a: Intervention): string {
  switch (a.kind) {
    case 'inject':
      return 'Energy introduced.';
    case 'drain':
      return 'Energy removed.';
    case 'spawn':
      return 'Organism created.';
    case 'smite':
      return `Organism #${a.id} eliminated.`;
    case 'message':
      return `Message ${a.value} written.`;
    case 'addSource':
      return 'Processing core created.';
    case 'removeSource':
      return 'Processing core removed.';
    case 'law':
      return `Law ${a.key} changed.`;
    case 'op':
      return a.enabled ? 'Capability permitted.' : 'Capability forbidden.';
  }
}

export const sim = new Sim();

/**
 * Subscribes a component to part of the simulation state.
 * The selector must return a primitive or a reference that only changes when
 * the data does (any field of SimState qualifies).
 */
export function useSim<T>(selector: (s: SimState) => T): T {
  return useSyncExternalStore(sim.subscribe, () => selector(sim.state));
}

/** Stable colour for a species or lineage id: hue in degrees. */
export function hueOf(id: number): number {
  return ((id >>> 0) * 137.508) % 360;
}
