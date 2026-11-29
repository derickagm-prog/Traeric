import { RNG, hashBytes, hashString } from './rng';
import { ACT, NUM_OPS, OP, OP_NAMES, PRIMORDIAL_GENOME } from './opcodes';
import {
  DEFAULT_LAWS,
  type Discovery,
  type EventKind,
  type Laws,
  type Organism,
  type OrganismDetail,
  type Sample,
  type Snapshot,
  type Species,
  type SpeciesSummary,
  type Totals,
  type UEvent,
  type UniverseConfig,
} from './types';

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

const MAX_EVENTS = 4000;
const MAX_HISTORY = 1500;
const MAX_EXTINCT_SPECIES = 400;
const MAX_PULSES = 600;
const PRIMORDIAL_ENERGY = 200;
const MAX_ENERGY_PER_CELL = 10000;
/** No node may hold more than this, which keeps node energy far inside 32-bit range. */
const MAX_CELL_ENERGY = 1_000_000_000;
/** A species is "established" once this many of its members are alive at once. */
const ESTABLISHED = 10;

/** Kinds of visual pulse reported to the renderer. Not part of the simulated state. */
export const PULSE = { BIRTH: 0, SHARE: 1, ATTACK: 2, DEATH: 3, EMIT: 4 } as const;

export type DeathCause = 'starved' | 'killed' | 'smitten';

export interface InterventionResult {
  ok: boolean;
  reason?: string;
}

/** Ranges a creator may set each numeric law to. Guards the host's compute budget. */
export const LAW_LIMITS: Record<string, [number, number]> = {
  fluxFraction: [0, 0.2],
  packetSize: [1, 64],
  cellCap: [10, 2000],
  energyCap: [100, 20000],
  eatMax: [1, 500],
  upkeepBase: [0, 50],
  upkeepLenDiv: [1, 256],
  senescence: [0, 100000],
  computePerEnergy: [1, 64],
  stepBudget: [1, 64],
  moveCost: [0, 100],
  emitCost: [0, 100],
  shareCost: [0, 100],
  shareFraction: [0, 1],
  attackCost: [0, 200],
  attackSteal: [0, 2000],
  attackEfficiency: [0, 1],
  replBase: [0, 1000],
  replPerInstr: [0, 50],
  endowFraction: [0.05, 0.9],
  minEndow: [1, 1000],
  failCost: [0, 50],
  mutationRate: [0, 0.5],
  signalTTL: [1, 255],
  minGenome: [1, 16],
  maxGenome: [8, 256],
};

function emptyTotals(): Totals {
  return {
    founders: 0,
    spawned: 0,
    births: 0,
    deaths: 0,
    starved: 0,
    killed: 0,
    smitten: 0,
    dissipated: 0,
    instructions: 0,
    mutations: 0,
    creatorInjected: 0,
    creatorRemoved: 0,
    interventions: 0,
    acts: [0, 0, 0, 0, 0, 0],
  };
}

/**
 * A closed digital universe: a toroidal grid of nodes holding energy, and
 * organisms that are nothing but programs paying energy to keep running.
 *
 * Energy is an integer and is never created or destroyed by the laws. It only
 * circulates: reservoir -> nodes -> organisms -> reservoir. The only way the
 * total can change is a creator intervention, which is logged and counted.
 */
export class Universe {
  config!: UniverseConfig;
  laws!: Laws;
  tick = 0;
  rng!: RNG;
  size = 0;
  n = 0;
  initialEnergy = 0;
  memoryCapacity = 0;
  maxPopulation = 0;
  reservoir = 0;
  cells!: Int32Array;
  signal!: Uint8Array;
  signalTTL!: Uint8Array;
  /** Id of the organism that wrote each signal; -1 for the creator, 0 for none. */
  signalBy!: Int32Array;
  grid!: Array<Organism | null>;
  sources: number[] = [];
  orgs: Organism[] = [];
  byId = new Map<number, Organism>();
  nextId = 1;
  memUsed = 0;
  species = new Map<number, Species>();
  events: UEvent[] = [];
  eventSeq = 0;
  discoveries: Discovery[] = [];
  private discovered = new Set<string>();
  history: Sample[] = [];
  sampleEvery = 24;
  totals: Totals = emptyTotals();
  private interval = { births: 0, deaths: 0, acts: [0, 0, 0, 0, 0, 0] };
  popPeak = 0;
  branchedAt = -1;
  private disabled = new Uint8Array(NUM_OPS);
  private anyDead = false;
  private silent = false;
  /** Flat [kind, x1, y1, x2, y2] records for the renderer. */
  private pulses: number[] = [];
  /** Optional observer hook; must not change the universe. */
  onDeath: ((o: Organism, cause: DeathCause) => void) | null = null;

  private constructor() {}

  // ---------------------------------------------------------------- creation

  static create(config: UniverseConfig): Universe {
    const u = new Universe();
    u.config = { ...config };
    u.laws = { ...DEFAULT_LAWS, disabledOps: [], mutationRate: config.mutationRate };
    u.rng = new RNG(hashString(config.seed));
    u.size = Math.max(8, Math.min(256, Math.floor(config.size)));
    u.n = u.size * u.size;
    u.allocate();
    u.initialEnergy = Math.max(1, Math.min(MAX_ENERGY_PER_CELL, Math.floor(config.energyPerCell) || 1)) * u.n;
    u.memoryCapacity = config.memoryCapacity ?? u.n * 4;
    u.maxPopulation = Math.min(config.maxPopulation ?? u.n, u.n);
    u.reservoir = u.initialEnergy;

    const density = config.sourceDensity ?? 1 / 256;
    const sourceCount = Math.max(1, Math.round(u.n * density));
    const taken = new Set<number>();
    while (taken.size < Math.min(sourceCount, u.n)) taken.add(u.rng.int(u.n));
    u.sources = [...taken];

    u.event('origin', 'universe', 'Before everything, there was information', `A universe of ${u.n} nodes holding ${u.initialEnergy} units of energy came into being.`);

    const count = Math.max(0, Math.min(Math.floor(config.primordialCount), u.maxPopulation));
    for (let i = 0; i < count; i++) {
      let idx = -1;
      for (let tries = 0; tries < 50 && idx < 0; tries++) {
        const c = u.pickFluxCell();
        if (!u.grid[c]) idx = c;
      }
      if (idx < 0) continue;
      if (u.memUsed + PRIMORDIAL_GENOME.length > u.memoryCapacity) break;
      const energy = Math.min(PRIMORDIAL_ENERGY, u.reservoir);
      if (energy <= 0) break;
      u.reservoir -= energy;
      const o = u.makeOrganism(idx % u.size, Math.floor(idx / u.size), Uint8Array.from(PRIMORDIAL_GENOME), energy, null);
      u.place(o);
      u.totals.founders++;
    }
    if (u.totals.founders < count) {
      u.event('origin', 'universe', 'Not every primordial organism found room', `${u.totals.founders} of the ${count} requested organisms could be placed.`);
    }
    // First condensation: part of the free energy settles around the cores.
    u.distribute(Math.floor(u.reservoir * 0.3));
    return u;
  }

