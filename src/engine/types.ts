export type InterventionLevel = 'observer' | 'messages' | 'full';

/** Initial conditions chosen by the creator. Immutable once the universe begins. */
export interface UniverseConfig {
  seed: string;
  /** Side of the toroidal grid of nodes. */
  size: number;
  /** Total energy of the closed system, expressed per node. */
  energyPerCell: number;
  primordialCount: number;
  /** Per-instruction copy error probability. */
  mutationRate: number;
  interventionLevel: InterventionLevel;
  /** Fraction of nodes that are processing cores, where free energy condenses. */
  sourceDensity?: number;
  /** Total genome instructions the universe can hold. Defaults to 4 per node. */
  memoryCapacity?: number;
  /** Hard ceiling on living organisms. */
  maxPopulation?: number;
}

/**
 * The universal laws. They apply to every organism without exception and can
 * only be changed by a logged creator intervention.
 */
export interface Laws {
  /** Fraction of the free-energy reservoir that condenses onto nodes each cycle. */
  fluxFraction: number;
  packetSize: number;
  /** A node stops receiving flux above this energy. */
  cellCap: number;
  /** Most energy an organism can hold. */
  energyCap: number;
  eatMax: number;
  /** Existence cost per cycle: upkeepBase + genomeLength / upkeepLenDiv + age / senescence. */
  upkeepBase: number;
  upkeepLenDiv: number;
  /** Cycles of age per extra unit of upkeep. 0 disables ageing. */
  senescence: number;
  /** Non-action instructions executed per unit of energy. */
  computePerEnergy: number;
  /** Most instructions an organism can run in one cycle. */
  stepBudget: number;
  moveCost: number;
  emitCost: number;
  shareCost: number;
  shareFraction: number;
  attackCost: number;
  attackSteal: number;
  /** Fraction of stolen energy the attacker keeps; the rest dissipates. */
  attackEfficiency: number;
  replBase: number;
  replPerInstr: number;
  /** Fraction of the parent's remaining energy given to the child. */
  endowFraction: number;
  minEndow: number;
  failCost: number;
  mutationRate: number;
  signalTTL: number;
  minGenome: number;
  maxGenome: number;
  /** Opcodes the creator has forbidden; they execute as NOP. */
  disabledOps: number[];
}

export interface Interaction {
  t: number;
  /** 'gave' | 'received' | 'attacked' | 'attackedBy' | 'child' */
  k: string;
  other: number;
}

export interface Organism {
  id: number;
  x: number;
  y: number;
  dir: number;
  energy: number;
  age: number;
  genome: Uint8Array;
  ip: number;
  r0: number;
  r1: number;
  mem: number[];
  debt: number;
  parentId: number;
  /** The primordial organism this one descends from. */
  founderId: number;
  generation: number;
  speciesId: number;
  birthTick: number;
  offspring: number;
  /** Successful physical actions, indexed by ACT. */
  acts: number[];
  energyEaten: number;
  energyGiven: number;
  energyReceived: number;
  energyStolen: number;
  energyLost: number;
  kills: number;
  signalsHeard: number;
  creatorSignalsHeard: number;
  /** Ids of the most recent ancestors, nearest first. */
  ancestry: number[];
  recent: Interaction[];
  alive: boolean;
}

export interface Species {
  id: number;
  genome: number[];
  parentSpecies: number;
  founderId: number;
  firstTick: number;
  firstOrganism: number;
  count: number;
  peak: number;
  totalBorn: number;
  extinctTick: number;
  established: boolean;
}

export type EventKind =
  | 'origin'
  | 'discovery'
  | 'species'
  | 'extinction'
  | 'milestone'
  | 'collapse'
  | 'intervention';

export interface UEvent {
  seq: number;
  tick: number;
  kind: EventKind;
  /** 'universe' for anything that arose from the laws, 'creator' for interventions. */
  source: 'universe' | 'creator';
  title: string;
  detail: string;
  organismId?: number;
  speciesId?: number;
}

export interface Discovery {
  key: string;
  tick: number;
  title: string;
  detail: string;
  organismId: number;
  speciesId: number;
}

