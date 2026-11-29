import { expect } from 'vitest';
import { DEFAULT_CONFIG, NUM_OPS, Universe, type Organism, type UniverseConfig } from '../src/engine';

export function cfg(over: Partial<UniverseConfig> = {}): UniverseConfig {
  return { ...DEFAULT_CONFIG, size: 16, ...over };
}

export function json(u: Universe): string {
  return JSON.stringify(u.snapshot());
}

/**
 * An independent count, kept by the tests, of the organisms a universe began
 * with and of those the creator placed; checked against totals.founders and
 * totals.spawned.
 */
export interface Ledger {
  founders: number;
  spawns: number;
}

export function ledger(u: Universe): Ledger {
  return { founders: u.orgs.length, spawns: 0 };
}

export interface InvariantOptions {
  /** Skip the genome-length bounds (they are not enforced retroactively when the law changes). */
  skipGenomeBounds?: boolean;
}

/**
 * Every structural claim the universe makes about itself, checked from the
 * outside against the raw state. Returns a list of violations (empty = sound).
 */
export function violations(u: Universe, led?: Ledger, opt: InvariantOptions = {}): string[] {
  const bad: string[] = [];
  const say = (m: string) => {
    if (bad.length < 20) bad.push(`t=${u.tick}: ${m}`);
  };

  // Conservation.
  if (!Number.isSafeInteger(u.reservoir)) say(`reservoir not an integer: ${u.reservoir}`);
  if (u.reservoir < 0) say(`reservoir negative: ${u.reservoir}`);
  let cellSum = 0;
  for (let i = 0; i < u.n; i++) {
    const c = u.cells[i];
    if (c < 0) say(`cell ${i} negative: ${c}`);
    cellSum += c;
  }
  let orgSum = 0;
  let mem = 0;
  const seenCell = new Set<number>();
  const seenId = new Set<number>();
  const perSpecies = new Map<number, number>();
  for (const o of u.orgs) {
    if (!o.alive) say(`dead organism #${o.id} still listed`);
    if (!Number.isSafeInteger(o.energy)) say(`organism #${o.id} energy not an integer: ${o.energy}`);
    if (o.energy <= 0) say(`organism #${o.id} alive with energy ${o.energy}`);
    orgSum += o.energy;
    if (!Number.isInteger(o.x) || !Number.isInteger(o.y) || o.x < 0 || o.y < 0 || o.x >= u.size || o.y >= u.size) {
      say(`organism #${o.id} outside the grid at (${o.x}, ${o.y})`);
      continue;
    }
    const idx = o.y * u.size + o.x;
    if (seenCell.has(idx)) say(`two organisms on node ${idx}`);
    seenCell.add(idx);
    if (u.grid[idx] !== o) say(`grid[${idx}] does not hold organism #${o.id}`);
    if (seenId.has(o.id)) say(`duplicate id ${o.id}`);
    seenId.add(o.id);
    if (u.byId.get(o.id) !== o) say(`byId does not hold organism #${o.id}`);
    if (o.id >= u.nextId) say(`organism id ${o.id} >= nextId ${u.nextId}`);
    if (!(o.dir >= 0 && o.dir <= 3 && Number.isInteger(o.dir))) say(`organism #${o.id} dir ${o.dir}`);
    const len = o.genome.length;
    mem += len;
    if (!opt.skipGenomeBounds && (len < u.laws.minGenome || len > u.laws.maxGenome)) say(`organism #${o.id} genome length ${len} outside ${u.laws.minGenome}..${u.laws.maxGenome}`);
    if (!(o.ip >= 0 && o.ip < len && Number.isInteger(o.ip))) say(`organism #${o.id} ip ${o.ip} outside genome of ${len}`);
    for (let i = 0; i < len; i++) if (o.genome[i] >= NUM_OPS) say(`organism #${o.id} holds invalid opcode ${o.genome[i]}`);
    if (!Number.isInteger(o.r0) || !Number.isInteger(o.r1)) say(`organism #${o.id} registers ${o.r0}, ${o.r1}`);
    for (const m of o.mem) if (!Number.isInteger(m)) say(`organism #${o.id} memory ${o.mem}`);
    for (const k of ['energyEaten', 'energyGiven', 'energyReceived', 'energyStolen', 'energyLost', 'kills', 'offspring', 'age'] as const) {
      if (!(o[k] >= 0)) say(`organism #${o.id} ${k} = ${o[k]}`);
    }
    perSpecies.set(o.speciesId, (perSpecies.get(o.speciesId) ?? 0) + 1);
    const sp = u.species.get(o.speciesId);
    if (!sp) say(`organism #${o.id} belongs to unrecorded species ${o.speciesId}`);
    else if (sp.genome.length !== len || sp.genome.some((v, i) => v !== o.genome[i])) say(`organism #${o.id} genome differs from its species record`);
  }
  const total = u.reservoir + cellSum + orgSum;
  if (total !== u.expectedEnergy()) say(`energy ${total} != expected ${u.expectedEnergy()} (off by ${total - u.expectedEnergy()})`);
  if (u.totalEnergy() !== total) say(`totalEnergy() ${u.totalEnergy()} != independent sum ${total}`);

  // Occupancy, in the other direction.
  let occupied = 0;
  for (let i = 0; i < u.n; i++) {
    const o = u.grid[i];
    if (o) {
      occupied++;
      if (!o.alive) say(`grid[${i}] holds dead organism #${o.id}`);
      if (o.y * u.size + o.x !== i) say(`grid[${i}] holds organism #${o.id} which is at (${o.x}, ${o.y})`);
    }
  }
  if (occupied !== u.orgs.length) say(`grid holds ${occupied} organisms, list holds ${u.orgs.length}`);
  if (u.byId.size !== u.orgs.length) say(`byId holds ${u.byId.size}, list holds ${u.orgs.length}`);
  if (Object.keys(u.grid).length !== u.n) say(`grid has ${Object.keys(u.grid).length} slots for ${u.n} nodes`);

  // Memory and population limits.
  if (u.memUsed !== mem) say(`memUsed ${u.memUsed} != sum of genome lengths ${mem}`);
  if (u.memUsed > u.memoryCapacity) say(`memUsed ${u.memUsed} > capacity ${u.memoryCapacity}`);
  if (u.orgs.length > u.maxPopulation) say(`population ${u.orgs.length} > max ${u.maxPopulation}`);

  // Species.
  let living = 0;
  for (const sp of u.species.values()) {
    const real = perSpecies.get(sp.id) ?? 0;
    if (sp.count !== real) say(`species ${sp.id} count ${sp.count} but ${real} alive`);
    if (sp.count > 0) living++;
    if (sp.peak < sp.count) say(`species ${sp.id} peak ${sp.peak} < count ${sp.count}`);
  }
  if (u.livingSpecies() !== living || living !== perSpecies.size) say(`livingSpecies() ${u.livingSpecies()} but ${perSpecies.size} real`);

  // Births and deaths.
  const t = u.totals;
  if (t.starved + t.killed + t.smitten !== t.deaths) say(`death causes ${t.starved}+${t.killed}+${t.smitten} != deaths ${t.deaths}`);
  // The universe's own record of where its organisms came from...
  if (t.founders + t.spawned + t.births - t.deaths !== u.orgs.length) {
    say(`founders ${t.founders} + spawned ${t.spawned} + births ${t.births} - deaths ${t.deaths} != population ${u.orgs.length}`);
  }
  // ...and, where the test counted them itself, agreement with that independent count.
  if (led && (led.founders !== t.founders || led.spawns !== t.spawned)) {
    say(`test counted ${led.founders} founders and ${led.spawns} spawns, universe recorded ${t.founders} and ${t.spawned}`);
  }
  if (t.acts[4] !== t.births) say(`replicate actions ${t.acts[4]} != births ${t.births}`);
  for (const [k, v] of Object.entries(t)) {
    if (typeof v === 'number' && !(Number.isSafeInteger(v) && v >= 0)) say(`totals.${k} = ${v}`);
  }

  // Signals.
  for (let i = 0; i < u.n; i++) {
    if ((u.signal[i] === 0) !== (u.signalTTL[i] === 0)) say(`signal ${u.signal[i]} with ttl ${u.signalTTL[i]} on node ${i}`);
    if (u.signal[i] === 0 && u.signalBy[i] !== 0) say(`author ${u.signalBy[i]} recorded for an empty signal on node ${i}`);
  }
  return bad;
}