  private allocate(): void {
    this.cells = new Int32Array(this.n);
    this.signal = new Uint8Array(this.n);
    this.signalTTL = new Uint8Array(this.n);
    this.signalBy = new Int32Array(this.n);
    this.grid = new Array<Organism | null>(this.n).fill(null);
  }

  private makeOrganism(x: number, y: number, genome: Uint8Array, energy: number, parent: Organism | null): Organism {
    const id = this.nextId++;
    return {
      id,
      x,
      y,
      dir: this.rng.int(4),
      energy,
      age: 0,
      genome,
      ip: 0,
      r0: 0,
      r1: 0,
      mem: parent ? parent.mem.slice() : [0, 0, 0, 0],
      debt: 0,
      parentId: parent ? parent.id : 0,
      founderId: parent ? parent.founderId : id,
      generation: parent ? parent.generation + 1 : 0,
      speciesId: hashBytes(genome),
      birthTick: this.tick,
      offspring: 0,
      acts: [0, 0, 0, 0, 0, 0],
      energyEaten: 0,
      energyGiven: 0,
      energyReceived: 0,
      energyStolen: 0,
      energyLost: 0,
      kills: 0,
      signalsHeard: 0,
      creatorSignalsHeard: 0,
      ancestry: parent ? [parent.id, ...parent.ancestry].slice(0, 12) : [],
      recent: [],
      alive: true,
    };
  }

  /** Adds a living organism to the world and to its species. */
  private place(o: Organism, parentSpecies = 0): void {
    this.grid[o.y * this.size + o.x] = o;
    this.orgs.push(o);
    this.byId.set(o.id, o);
    this.memUsed += o.genome.length;
    let sp = this.species.get(o.speciesId);
    if (!sp) {
      sp = {
        id: o.speciesId,
        genome: Array.from(o.genome),
        parentSpecies,
        founderId: o.founderId,
        firstTick: this.tick,
        firstOrganism: o.id,
        count: 0,
        peak: 0,
        totalBorn: 0,
        extinctTick: -1,
        established: false,
      };
      this.species.set(sp.id, sp);
    }
    sp.count++;
    sp.totalBorn++;
    sp.extinctTick = -1;
    if (sp.count > sp.peak) sp.peak = sp.count;
    if (!sp.established && sp.count >= ESTABLISHED && sp.parentSpecies !== 0) {
      sp.established = true;
      this.event('species', 'universe', 'A new lineage took hold', `Species ${hex(sp.id)} (${sp.genome.length} instructions), descended from ${hex(sp.parentSpecies)}, reached ${ESTABLISHED} living members.`, o.id, sp.id);
    }
  }

  // -------------------------------------------------------------------- time

  /** Advances the universe by one cycle. */
  step(): void {
    this.tick++;
    const laws = this.laws;

    // Law of conservation: free energy condenses onto nodes; none is created.
    if (this.reservoir > 0 && laws.fluxFraction > 0) {
      this.distribute(Math.floor(this.reservoir * laws.fluxFraction));
    }

    // Signals fade.
    const ttl = this.signalTTL;
    for (let i = 0; i < this.n; i++) {
      if (ttl[i] !== 0 && --ttl[i] === 0) {
        this.signal[i] = 0;
        this.signalBy[i] = 0;
      }
    }

    const orgs = this.orgs;
    const count = orgs.length;
    if (count > 0) {
      const start = this.rng.int(count);
      for (let k = 0; k < count; k++) {
        const o = orgs[(start + k) % count];
        if (!o.alive) continue;
        o.age++;
        // Law of existence: staying alive costs energy every cycle.
        if (!this.pay(o, this.upkeepOf(o))) continue;
        this.run(o);
      }
    }

    if (this.anyDead) {
      this.orgs = this.orgs.filter((o) => o.alive);
      this.anyDead = false;
    }

    const pop = this.orgs.length;
    if (pop > this.popPeak) {
      for (const m of [100, 500, 1000, 2500, 5000, 10000]) {
        if (this.popPeak < m && pop >= m) {
          this.event('milestone', 'universe', `Population reached ${m}`, `${pop} organisms are alive at once for the first time.`);
        }
      }
      this.popPeak = pop;
    }
    if (pop === 0 && !this.silent && this.totals.founders + this.totals.spawned + this.totals.births > 0) {
      this.silent = true;
      this.event('collapse', 'universe', 'The universe fell silent', 'The last organism ceased to exist. Energy keeps circulating with nothing to use it.');
    }
    if (pop > 0) this.silent = false;

    if (this.tick % this.sampleEvery === 0) this.sample();
  }

  upkeepOf(o: Organism): number {
    const laws = this.laws;
    let u = laws.upkeepBase + Math.floor(o.genome.length / laws.upkeepLenDiv);
    if (laws.senescence > 0) u += Math.floor(o.age / laws.senescence);
    return u;
  }

  /** Condenses up to `amount` units of free energy onto nodes, in packets. */
  private distribute(amount: number): void {
    const p = this.laws.packetSize;
    const cap = this.laws.cellCap;
    let packets = Math.min(Math.floor(amount / p), 20000);
    while (packets-- > 0 && this.reservoir >= p) {
      const idx = this.pickFluxCell();
      if (this.cells[idx] + p <= cap) {
        this.cells[idx] += p;
        this.reservoir -= p;
      }
    }
  }