export interface Sample {
  tick: number;
  pop: number;
  species: number;
  shannon: number;
  meanLen: number;
  maxLen: number;
  minGen: number;
  meanGen: number;
  maxGen: number;
  eReservoir: number;
  eCells: number;
  eOrgs: number;
  memUsed: number;
  communities: number;
  largestCommunity: number;
  /** Counts over the sampling interval. */
  births: number;
  deaths: number;
  acts: number[];
}

export interface Totals {
  /** Primordial organisms actually placed at the origin. */
  founders: number;
  /** Organisms placed later by the creator. */
  spawned: number;
  births: number;
  deaths: number;
  starved: number;
  killed: number;
  smitten: number;
  dissipated: number;
  instructions: number;
  mutations: number;
  creatorInjected: number;
  creatorRemoved: number;
  interventions: number;
  acts: number[];
}

export interface Snapshot {
  version: 1;
  config: UniverseConfig;
  laws: Laws;
  tick: number;
  rng: number;
  initialEnergy: number;
  memoryCapacity: number;
  maxPopulation: number;
  reservoir: number;
  cells: number[];
  signal: number[];
  signalTTL: number[];
  signalBy: number[];
  sources: number[];
  nextId: number;
  organisms: Array<Omit<Organism, 'genome'> & { genome: number[] }>;
  species: Species[];
  events: UEvent[];
  eventSeq: number;
  discoveries: Discovery[];
  history: Sample[];
  sampleEvery: number;
  totals: Totals;
  interval: { births: number; deaths: number; acts: number[] };
  popPeak: number;
  /** True while the universe has no living organism and has already recorded it. */
  silent?: boolean;
  /** Tick this universe branched from another one, or -1. */
  branchedAt: number;
}

export interface OrganismDetail {
  id: number;
  alive: boolean;
  x: number;
  y: number;
  dir: number;
  energy: number;
  age: number;
  genome: number[];
  ip: number;
  r0: number;
  r1: number;
  mem: number[];
  parentId: number;
  founderId: number;
  generation: number;
  speciesId: number;
  speciesCount: number;
  birthTick: number;
  offspring: number;
  acts: number[];
  energyEaten: number;
  energyGiven: number;
  energyReceived: number;
  energyStolen: number;
  energyLost: number;
  kills: number;
  signalsHeard: number;
  creatorSignalsHeard: number;
  ancestry: number[];
  recent: Interaction[];
  upkeep: number;
}

export interface SpeciesSummary {
  id: number;
  genome: number[];
  count: number;
  peak: number;
  totalBorn: number;
  firstTick: number;
  extinctTick: number;
  parentSpecies: number;
  founderId: number;
  meanEnergy: number;
  meanAge: number;
  /** Share of each physical action among this species' living members. */
  acts: number[];
}

export const DEFAULT_LAWS: Laws = {
  fluxFraction: 0.01,
  packetSize: 8,
  cellCap: 250,
  energyCap: 2000,
  eatMax: 30,
  upkeepBase: 1,
  upkeepLenDiv: 16,
  senescence: 512,
  computePerEnergy: 4,
  stepBudget: 12,
  moveCost: 3,
  emitCost: 2,
  shareCost: 1,
  shareFraction: 0.25,
  attackCost: 8,
  attackSteal: 40,
  attackEfficiency: 0.5,
  replBase: 10,
  replPerInstr: 2,
  endowFraction: 0.4,
  minEndow: 20,
  failCost: 1,
  mutationRate: 0.01,
  signalTTL: 60,
  minGenome: 2,
  maxGenome: 96,
  disabledOps: [],
};

export const DEFAULT_CONFIG: UniverseConfig = {
  seed: 'genesis',
  size: 64,
  energyPerCell: 150,
  primordialCount: 10,
  mutationRate: 0.01,
  interventionLevel: 'full',
};

/** Cycles in a digital day and days in a digital year. One cycle is one digital hour. */
export const TICKS_PER_DAY = 24;
export const DAYS_PER_YEAR = 365;
export const TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_YEAR;