export function expectSound(u: Universe, led?: Ledger, opt?: InvariantOptions): void {
  expect(violations(u, led, opt)).toEqual([]);
}

/** Steps `n` cycles, checking every invariant after every single one. */
export function stepChecked(u: Universe, n: number, led?: Ledger, opt?: InvariantOptions): void {
  for (let i = 0; i < n; i++) {
    const alive = u.orgs.length;
    const before = u.totals.instructions;
    u.step();
    const ran = u.totals.instructions - before;
    if (ran > alive * u.laws.stepBudget) throw new Error(`t=${u.tick}: ${ran} instructions ran for ${alive} organisms with a budget of ${u.laws.stepBudget}`);
    const bad = violations(u, led, opt);
    if (bad.length) throw new Error(bad.join('\n'));
  }
}

export const N = 0;
export const E = 1;
export const S = 2;
export const W = 3;

export interface LabOptions {
  size?: number;
  /** Instructions per cycle. 1 lets a test single-step a genome. */
  stepBudget?: number;
  /** Leave the default existence and thinking costs in place. */
  realCosts?: boolean;
  seed?: string;
}

/**
 * An empty, dark, frozen universe for placing hand-written genomes in:
 * no founders, no free energy on the nodes, no flux, no mutation, and (unless
 * `realCosts`) no upkeep and no cost of thinking, so that the only energy
 * that moves is the energy the instruction under test moves.
 */