  /** Three packets in four land near a processing core; the rest anywhere. */
  private pickFluxCell(): number {
    const rng = this.rng;
    if (this.sources.length > 0 && rng.next() < 0.75) {
      const s = this.sources[rng.int(this.sources.length)];
      const r = 6;
      const dx = rng.int(r + 1) + rng.int(r + 1) - r;
      const dy = rng.int(r + 1) + rng.int(r + 1) - r;
      const x = this.wrap((s % this.size) + dx);
      const y = this.wrap(Math.floor(s / this.size) + dy);
      return y * this.size + x;
    }
    return rng.int(this.n);
  }

  private wrap(v: number): number {
    const s = this.size;
    return ((v % s) + s) % s;
  }

  /**
   * Law of energy: the organism pays `cost` into the reservoir.
   * Returns false if that exhausted it, in which case it has died.
   */
  private pay(o: Organism, cost: number): boolean {
    const p = cost < o.energy ? cost : o.energy;
    o.energy -= p;
    this.reservoir += p;
    this.totals.dissipated += p;
    if (o.energy <= 0) {
      this.die(o, 'starved');
      return false;
    }
    return true;
  }

  /** Law of mortality. Whatever energy the organism still held stays on its node. */
  private die(o: Organism, cause: DeathCause): void {
    if (!o.alive) return;
    o.alive = false;
    this.anyDead = true;
    const idx = o.y * this.size + o.x;
    this.cells[idx] += o.energy;
    o.energy = 0;
    this.grid[idx] = null;
    this.byId.delete(o.id);
    this.memUsed -= o.genome.length;
    this.totals.deaths++;
    this.totals[cause]++;
    this.interval.deaths++;
    this.pulse(PULSE.DEATH, o.x, o.y, o.x, o.y);
    const sp = this.species.get(o.speciesId);
    if (sp) {
      sp.count--;
      if (sp.count <= 0) {
        sp.count = 0;
        sp.extinctTick = this.tick;
        if (sp.established) {
          this.event('extinction', 'universe', 'A lineage went extinct', `Species ${hex(sp.id)} disappeared after ${this.tick - sp.firstTick} cycles. At its height it had ${sp.peak} members.`, undefined, sp.id);
        } else if (sp.parentSpecies !== 0) {
          this.species.delete(sp.id);
        }
      }
    }
    if (this.onDeath) this.onDeath(o, cause);
  }

  // ---------------------------------------------------------- virtual machine

  /**
   * Runs one organism for one cycle. Execution stops at the first physical
   * action or when the step budget is spent, so no genome can monopolise the
   * host however it is written.
   */
  private run(o: Organism): void {
    const laws = this.laws;
    const g = o.genome;
    const len = g.length;
    const size = this.size;
    let steps = laws.stepBudget;

    while (steps-- > 0) {
      let op = g[o.ip];
      o.ip = o.ip + 1 < len ? o.ip + 1 : 0;
      this.totals.instructions++;
      if (this.disabled[op]) op = OP.NOP;

      switch (op) {
        case OP.MOVE: {
          const nx = this.wrap(o.x + DX[o.dir]);
          const ny = this.wrap(o.y + DY[o.dir]);
          const ni = ny * size + nx;
          if (this.grid[ni]) {
            this.pay(o, laws.failCost);
            return;
          }
          if (!this.pay(o, laws.moveCost)) return;
          this.grid[o.y * size + o.x] = null;
          o.x = nx;
          o.y = ny;
          this.grid[ni] = o;
          this.act(o, ACT.MOVE);
          return;
        }
        case OP.EAT: {
          const idx = o.y * size + o.x;
          const take = Math.min(laws.eatMax, this.cells[idx], laws.energyCap - o.energy);
          if (take <= 0) {
            this.pay(o, laws.failCost);
            return;
          }
          this.cells[idx] -= take;
          o.energy += take;
          o.energyEaten += take;
          this.act(o, ACT.EAT);
          return;
        }
        case OP.SHARE: {
          const t = this.ahead(o);
          const amount = t ? Math.min(Math.floor(o.energy * laws.shareFraction), laws.energyCap - t.energy) : 0;
          if (!t || amount <= 0) {
            this.pay(o, laws.failCost);
            return;
          }
          if (!this.pay(o, laws.shareCost)) return;
          const give = Math.min(amount, o.energy - 1);
          if (give <= 0) return;
          o.energy -= give;
          t.energy += give;
          o.energyGiven += give;
          t.energyReceived += give;
          this.remember(o, 'gave', t.id);
          this.remember(t, 'received', o.id);
          this.act(o, ACT.SHARE);
          this.pulse(PULSE.SHARE, o.x, o.y, t.x, t.y);
          this.discover('cooperation', 'First transfer of energy', 'An organism gave part of its own energy to another.', o);
          if (this.kin(o, t)) this.discover('kin-cooperation', 'First cooperation between kin', 'An organism gave energy to a relative.', o);
          else this.discover('altruism', 'First gift to a stranger', 'An organism gave energy to an unrelated organism.', o);
          return;
        }
        case OP.ATTACK: {
          const t = this.ahead(o);
          if (!t) {
            this.pay(o, laws.failCost);
            return;
          }
          if (!this.pay(o, laws.attackCost)) return;
          const steal = Math.min(laws.attackSteal, t.energy);
          const gain = Math.max(0, Math.min(Math.floor(steal * laws.attackEfficiency), laws.energyCap - o.energy));
          t.energy -= steal;
          o.energy += gain;
          // What the attacker cannot absorb dissipates.
          this.reservoir += steal - gain;
          this.totals.dissipated += steal - gain;
          o.energyStolen += gain;
          t.energyLost += steal;
          this.remember(o, 'attacked', t.id);
          this.remember(t, 'attackedBy', o.id);
          this.pulse(PULSE.ATTACK, o.x, o.y, t.x, t.y);
          // An attack only counts as one if it took something.
          if (steal > 0) this.act(o, ACT.ATTACK);
          if (gain > 0) this.discover('predation', 'First predation', 'An organism took energy from another by force.', o);
          if (t.energy <= 0) {
            o.kills++;
            this.die(t, 'killed');
            this.discover('kill', 'First killing', 'An organism was destroyed by another.', o);
          }
          return;
        }
        case OP.REPLICATE: {
          this.replicate(o);
          return;
        }
        case OP.EMIT: {
          if (!this.pay(o, laws.emitCost)) return;
          const idx = o.y * size + o.x;
          this.signal[idx] = (((o.r0 % 255) + 255) % 255) + 1;
          this.signalTTL[idx] = laws.signalTTL;
          this.signalBy[idx] = o.id;
          this.act(o, ACT.EMIT);
          this.pulse(PULSE.EMIT, o.x, o.y, o.x, o.y);
          this.discover('signal', 'First signal written', 'An organism stored information in its environment.', o);
          return;
        }

        case OP.SENSE_HERE:
          o.r0 = this.cells[o.y * size + o.x];
          break;
        case OP.SENSE_AHEAD:
          o.r0 = this.cells[this.wrap(o.y + DY[o.dir]) * size + this.wrap(o.x + DX[o.dir])];
          break;
        case OP.SENSE_ORG: {
          const t = this.ahead(o);
          o.r0 = t ? (this.kin(o, t) ? 2 : 1) : 0;
          break;
        }
        case OP.SENSE_SIGNAL: {
          const idx = o.y * size + o.x;
          const v = this.signal[idx];
          o.r0 = v;
          if (v !== 0) {
            const by = this.signalBy[idx];
            if (by === -1) {
              o.creatorSignalsHeard++;
              this.discover('creator-heard', 'A message from outside was perceived', 'An organism read a signal written by the creator.', o);
            } else if (by !== o.id) {
              o.signalsHeard++;
              this.discover('communication', 'First communication', 'An organism read a signal written by a different organism.', o);
            }
          }
          break;
        }
        case OP.SENSE_SELF:
          o.r0 = o.energy;
          break;
        case OP.TURN_L:
          o.dir = (o.dir + 3) & 3;
          break;
        case OP.TURN_R:
          o.dir = (o.dir + 1) & 3;
          break;
        case OP.IF_Z:
          if (o.r0 !== 0) this.skip(o);
          break;
        case OP.IF_NZ:
          if (o.r0 === 0) this.skip(o);
          break;
        case OP.IF_GT:
          if (!(o.r0 > o.r1)) this.skip(o);
          break;
        case OP.RESTART:
          o.ip = 0;
          break;
        case OP.SWAP: {
          const t = o.r0;
          o.r0 = o.r1;
          o.r1 = t;
          break;
        }
        case OP.INC:
          o.r0 = (o.r0 + 1) | 0;
          break;
        case OP.DEC:
          o.r0 = (o.r0 - 1) | 0;
          break;
        case OP.ZERO:
          o.r0 = 0;
          break;
        case OP.ADD:
          o.r0 = (o.r0 + o.r1) | 0;
          break;
        case OP.STORE:
          o.mem[o.r1 & 3] = o.r0;
          break;
        case OP.LOAD: {
          const v = o.mem[o.r1 & 3];
          o.r0 = v;
          if (v !== 0) this.discover('memory', 'First use of memory', 'An organism recalled a value it, or an ancestor, had stored earlier.', o);
          break;
        }
        case OP.RAND:
          o.r0 = this.rng.int(2);
          break;
        case OP.LIT:
          o.r0 = g[o.ip];
          o.ip = o.ip + 1 < len ? o.ip + 1 : 0;
          break;
        default:
          break;
      }

      // Thinking is cheap but not free.
      if (++o.debt >= laws.computePerEnergy) {
        o.debt = 0;
        if (!this.pay(o, 1)) return;
      }
    }
  }

