/// <reference lib="webworker" />
import { Universe } from '../engine/universe';
import type { Organism } from '../engine/types';
import type { Frame, FromWorker, Intervention, SelectedOrganism, ToWorker } from './protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const FRAME_MS = 80;
const BUDGET_MS = 12;

let u: Universe | null = null;
let running = false;
let tps = 10;
let acc = 0;
let last = performance.now();
let lastFrame = 0;
let selectedId: number | null = null;
let selectEpoch = 0;
let fossil: SelectedOrganism | null = null;
let reset = true;
let sentEventSeq = 0;
let sentHistoryKey = '';
let sentDiscoveries = -1;
let lastSlow = 0;
let lawsDirty = true;
let ticksSinceFrame = 0;
let workMsSinceFrame = 0;
let measuredTps = 0;
let msPerTick = 0;

function adopt(next: Universe): void {
  u = next;
  u.onDeath = (o: Organism, cause) => {
    if (o.id === selectedId && u) fossil = { ...u.detailOf(o), alive: false, deathCause: cause, deathTick: u.tick };
  };
  selectedId = null;
  selectEpoch = 0;
  fossil = null;
  reset = true;
  sentEventSeq = 0;
  sentHistoryKey = '';
  sentDiscoveries = -1;
  lastSlow = 0;
  lawsDirty = true;
  acc = 0;
}

function post(msg: FromWorker, transfer: Transferable[] = []): void {
  ctx.postMessage(msg, transfer);
}

function buildFrame(now: number): void {
  if (!u) return;
  const elapsed = Math.max(1, now - lastFrame);
  measuredTps = measuredTps * 0.6 + ((ticksSinceFrame * 1000) / elapsed) * 0.4;
  if (ticksSinceFrame > 0) msPerTick = msPerTick * 0.6 + (workMsSinceFrame / ticksSinceFrame) * 0.4;
  ticksSinceFrame = 0;
  workMsSinceFrame = 0;
  lastFrame = now;

  const n = u.n;
  const cells = new Uint8Array(n);
  const signalCreator = new Uint8Array(n);
  let cellEnergy = 0;
  for (let i = 0; i < n; i++) {
    const e = u.cells[i];
    cellEnergy += e;
    cells[i] = e > 255 ? 255 : e;
    if (u.signalBy[i] === -1) signalCreator[i] = 1;
  }
  const signal = u.signal.slice();
  const pop = u.orgs.length;
  const orgX = new Uint16Array(pop);
  const orgY = new Uint16Array(pop);
  const orgId = new Uint32Array(pop);
  const orgSpecies = new Uint32Array(pop);
  const orgFounder = new Uint32Array(pop);
  const orgEnergy = new Uint16Array(pop);
  const orgLen = new Uint8Array(pop);
  let organismEnergy = 0;
  for (let i = 0; i < pop; i++) {
    const o = u.orgs[i];
    orgX[i] = o.x;
    orgY[i] = o.y;
    orgId[i] = o.id;
    orgSpecies[i] = o.speciesId;
    orgFounder[i] = o.founderId;
    orgEnergy[i] = o.energy;
    orgLen[i] = o.genome.length;
    organismEnergy += o.energy;
  }
  const sources = Uint32Array.from(u.sources);
  const pulses = Int16Array.from(u.drainPulses());

  let selected: SelectedOrganism | null = null;
  if (selectedId !== null) {
    selected = u.inspect(selectedId) ?? fossil;
  }

  const events = reset ? u.events.slice() : u.events.filter((e) => e.seq > sentEventSeq);
  sentEventSeq = u.eventSeq;

  const frame: Frame = {
    tick: u.tick,
    size: u.size,
    running,
    tps,
    cells,
    signal,
    signalCreator,
    orgX,
    orgY,
    orgId,
    orgSpecies,
    orgFounder,
    orgEnergy,
    orgLen,
    sources,
    pulses,
    stats: {
      tick: u.tick,
      population: pop,
      livingSpecies: u.livingSpecies(),
      reservoir: u.reservoir,
      cellEnergy,
      organismEnergy,
      totalEnergy: u.reservoir + cellEnergy + organismEnergy,
      expectedEnergy: u.expectedEnergy(),
      memUsed: u.memUsed,
      memoryCapacity: u.memoryCapacity,
      maxPopulation: u.maxPopulation,
      popPeak: u.popPeak,
      totals: { ...u.totals, acts: u.totals.acts.slice() },
      latest: u.history[u.history.length - 1] ?? null,
      measuredTps,
      msPerTick,
      branchedAt: u.branchedAt,
    },
    selected,
    selectedId,
    selectEpoch,
    events,
    reset,
    config: u.config,
    interventionLevel: u.config.interventionLevel,
  };

  // Slower-changing data is only sent when it changed, at most a few times a second.
  if (reset || now - lastSlow > 400) {
    lastSlow = now;
    const historyKey = `${u.history.length}:${u.sampleEvery}`;
    if (reset || historyKey !== sentHistoryKey) {
      sentHistoryKey = historyKey;
      frame.history = u.history.slice();
    }
    if (reset || u.discoveries.length !== sentDiscoveries) {
      sentDiscoveries = u.discoveries.length;
      frame.discoveries = u.discoveries.slice();
    }
    frame.topSpecies = u.topSpecies(12);
    if (reset || lawsDirty) {
      lawsDirty = false;
      frame.laws = { ...u.laws, disabledOps: u.laws.disabledOps.slice() };
    }
  }
  reset = false;

  post({ type: 'frame', frame }, [
    cells.buffer,
    signal.buffer,
    signalCreator.buffer,
    orgX.buffer,
    orgY.buffer,
    orgId.buffer,
    orgSpecies.buffer,
    orgFounder.buffer,
    orgEnergy.buffer,
    orgLen.buffer,
    sources.buffer,
    pulses.buffer,
  ]);
}