export function lab(opt: LabOptions = {}): Universe {
  const u = Universe.create(cfg({ seed: opt.seed ?? 'lab', size: opt.size ?? 8, primordialCount: 0, mutationRate: 0, energyPerCell: 100 }));
  u.drainEnergy(0, 0, u.size);
  u.setLaw('fluxFraction', 0);
  if (!opt.realCosts) {
    u.setLaw('upkeepBase', 0);
    u.setLaw('senescence', 0);
    u.setLaw('computePerEnergy', 64);
  }
  if (opt.stepBudget !== undefined) u.setLaw('stepBudget', opt.stepBudget);
  if (u.cellEnergy() !== 0) throw new Error('lab is not dark');
  baseline.set(u, u.reservoir);
  return u;
}

const baseline = new WeakMap<Universe, number>();

/** Energy that has flowed into a lab's reservoir since the lab was built. */
export function dissipated(u: Universe): number {
  return u.reservoir - (baseline.get(u) ?? 0);
}

/** Places a hand-written organism facing a known direction. */
export function put(u: Universe, x: number, y: number, genome: number[], energy = 500, dir = E): Organism {
  const r = u.spawn(x, y, genome, energy);
  if (!r.ok || r.id === undefined) throw new Error(`spawn refused: ${r.reason}`);
  const o = u.byId.get(r.id)!;
  o.dir = dir;
  return o;
}

/** Puts free energy on exactly one node. */
export function feed(u: Universe, x: number, y: number, amount: number): void {
  const r = u.injectEnergy(x, y, 0, amount);
  if (!r.ok) throw new Error(`inject refused: ${r.reason}`);
}

/** Small deterministic generator for the tests' own choices (never the universe's). */
export function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) | 0;
    let t = s ^ (s >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    t ^= t >>> 15;
    return (t >>> 0) / 4294967296;
  };
}