  /** Skips the next instruction, together with its operand if it has one. */
  private skip(o: Organism): void {
    const len = o.genome.length;
    const n = o.genome[o.ip] === OP.LIT ? 2 : 1;
    o.ip = (o.ip + n) % len;
  }

  private ahead(o: Organism): Organism | null {
    return this.grid[this.wrap(o.y + DY[o.dir]) * this.size + this.wrap(o.x + DX[o.dir])];
  }

  /** Law of perception: kinship is only what can be told from descent. */
  private kin(a: Organism, b: Organism): boolean {
    return (
      a.speciesId === b.speciesId ||
      a.parentId === b.id ||
      b.parentId === a.id ||
      (a.parentId !== 0 && a.parentId === b.parentId)
    );
  }

  private act(o: Organism, a: number): void {
    o.acts[a]++;
    this.totals.acts[a]++;
    this.interval.acts[a]++;
  }

  private remember(o: Organism, k: string, other: number): void {
    o.recent.push({ t: this.tick, k, other });
    if (o.recent.length > 8) o.recent.shift();
  }

  /** Law of reproduction, law of mutation. */
  private replicate(o: Organism): void {
    const laws = this.laws;
    const size = this.size;
    let target = -1;
    for (let k = 0; k < 4; k++) {
      const d = (o.dir + k) & 3;
      const ni = this.wrap(o.y + DY[d]) * size + this.wrap(o.x + DX[d]);
      if (!this.grid[ni]) {
        target = ni;
        break;
      }
    }
    const baseCost = laws.replBase + laws.replPerInstr * o.genome.length;
    if (
      target < 0 ||
      o.energy < baseCost + laws.minEndow * 2 ||
      this.orgs.length >= this.maxPopulation
    ) {
      this.pay(o, laws.failCost);
      return;
    }
    const { genome, mutations } = this.copyGenome(o.genome);
    if (this.memUsed + genome.length > this.memoryCapacity) {
      this.pay(o, laws.failCost);
      return;
    }
    const cost = laws.replBase + laws.replPerInstr * genome.length;
    if (o.energy < cost + laws.minEndow * 2) {
      this.pay(o, laws.failCost);
      return;
    }
    if (!this.pay(o, cost)) return;
    const endow = Math.max(laws.minEndow, Math.floor(o.energy * laws.endowFraction));
    o.energy -= endow;
    const child = this.makeOrganism(target % size, Math.floor(target / size), genome, endow, o);
    this.place(child, o.speciesId === child.speciesId ? (this.species.get(o.speciesId)?.parentSpecies ?? 0) : o.speciesId);
    o.offspring++;
    this.totals.births++;
    this.totals.mutations += mutations;
    this.interval.births++;
    this.remember(o, 'child', child.id);
    this.act(o, ACT.REPLICATE);
    this.pulse(PULSE.BIRTH, o.x, o.y, child.x, child.y);
    this.discover('replication', 'First self-replication', 'An organism copied its own instructions into a new organism.', o);
    if (mutations > 0) this.discover('mutation', 'First mutation', 'A copy differed from its parent.', child);
    for (const g of [10, 100, 1000, 10000]) {
      if (child.generation === g) this.discover(`generation-${g}`, `Generation ${g}`, `An unbroken line of ${g} ancestors now exists.`, child);
    }
    for (const l of [12, 24, 48, 96]) {
      if (genome.length >= l && o.genome.length < l) this.discover(`genome-${l}`, `A genome of ${l} instructions`, `Programs have grown to at least ${l} instructions.`, child);
    }
  }