function advance(count: number): void {
  if (!u) return;
  const t0 = performance.now();
  for (let i = 0; i < count; i++) u.step();
  ticksSinceFrame += count;
  workMsSinceFrame += performance.now() - t0;
}

function loop(): void {
  const now = performance.now();
  let busy = false;
  if (u && running) {
    if (tps <= 0) {
      const end = now + BUDGET_MS;
      while (performance.now() < end) advance(4);
      busy = true;
    } else {
      acc += ((now - last) / 1000) * tps;
      // Never try to repay more than a quarter of a second of lag.
      const maxDebt = Math.max(1, tps * 0.25);
      if (acc > maxDebt) acc = maxDebt;
      const end = now + BUDGET_MS;
      while (acc >= 1 && performance.now() < end) {
        advance(1);
        acc -= 1;
      }
      busy = acc >= 1;
    }
  }
  last = now;
  if (u && now - lastFrame >= FRAME_MS) buildFrame(now);
  setTimeout(loop, busy ? 0 : 8);
}

function intervene(action: Intervention): void {
  if (!u) return;
  let r: { ok: boolean; reason?: string; id?: number };
  switch (action.kind) {
    case 'inject':
      r = u.injectEnergy(action.x, action.y, action.radius, action.amount);
      break;
    case 'drain':
      r = u.drainEnergy(action.x, action.y, action.radius);
      break;
    case 'spawn':
      r = u.spawn(action.x, action.y, action.genome, action.energy);
      break;
    case 'smite':
      r = u.smite(action.id);
      break;
    case 'message':
      r = u.sendMessage(action.value, action.x, action.y, action.radius);
      break;
    case 'addSource':
      r = u.addSource(action.x, action.y);
      break;
    case 'removeSource':
      r = u.removeSource(action.x, action.y);
      break;
    case 'law':
      r = u.setLaw(action.key, action.value);
      lawsDirty = true;
      break;
    case 'op':
      r = u.setOpEnabled(action.op, action.enabled);
      lawsDirty = true;
      break;
    default:
      r = { ok: false, reason: 'Unknown intervention.' };
  }
  post({ type: 'result', ok: r.ok, reason: r.reason, action, id: r.id });
  lastFrame = 0;
}

ctx.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'create':
      adopt(Universe.create(msg.config));
      lastFrame = 0;
      break;
    case 'restore':
      try {
        adopt(msg.branchSeed ? Universe.branch(msg.snapshot, msg.branchSeed) : Universe.restore(msg.snapshot));
      } catch (err) {
        post({ type: 'error', message: err instanceof Error ? err.message : 'That universe could not be loaded.' });
      }
      lastFrame = 0;
      break;
    case 'run':
      running = msg.running;
      acc = 0;
      lastFrame = 0;
      break;
    case 'speed':
      tps = Math.max(0, msg.tps);
      acc = 0;
      break;
    case 'step':
      advance(Math.max(1, Math.min(100000, Math.floor(msg.count))));
      lastFrame = 0;
      break;
    case 'select':
      selectedId = msg.id;
      selectEpoch = msg.epoch;
      fossil = null;
      lastFrame = 0;
      break;
    case 'pick': {
      if (!u) break;
      let found = u.organismAt(msg.x, msg.y);
      for (let r = 1; r <= 2 && !found; r++) {
        for (let dy = -r; dy <= r && !found; dy++) {
          for (let dx = -r; dx <= r && !found; dx++) found = u.organismAt(msg.x + dx, msg.y + dy);
        }
      }
      selectedId = found ? found.id : null;
      selectEpoch = msg.epoch;
      fossil = null;
      lastFrame = 0;
      break;
    }
    case 'intervene':
      intervene(msg.action);
      break;
    case 'snapshot':
      if (u) post({ type: 'snapshot', reqId: msg.reqId, snapshot: u.snapshot() });
      break;
    case 'destroy':
      u = null;
      running = false;
      break;
  }
};

loop();