  private copyGenome(src: Uint8Array): { genome: Uint8Array; mutations: number } {
    const rng = this.rng;
    const laws = this.laws;
    const mu = laws.mutationRate;
    if (mu <= 0) return { genome: src.slice(), mutations: 0 };
    let out: number[] | null = null;
    let mutations = 0;
    // Point mutations.
    for (let i = 0; i < src.length; i++) {
      if (rng.next() < mu) {
        if (!out) out = Array.from(src);
        // Always a different instruction, so a mutation is never silent.
        out[i] = (src[i] + 1 + rng.int(NUM_OPS - 1)) % NUM_OPS;
        mutations++;
      }
    }
    const structural = Math.min(0.5, mu * 4);
    // Insertion.
    if (rng.next() < structural && src.length < laws.maxGenome) {
      if (!out) out = Array.from(src);
      out.splice(rng.int(out.length + 1), 0, rng.int(NUM_OPS));
      mutations++;
    }
    // Deletion.
    if (rng.next() < structural) {
      if (!out) out = Array.from(src);
      if (out.length > laws.minGenome) {
        out.splice(rng.int(out.length), 1);
        mutations++;
      }
    }
    // Duplication of a segment.
    if (rng.next() < mu * 2) {
      if (!out) out = Array.from(src);
      const a = rng.int(out.length);
      const l = 1 + rng.int(Math.min(8, out.length - a));
      if (out.length + l <= laws.maxGenome) {
        out.splice(a + l, 0, ...out.slice(a, a + l));
        mutations++;
      }
    }
    if (!out) return { genome: src.slice(), mutations: 0 };
    // Structural changes can cancel each other out; an identical copy is not a mutant.
    let same = out.length === src.length;
    for (let i = 0; same && i < out.length; i++) same = out[i] === src[i];
    return { genome: Uint8Array.from(out), mutations: same ? 0 : mutations };
  }

  // ------------------------------------------------------------------ record

  private event(kind: EventKind, source: 'universe' | 'creator', title: string, detail: string, organismId?: number, speciesId?: number): void {
    this.events.push({ seq: ++this.eventSeq, tick: this.tick, kind, source, title, detail, organismId, speciesId });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  /** Records the first time something actually happened in this universe. */
  private discover(key: string, title: string, detail: string, o: Organism): void {
    if (this.discovered.has(key)) return;
    this.discovered.add(key);
    this.discoveries.push({ key, tick: this.tick, title, detail, organismId: o.id, speciesId: o.speciesId });
    this.event('discovery', 'universe', title, detail, o.id, o.speciesId);
  }

  private pulse(kind: number, x1: number, y1: number, x2: number, y2: number): void {
    if (this.pulses.length < MAX_PULSES * 5) this.pulses.push(kind, x1, y1, x2, y2);
  }

  drainPulses(): number[] {
    const p = this.pulses;
    this.pulses = [];
    return p;
  }

  cellEnergy(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.cells[i];
    return s;
  }

  organismEnergy(): number {
    let s = 0;
    for (const o of this.orgs) s += o.energy;
    return s;
  }

  /** Everything that exists. Must always equal `expectedEnergy()`. */
  totalEnergy(): number {
    return this.reservoir + this.cellEnergy() + this.organismEnergy();
  }

  expectedEnergy(): number {
    return this.initialEnergy + this.totals.creatorInjected - this.totals.creatorRemoved;
  }

  livingSpecies(): number {
    let c = 0;
    for (const sp of this.species.values()) if (sp.count > 0) c++;
    return c;
  }

  private sample(): void {
    const orgs = this.orgs;
    const pop = orgs.length;
    let lenSum = 0;
    let maxLen = 0;
    let genSum = 0;
    let minGen = pop ? Infinity : 0;
    let maxGen = 0;
    let eOrgs = 0;
    for (const o of orgs) {
      const l = o.genome.length;
      lenSum += l;
      if (l > maxLen) maxLen = l;
      genSum += o.generation;
      if (o.generation < minGen) minGen = o.generation;
      if (o.generation > maxGen) maxGen = o.generation;
      eOrgs += o.energy;
    }
    let species = 0;
    let shannon = 0;
    for (const sp of this.species.values()) {
      if (sp.count > 0) {
        species++;
        const p = sp.count / pop;
        shannon -= p * Math.log(p);
      }
    }
    const { communities, largest } = this.communities();
    const prev = this.history[this.history.length - 1];
    this.history.push({
      tick: this.tick,
      pop,
      species,
      shannon,
      meanLen: pop ? lenSum / pop : 0,
      maxLen,
      minGen,
      meanGen: pop ? genSum / pop : 0,
      maxGen,
      eReservoir: this.reservoir,
      eCells: this.cellEnergy(),
      eOrgs,
      memUsed: this.memUsed,
      communities,
      largestCommunity: largest,
      births: this.interval.births,
      deaths: this.interval.deaths,
      acts: this.interval.acts.slice(),
    });
    this.interval = { births: 0, deaths: 0, acts: [0, 0, 0, 0, 0, 0] };
    if (prev && prev.pop >= 50 && pop < prev.pop * 0.5) {
      this.event('collapse', 'universe', 'Mass die-off', `Population fell from ${prev.pop} to ${pop} in ${this.tick - prev.tick} cycles.`);
    }
    // Keep the whole history at decreasing resolution rather than forgetting the past.
    if (this.history.length > MAX_HISTORY) {
      this.history = this.history.filter((_, i) => i % 2 === 1);
      this.sampleEvery *= 2;
    }
    this.pruneSpecies();
  }

  /** Groups of organisms in contact with each other. */
  private communities(): { communities: number; largest: number } {
    const size = this.size;
    const seen = new Uint8Array(this.n);
    const stack: number[] = [];
    let communities = 0;
    let largest = 0;
    for (const o of this.orgs) {
      const start = o.y * size + o.x;
      if (seen[start]) continue;
      seen[start] = 1;
      stack.push(start);
      let members = 0;
      while (stack.length) {
        const i = stack.pop()!;
        members++;
        const x = i % size;
        const y = (i - x) / size;
        for (let d = 0; d < 4; d++) {
          const ni = this.wrap(y + DY[d]) * size + this.wrap(x + DX[d]);
          if (!seen[ni] && this.grid[ni]) {
            seen[ni] = 1;
            stack.push(ni);
          }
        }
      }
      if (members >= 4) communities++;
      if (members > largest) largest = members;
    }
    return { communities, largest };
  }

  private pruneSpecies(): void {
    const extinct: Species[] = [];
    for (const sp of this.species.values()) if (sp.count === 0) extinct.push(sp);
    if (extinct.length <= MAX_EXTINCT_SPECIES) return;
    extinct.sort((a, b) => a.peak - b.peak || a.extinctTick - b.extinctTick);
    for (let i = 0; i < extinct.length - MAX_EXTINCT_SPECIES; i++) this.species.delete(extinct[i].id);
  }

  // ------------------------------------------------------------- observation

  inspect(id: number): OrganismDetail | null {
    const o = this.byId.get(id);
    return o ? this.detailOf(o) : null;
  }

  detailOf(o: Organism): OrganismDetail {
    return {
      id: o.id,
      alive: o.alive,
      x: o.x,
      y: o.y,
      dir: o.dir,
      energy: o.energy,
      age: o.age,
      genome: Array.from(o.genome),
      ip: o.ip,
      r0: o.r0,
      r1: o.r1,
      mem: o.mem.slice(),
      parentId: o.parentId,
      founderId: o.founderId,
      generation: o.generation,
      speciesId: o.speciesId,
      speciesCount: this.species.get(o.speciesId)?.count ?? 0,
      birthTick: o.birthTick,
      offspring: o.offspring,
      acts: o.acts.slice(),
      energyEaten: o.energyEaten,
      energyGiven: o.energyGiven,
      energyReceived: o.energyReceived,
      energyStolen: o.energyStolen,
      energyLost: o.energyLost,
      kills: o.kills,
      signalsHeard: o.signalsHeard,
      creatorSignalsHeard: o.creatorSignalsHeard,
      ancestry: o.ancestry.slice(),
      recent: o.recent.slice(),
      upkeep: this.upkeepOf(o),
    };
  }

  organismAt(x: number, y: number): Organism | null {
    return this.grid[this.wrap(Math.floor(y)) * this.size + this.wrap(Math.floor(x))];
  }

  /** The most numerous living species, measured from their living members. */
  topSpecies(limit = 12): SpeciesSummary[] {
    const agg = new Map<number, { n: number; e: number; a: number; acts: number[] }>();
    for (const o of this.orgs) {
      let s = agg.get(o.speciesId);
      if (!s) {
        s = { n: 0, e: 0, a: 0, acts: [0, 0, 0, 0, 0, 0] };
        agg.set(o.speciesId, s);
      }
      s.n++;
      s.e += o.energy;
      s.a += o.age;
      for (let i = 0; i < 6; i++) s.acts[i] += o.acts[i];
    }
    const top = [...agg.entries()].sort((a, b) => b[1].n - a[1].n || a[0] - b[0]).slice(0, limit);
    return top.map(([id, s]) => {
      const sp = this.species.get(id)!;
      const total = s.acts.reduce((x, y) => x + y, 0) || 1;
      return {
        id,
        genome: sp.genome,
        count: s.n,
        peak: sp.peak,
        totalBorn: sp.totalBorn,
        firstTick: sp.firstTick,
        extinctTick: sp.extinctTick,
        parentSpecies: sp.parentSpecies,
        founderId: sp.founderId,
        meanEnergy: s.e / s.n,
        meanAge: s.a / s.n,
        acts: s.acts.map((v) => v / total),
      };
    });
  }

  // ----------------------------------------------------------- interventions

  private allowed(kind: 'message' | 'any'): InterventionResult {
    const level = this.config.interventionLevel;
    if (level === 'observer') return { ok: false, reason: 'This universe was created in strict observation mode.' };
    if (level === 'messages' && kind !== 'message') return { ok: false, reason: 'This universe only accepts messages from its creator.' };
    return { ok: true };
  }

  private intervention(title: string, detail: string, organismId?: number): void {
    this.totals.interventions++;
    this.event('intervention', 'creator', title, detail, organismId);
  }

  private static finite(...values: number[]): InterventionResult {
    for (const v of values) {
      if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, reason: 'That is not a valid number.' };
    }
    return { ok: true };
  }

  private disc(x: number, y: number, radius: number): number[] {
    const out: number[] = [];
    const r = Math.max(0, Math.min(Math.floor(radius), this.size));
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) out.push(this.wrap(Math.floor(y) + dy) * this.size + this.wrap(Math.floor(x) + dx));
      }
    }
    return [...new Set(out)];
  }

  /** Adds energy from outside the universe. The only way the total can rise. */
  injectEnergy(x: number, y: number, radius: number, amount: number): InterventionResult {
    const a = this.allowed('any');
    if (!a.ok) return a;
    const f = Universe.finite(x, y, radius, amount);
    if (!f.ok) return f;
    amount = Math.floor(Math.max(0, Math.min(amount, this.initialEnergy)));
    const cells = this.disc(x, y, radius);
    const each = Math.floor(amount / cells.length);
    if (each <= 0) return { ok: false, reason: 'Amount too small for that area.' };
    let added = 0;
    for (const c of cells) {
      const room = Math.max(0, Math.min(each, MAX_CELL_ENERGY - this.cells[c]));
      this.cells[c] += room;
      added += room;
    }
    if (added <= 0) return { ok: false, reason: 'Those nodes cannot hold any more energy.' };
    this.totals.creatorInjected += added;
    this.intervention('Energy introduced', `${added} units of energy were placed around (${Math.floor(x)}, ${Math.floor(y)}), radius ${Math.floor(radius)}.`);
    return { ok: true };
  }

  /** Removes all free energy from an area, taking it out of the universe. */
  drainEnergy(x: number, y: number, radius: number): InterventionResult {
    const a = this.allowed('any');
    if (!a.ok) return a;
    const f = Universe.finite(x, y, radius);
    if (!f.ok) return f;
    let removed = 0;
    for (const c of this.disc(x, y, radius)) {
      removed += this.cells[c];
      this.cells[c] = 0;
    }
    this.totals.creatorRemoved += removed;
    this.intervention('Energy removed', `${removed} units of energy were taken from around (${Math.floor(x)}, ${Math.floor(y)}), radius ${Math.floor(radius)}.`);
    return { ok: true };
  }

  spawn(x: number, y: number, genome: number[] | null, energy: number): InterventionResult & { id?: number } {
    const a = this.allowed('any');
    if (!a.ok) return a;
    const f = Universe.finite(x, y, energy, ...(genome ?? []));
    if (!f.ok) return f;
    const g = (genome && genome.length ? genome : PRIMORDIAL_GENOME).map((v) => ((Math.floor(v) % NUM_OPS) + NUM_OPS) % NUM_OPS);
    if (g.length < this.laws.minGenome || g.length > this.laws.maxGenome) return { ok: false, reason: `A genome must have ${this.laws.minGenome} to ${this.laws.maxGenome} instructions.` };
    if (this.orgs.length >= this.maxPopulation) return { ok: false, reason: 'The universe is at its population limit.' };
    if (this.memUsed + g.length > this.memoryCapacity) return { ok: false, reason: 'The universe has no memory left.' };
    x = this.wrap(Math.floor(x));
    y = this.wrap(Math.floor(y));
    if (this.grid[y * this.size + x]) return { ok: false, reason: 'That node is occupied.' };
    energy = Math.floor(Math.max(1, Math.min(energy, this.laws.energyCap)));
    const o = this.makeOrganism(x, y, Uint8Array.from(g), energy, null);
    this.place(o);
    this.totals.spawned++;
    this.totals.creatorInjected += energy;
    this.intervention('Organism created', `Organism #${o.id} (${g.length} instructions, ${energy} energy) was placed at (${x}, ${y}).`, o.id);
    return { ok: true, id: o.id };
  }

  smite(id: number): InterventionResult {
    const a = this.allowed('any');
    if (!a.ok) return a;
    const f = Universe.finite(id);
    if (!f.ok) return f;
    const o = this.byId.get(id);
    if (!o) return { ok: false, reason: 'That organism no longer exists.' };
    this.die(o, 'smitten');
    this.orgs = this.orgs.filter((x) => x.alive);
    this.anyDead = false;
    this.intervention('Organism eliminated', `Organism #${id} was removed by the creator. Its energy stayed on its node.`, id);
    return { ok: true };
  }

  /** Writes a signal the inhabitants may or may not ever read, let alone heed. */
  sendMessage(value: number, x: number, y: number, radius: number): InterventionResult {
    const a = this.allowed('message');
    if (!a.ok) return a;
    const f = Universe.finite(value, x, y, radius);
    if (!f.ok) return f;
    const v = Math.max(1, Math.min(255, Math.floor(value)));
    const cells = radius < 0 ? null : this.disc(x, y, radius);
    const write = (c: number) => {
      this.signal[c] = v;
      this.signalTTL[c] = 255;
      this.signalBy[c] = -1;
    };
    if (cells) cells.forEach(write);
    else for (let c = 0; c < this.n; c++) write(c);
    this.intervention('Message sent', cells ? `Signal ${v} was written on ${cells.length} nodes around (${Math.floor(x)}, ${Math.floor(y)}).` : `Signal ${v} was written on every node.`);
    return { ok: true };
  }

  /** Creates a fertile region by adding a processing core. */
  addSource(x: number, y: number): InterventionResult {
    const a = this.allowed('any');
    if (!a.ok) return a;
    const f = Universe.finite(x, y);
    if (!f.ok) return f;
    const idx = this.wrap(Math.floor(y)) * this.size + this.wrap(Math.floor(x));
    if (this.sources.includes(idx)) return { ok: false, reason: 'There is already a core there.' };
    if (this.sources.length >= 512) return { ok: false, reason: 'Too many cores.' };
    this.sources.push(idx);
    this.intervention('Region created', `A processing core was placed at (${idx % this.size}, ${Math.floor(idx / this.size)}); free energy will now condense around it.`);
    return { ok: true };
  }

  removeSource(x: number, y: number): InterventionResult {
    const a = this.allowed('any');
    if (!a.ok) return a;
    const f = Universe.finite(x, y);
    if (!f.ok) return f;
    if (this.sources.length === 0) return { ok: false, reason: 'There are no cores.' };
    let best = 0;
    let bestD = Infinity;
    this.sources.forEach((s, i) => {
      const dx = Math.abs((s % this.size) - x);
      const dy = Math.abs(Math.floor(s / this.size) - y);
      const d = Math.min(dx, this.size - dx) ** 2 + Math.min(dy, this.size - dy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    const s = this.sources.splice(best, 1)[0];
    this.intervention('Region extinguished', `The processing core at (${s % this.size}, ${Math.floor(s / this.size)}) was removed.`);
    return { ok: true };
  }

  setLaw(key: string, value: number): InterventionResult {
    const a = this.allowed('any');
    if (!a.ok) return a;
    const limits = Object.prototype.hasOwnProperty.call(LAW_LIMITS, key) ? LAW_LIMITS[key] : undefined;
    if (!limits || typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, reason: 'Unknown law.' };
    const laws = this.laws as unknown as Record<string, number>;
    const before = laws[key];
    let v = Math.max(limits[0], Math.min(limits[1], value));
    if (Number.isInteger(DEFAULT_LAWS[key as keyof Laws] as number) && key !== 'fluxFraction') v = Math.round(v);
    if (key === 'maxGenome') v = Math.max(v, this.laws.minGenome);
    if (key === 'minGenome') v = Math.min(v, this.laws.maxGenome);
    laws[key] = v;
    const note = key === 'maxGenome' || key === 'minGenome' ? ' Existing genomes keep their length; the limit applies to new copies.' : '';
    this.intervention('A universal law was changed', `${key}: ${before} → ${v}.${note}`);
    return { ok: true };
  }

  /** Forbids or permits an instruction. A forbidden instruction executes as NOP. */
  setOpEnabled(op: number, enabled: boolean): InterventionResult {
    const a = this.allowed('any');
    if (!a.ok) return a;
    if (!Number.isInteger(op) || op < 0 || op >= NUM_OPS) return { ok: false, reason: 'Unknown instruction.' };
    const set = new Set(this.laws.disabledOps);
    if (enabled) set.delete(op);
    else set.add(op);
    this.laws.disabledOps = [...set].sort((x, y) => x - y);
    this.syncDisabled();
    this.intervention(enabled ? 'A capability was permitted' : 'A capability was forbidden', `${OP_NAMES[op]} is now ${enabled ? 'available' : 'inert'} for every organism.`);
    return { ok: true };
  }

  private syncDisabled(): void {
    this.disabled.fill(0);
    for (const op of this.laws.disabledOps) this.disabled[op] = 1;
  }

  // ------------------------------------------------------------- persistence

  snapshot(): Snapshot {
    return {
      version: 1,
      config: { ...this.config },
      laws: { ...this.laws, disabledOps: this.laws.disabledOps.slice() },
      tick: this.tick,
      rng: this.rng.s,
      initialEnergy: this.initialEnergy,
      memoryCapacity: this.memoryCapacity,
      maxPopulation: this.maxPopulation,
      reservoir: this.reservoir,
      cells: Array.from(this.cells),
      signal: Array.from(this.signal),
      signalTTL: Array.from(this.signalTTL),
      signalBy: Array.from(this.signalBy),
      sources: this.sources.slice(),
      nextId: this.nextId,
      organisms: this.orgs.map((o) => ({
        ...o,
        genome: Array.from(o.genome),
        mem: o.mem.slice(),
        acts: o.acts.slice(),
        ancestry: o.ancestry.slice(),
        recent: o.recent.map((r) => ({ ...r })),
      })),
      species: [...this.species.values()].map((s) => ({ ...s, genome: s.genome.slice() })),
      events: this.events.map((e) => ({ ...e })),
      eventSeq: this.eventSeq,
      discoveries: this.discoveries.map((d) => ({ ...d })),
      history: this.history.map((h) => ({ ...h, acts: h.acts.slice() })),
      sampleEvery: this.sampleEvery,
      totals: { ...this.totals, acts: this.totals.acts.slice() },
      interval: { ...this.interval, acts: this.interval.acts.slice() },
      popPeak: this.popPeak,
      silent: this.silent,
      branchedAt: this.branchedAt,
    };
  }

  /** Rebuilds a universe exactly as it was. Continuing it reproduces the original future. */
  static restore(s: Snapshot): Universe {
    if (!s || s.version !== 1) throw new Error('Unsupported universe snapshot.');
    const u = new Universe();
    u.config = { ...s.config };
    u.laws = { ...DEFAULT_LAWS, ...s.laws, disabledOps: (s.laws.disabledOps ?? []).slice() };
    u.syncDisabled();
    u.tick = s.tick;
    u.rng = new RNG(s.rng);
    u.size = Math.round(Math.sqrt(s.cells.length));
    u.n = u.size * u.size;
    u.allocate();
    u.initialEnergy = s.initialEnergy;
    u.memoryCapacity = s.memoryCapacity;
    u.maxPopulation = s.maxPopulation;
    u.reservoir = s.reservoir;
    u.cells.set(s.cells);
    u.signal.set(s.signal);
    u.signalTTL.set(s.signalTTL);
    u.signalBy.set(s.signalBy);
    u.sources = s.sources.slice();
    u.nextId = s.nextId;
    for (const so of s.organisms) {
      const o: Organism = {
        ...so,
        genome: Uint8Array.from(so.genome),
        mem: so.mem.slice(),
        acts: so.acts.slice(),
        ancestry: so.ancestry.slice(),
        recent: so.recent.map((r) => ({ ...r })),
      };
      u.orgs.push(o);
      u.byId.set(o.id, o);
      u.grid[o.y * u.size + o.x] = o;
      u.memUsed += o.genome.length;
    }
    for (const sp of s.species) u.species.set(sp.id, { ...sp, genome: sp.genome.slice() });
    u.events = s.events.map((e) => ({ ...e }));
    u.eventSeq = s.eventSeq;
    u.discoveries = s.discoveries.map((d) => ({ ...d }));
    for (const d of u.discoveries) u.discovered.add(d.key);
    u.history = s.history.map((h) => ({ ...h, acts: h.acts.slice() }));
    u.sampleEvery = s.sampleEvery;
    u.totals = { ...emptyTotals(), ...s.totals, acts: s.totals.acts.slice() };
    u.interval = { ...s.interval, acts: s.interval.acts.slice() };
    u.popPeak = s.popPeak;
    u.silent = s.silent ?? false;
    u.branchedAt = s.branchedAt ?? -1;
    return u;
  }

  /**
   * An alternative universe: identical up to this moment, with a different
   * source of chance from here on.
   */
  static branch(s: Snapshot, newSeed: string): Universe {
    const u = Universe.restore(s);
    // Branching replaces chance itself, so a universe sworn to observation only refuses it.
    if (u.config.interventionLevel === 'observer') throw new Error('This universe was created in strict observation mode and cannot be branched.');
    u.rng = new RNG(hashString(`${newSeed}@${s.tick}`));
    u.config.seed = newSeed;
    u.branchedAt = s.tick;
    u.totals.interventions++;
    u.event('intervention', 'creator', 'An alternative universe branched off', `History is shared up to cycle ${s.tick}; from here chance follows the seed "${newSeed}".`);
    return u;
  }
}

export function hex(id: number): string {
  return (id >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}
