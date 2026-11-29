/**
 * Claim 6: the laws are real. Mutation off means no mutation; a forbidden
 * instruction is inert; intervention levels are enforced; laws are clamped;
 * a universe without flux starves; organisms without energy cease to exist.
 */
import { describe, expect, it } from 'vitest';
import { ACT, DEFAULT_LAWS, LAW_LIMITS, NUM_OPS, OP, PRIMORDIAL_GENOME, Universe, type DeathCause, type Organism } from '../src/engine';
import { E, cfg, dissipated, expectSound, feed, json, lab, ledger, put, stepChecked } from './helpers';

const L = DEFAULT_LAWS;

describe('law of mutation', () => {
  it('with mutation rate 0 every descendant carries the primordial genome, forever', () => {
    for (const seed of ['m0-a', 'm0-b', 'm0-c']) {
      const u = Universe.create(cfg({ seed, mutationRate: 0 }));
      const led = ledger(u);
      const primordial = PRIMORDIAL_GENOME.join();
      for (let i = 0; i < 3000; i++) {
        u.step();
        if (i % 50 === 0) for (const o of u.orgs) expect(Array.from(o.genome).join()).toBe(primordial);
      }
      expect(u.totals.births).toBeGreaterThan(1000);
      expect(u.totals.mutations).toBe(0);
      expect(u.species.size).toBe(1);
      expect(u.livingSpecies()).toBe(1);
      expect([...u.species.values()][0].genome).toEqual(PRIMORDIAL_GENOME);
      const maxGeneration = Math.max(...u.orgs.map((o) => o.generation));
      expect(maxGeneration).toBeGreaterThan(5);
      expectSound(u, led);
    }
  });

  it('switching mutation off mid-history freezes the set of genomes', () => {
    const u = Universe.create(cfg({ seed: 'freeze', mutationRate: 0.05 }));
    for (let i = 0; i < 1000; i++) u.step();
    u.setLaw('mutationRate', 0);
    const known = new Set(u.orgs.map((o) => o.speciesId));
    const mutations = u.totals.mutations;
    const births = u.totals.births;
    for (let i = 0; i < 1000; i++) u.step();
    expect(u.totals.births).toBeGreaterThan(births + 100);
    expect(u.totals.mutations).toBe(mutations);
    for (const o of u.orgs) expect(known.has(o.speciesId)).toBe(true);
  });

  it('with mutation on, copies do differ, and only within the permitted genome lengths', () => {
    const u = Universe.create(cfg({ seed: 'mut', mutationRate: 0.5 }));
    let shortest = Infinity;
    let longest = 0;
    u.onDeath = (o) => {
      shortest = Math.min(shortest, o.genome.length);
      longest = Math.max(longest, o.genome.length);
    };
    stepChecked(u, 1500, ledger(u));
    expect(u.totals.mutations).toBeGreaterThan(1000);
    expect(shortest).toBeGreaterThanOrEqual(L.minGenome);
    expect(longest).toBeLessThanOrEqual(L.maxGenome);
    expect(longest).toBeGreaterThan(PRIMORDIAL_GENOME.length);
  });
});

describe('forbidden instructions', () => {
  it('every instruction, once forbidden, behaves exactly like NOP', () => {
    for (let op = 0; op < NUM_OPS; op++) {
      const build = (genome: number[]) => {
        const u = lab({ seed: 'inert' });
        feed(u, 2, 2, 90);
        feed(u, 3, 2, 60);
        u.sendMessage(33, 2, 2, 0);
        const o = put(u, 2, 2, genome, 500, E);
        put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 300, E);
        o.r0 = 3;
        o.r1 = 5;
        o.mem = [4, 5, 6, 7];
        return { u, o };
      };
      const a = build([op, OP.NOP, OP.NOP]);
      expect(a.u.setOpEnabled(op, false).ok).toBe(true);
      const b = build([OP.NOP, OP.NOP, OP.NOP]);
      a.u.step();
      b.u.step();
      const view = (x: { u: Universe; o: Organism }) => {
        const d = x.u.detailOf(x.o);
        return JSON.stringify([d.x, d.y, d.dir, d.energy, d.ip, d.r0, d.r1, d.mem, d.acts, x.u.orgs.map((o) => o.energy), Array.from(x.u.cells), Array.from(x.u.signal), x.u.totals.instructions, x.u.totals.acts, dissipated(x.u), x.u.discoveries.length]);
      };
      expect(view(a), OP_NAME(op)).toBe(view(b));
    }
  });

  it('a forbidden action stops happening in a living universe and resumes when permitted again', () => {
    const u = Universe.create(cfg({ seed: 'ban', size: 24, mutationRate: 0.05 }));
    const led = ledger(u);
    for (let i = 0; i < 2000; i++) u.step();
    expect(u.totals.acts[ACT.ATTACK]).toBeGreaterThan(0);
    expect(u.totals.acts[ACT.REPLICATE]).toBeGreaterThan(0);

    for (const op of [OP.ATTACK, OP.REPLICATE, OP.SHARE, OP.EMIT, OP.MOVE]) u.setOpEnabled(op, false);
    const frozen = u.totals.acts.slice();
    const killed = u.totals.killed;
    const births = u.totals.births;
    stepChecked(u, 100, led);
    expect(u.totals.acts[ACT.ATTACK]).toBe(frozen[ACT.ATTACK]);
    expect(u.totals.acts[ACT.REPLICATE]).toBe(frozen[ACT.REPLICATE]);
    expect(u.totals.acts[ACT.SHARE]).toBe(frozen[ACT.SHARE]);
    expect(u.totals.acts[ACT.EMIT]).toBe(frozen[ACT.EMIT]);
    expect(u.totals.acts[ACT.MOVE]).toBe(frozen[ACT.MOVE]);
    expect(u.totals.killed).toBe(killed);
    expect(u.totals.births).toBe(births);
    expect(u.totals.acts[ACT.EAT]).toBeGreaterThan(frozen[ACT.EAT]);

    for (const op of [OP.ATTACK, OP.REPLICATE, OP.SHARE, OP.EMIT, OP.MOVE]) u.setOpEnabled(op, true);
    expect(u.laws.disabledOps).toEqual([]);
    stepChecked(u, 300, led);
    expect(u.totals.births).toBeGreaterThan(births);
    expect(u.totals.acts[ACT.MOVE]).toBeGreaterThan(frozen[ACT.MOVE]);
  });

  it('with every instruction forbidden nothing can act, and everything starves', () => {
    const u = Universe.create(cfg({ seed: 'mute', mutationRate: 0.05 }));
    const led = ledger(u);
    for (let i = 0; i < 500; i++) u.step();
    expect(u.orgs.length).toBeGreaterThan(10);
    for (let op = 0; op < NUM_OPS; op++) u.setOpEnabled(op, false);
    const acts = u.totals.acts.slice();
    let guard = 0;
    while (u.orgs.length > 0 && guard++ < 5000) stepChecked(u, 1, led);
    expect(u.orgs.length).toBe(0);
    expect(u.totals.acts).toEqual(acts);
  });

  it('refuses instruction numbers that do not exist', () => {
    const u = lab();
    const before = json(u);
    for (const op of [-1, NUM_OPS, 1.5, NaN, Infinity]) expect(u.setOpEnabled(op, false).ok).toBe(false);
    expect(json(u)).toBe(before);
  });
});

function OP_NAME(op: number): string {
  return Object.entries(OP).find(([, v]) => v === op)![0];
}

describe('intervention levels', () => {
  const attempts = (u: Universe): Array<[string, () => { ok: boolean; reason?: string }]> => [
    ['injectEnergy', () => u.injectEnergy(3, 3, 2, 5000)],
    ['drainEnergy', () => u.drainEnergy(3, 3, 5)],
    ['spawn', () => u.spawn(0, 0, null, 500)],
    ['spawn (custom)', () => u.spawn(1, 0, [OP.ATTACK, OP.MOVE], 500)],
    ['smite', () => u.smite(u.orgs[0].id)],
    ['addSource', () => u.addSource(5, 5)],
    ['removeSource', () => u.removeSource(5, 5)],
    ['setLaw', () => u.setLaw('eatMax', 100)],
    ['setLaw (mutation)', () => u.setLaw('mutationRate', 0.3)],
    ['setOpEnabled', () => u.setOpEnabled(OP.ATTACK, false)],
  ];

  it("'observer' refuses every intervention and is left untouched by the attempts", () => {
    const u = Universe.create(cfg({ seed: 'hands-off', interventionLevel: 'observer', mutationRate: 0.03 }));
    for (let i = 0; i < 200; i++) u.step();
    const before = json(u);
    for (const [name, attempt] of [...attempts(u), ['sendMessage', () => u.sendMessage(5, 3, 3, 2)] as [string, () => { ok: boolean; reason?: string }]]) {
      const r = attempt();
      expect(r.ok, name).toBe(false);
      expect(r.reason, name).toBeTruthy();
    }
    expect(u.sendMessage(5, 0, 0, -1).ok).toBe(false);
    expect(json(u)).toBe(before);
    expect(u.totals.interventions).toBe(0);

    // And the future is the one an untouched twin has.
    const twin = Universe.create(cfg({ seed: 'hands-off', interventionLevel: 'observer', mutationRate: 0.03 }));
    for (let i = 0; i < 400; i++) twin.step();
    for (let i = 0; i < 200; i++) u.step();
    expect(json(u)).toBe(json(twin));
  });

  it("'messages' allows messages and nothing else", () => {
    const u = Universe.create(cfg({ seed: 'whisper', interventionLevel: 'messages', mutationRate: 0.03 }));
    for (let i = 0; i < 200; i++) u.step();
    const before = json(u);
    for (const [name, attempt] of attempts(u)) expect(attempt().ok, name).toBe(false);
    expect(json(u)).toBe(before);

    const energy = u.totalEnergy();
    expect(u.sendMessage(5, 3, 3, 2).ok).toBe(true);
    expect(u.sendMessage(6, 0, 0, -1).ok).toBe(true);
    expect(u.totals.interventions).toBe(2);
    expect(Array.from(u.signal).every((v) => v === 6)).toBe(true);
    expect(Array.from(u.signalBy).every((v) => v === -1)).toBe(true);
    expect(u.totalEnergy()).toBe(energy);
    // Apart from the signal layer and the log, nothing changed.
    const strip = (s: string) => {
      const o = JSON.parse(s);
      return JSON.stringify({ ...o, signal: 0, signalTTL: 0, signalBy: 0, events: 0, eventSeq: 0, totals: { ...o.totals, interventions: 0 } });
    };
    expect(strip(json(u))).toBe(strip(before));
    stepChecked(u, 100, undefined);
  });

  it("'full' allows all of them", () => {
    const u = Universe.create(cfg({ seed: 'meddler', interventionLevel: 'full', primordialCount: 3 }));
    u.drainEnergy(0, 0, 0);
    u.drainEnergy(1, 0, 0);
    let free = 0;
    while (u.grid[free] || u.grid[free + 1]) free++;
    const tries = attempts(u);
    tries[2][1] = () => u.spawn(free, 0, null, 500);
    tries[3][1] = () => u.spawn(free + 1, 0, [OP.ATTACK, OP.MOVE], 500);
    for (const [name, attempt] of tries) expect(attempt().ok, name).toBe(true);
    expect(u.sendMessage(5, 3, 3, 2).ok).toBe(true);
    expect(u.totals.interventions).toBe(tries.length + 3);
    expectSound(u);
  });

  it('messages are clamped to 1..255 and can be read by an organism', () => {
    const u = lab({ stepBudget: 1 });
    u.sendMessage(100000, 2, 2, 0);
    expect(u.signal[2 * 8 + 2]).toBe(255);
    u.sendMessage(-4, 2, 2, 0);
    expect(u.signal[2 * 8 + 2]).toBe(1);
    u.sendMessage(7.9, 2, 2, 0);
    expect(u.signal[2 * 8 + 2]).toBe(7);
    const o = put(u, 2, 2, [OP.SENSE_SIGNAL, OP.NOP], 100, E);
    u.step();
    expect(o.r0).toBe(7);
  });
});

describe('setLaw', () => {
  it('clamps every law to LAW_LIMITS', () => {
    const u = lab();
    const laws = u.laws as unknown as Record<string, number>;
    for (const [key, [lo, hi]] of Object.entries(LAW_LIMITS)) {
      expect(u.setLaw(key, hi + 1e9).ok, key).toBe(true);
      expect(laws[key], key).toBe(hi);
      expect(u.setLaw(key, lo - 1e9).ok, key).toBe(true);
      // minGenome/maxGenome are additionally kept consistent with each other.
      expect(laws[key], key).toBe(key === 'maxGenome' ? Math.max(lo, u.laws.minGenome) : lo);
      expect(u.setLaw(key, (lo + hi) / 2).ok, key).toBe(true);
      expect(laws[key]).toBeGreaterThanOrEqual(lo);
      expect(laws[key]).toBeLessThanOrEqual(hi);
    }
  });

  it('covers every numeric law, so none can be set outside a limit', () => {
    const numeric = Object.entries(DEFAULT_LAWS).filter(([, v]) => typeof v === 'number').map(([k]) => k).sort();
    expect(Object.keys(LAW_LIMITS).sort()).toEqual(numeric);
    for (const [key, [lo, hi]] of Object.entries(LAW_LIMITS)) {
      const d = (DEFAULT_LAWS as unknown as Record<string, number>)[key];
      expect(d, key).toBeGreaterThanOrEqual(lo);
      expect(d, key).toBeLessThanOrEqual(hi);
    }
  });

  it('keeps integer laws integer, so energy stays integer', () => {
    const u = lab();
    const laws = u.laws as unknown as Record<string, number>;
    for (const key of Object.keys(LAW_LIMITS)) {
      const isFraction = !Number.isInteger((DEFAULT_LAWS as unknown as Record<string, number>)[key]);
      const [lo, hi] = LAW_LIMITS[key];
      u.setLaw(key, lo + (hi - lo) * 0.3137);
      if (!isFraction) expect(Number.isInteger(laws[key]), key).toBe(true);
    }
    // The only fractional laws are rates and fractions, which are always floored where they meet energy.
    const fractional = Object.keys(LAW_LIMITS).filter((k) => !Number.isInteger((DEFAULT_LAWS as unknown as Record<string, number>)[k]));
    expect(fractional.sort()).toEqual(['attackEfficiency', 'endowFraction', 'fluxFraction', 'mutationRate', 'shareFraction']);
  });

  it('rejects unknown laws and values that are not finite numbers, changing nothing', () => {
    const u = lab();
    const before = json(u);
    expect(u.setLaw('gravity', 1).ok).toBe(false);
    expect(u.setLaw('disabledOps', 1).ok).toBe(false);
    expect(u.setLaw('eatMax', NaN).ok).toBe(false);
    expect(u.setLaw('eatMax', Infinity).ok).toBe(false);
    expect(u.setLaw('eatMax', '50' as unknown as number).ok).toBe(false);
    expect(json(u)).toBe(before);
  });

  it('keeps minGenome <= maxGenome whichever is moved', () => {
    const u = lab();
    u.setLaw('minGenome', 16);
    u.setLaw('maxGenome', 8);
    expect(u.laws.maxGenome).toBeGreaterThanOrEqual(u.laws.minGenome);
    const v = lab();
    v.setLaw('maxGenome', 8);
    v.setLaw('minGenome', 16);
    expect(v.laws.maxGenome).toBeGreaterThanOrEqual(v.laws.minGenome);
  });

  it('a changed law takes effect on the next cycle', () => {
    const u = lab();
    u.setLaw('moveCost', 50);
    const o = put(u, 2, 2, [OP.MOVE, OP.MOVE], 500, E);
    u.step();
    expect(o.energy).toBe(450);
    u.setLaw('eatMax', 200);
    u.setLaw('cellCap', 2000);
    feed(u, 4, 2, 300);
    const eater = put(u, 4, 2, [OP.EAT, OP.EAT], 100, E);
    u.step();
    expect(eater.energy).toBe(300);
  });
});

describe('law of energy and law of mortality', () => {
  it('zero flux starves the universe: the population falls to nothing and stays there', () => {
    for (const seed of ['dark-a', 'dark-b', 'dark-c']) {
      const u = Universe.create(cfg({ seed, mutationRate: 0.02 }));
      const led = ledger(u);
      u.setLaw('fluxFraction', 0);
      let guard = 0;
      while (u.orgs.length > 0 && guard++ < 20000) stepChecked(u, 1, led);
      expect(u.orgs.length).toBe(0);
      expect(u.memUsed).toBe(0);
      expect(u.livingSpecies()).toBe(0);
      expect(u.totals.deaths).toBe(led.founders + u.totals.births);
      expect(u.events.some((e) => e.kind === 'collapse' && e.title === 'The universe fell silent')).toBe(true);
      const cells = u.cellEnergy();
      const reservoir = u.reservoir;
      stepChecked(u, 200, led);
      // Without flux nothing moves any more: no energy condenses.
      expect(u.cellEnergy()).toBe(cells);
      expect(u.reservoir).toBe(reservoir);
    }
  });

  it('the same universes with flux do not die out (the starvation is caused by the law, not by chance)', () => {
    for (const seed of ['dark-a', 'dark-b', 'dark-c']) {
      const u = Universe.create(cfg({ seed, mutationRate: 0.02 }));
      for (let i = 0; i < 2000; i++) u.step();
      expect(u.orgs.length).toBeGreaterThan(10);
    }
  });

  it('an organism whose energy runs out ceases to exist before it can act, and its memory is freed', () => {
    const u = lab({ realCosts: true });
    const led = { founders: 0, spawns: 1 };
    feed(u, 2, 2, 200);
    const o = put(u, 2, 2, [OP.EAT, OP.EAT, OP.EAT, OP.EAT], L.upkeepBase, E);
    const deaths: Array<[number, DeathCause, number]> = [];
    u.onDeath = (dead, cause) => deaths.push([dead.id, cause, dead.energy]);
    expect(u.memUsed).toBe(4);
    u.step();
    expect(o.alive).toBe(false);
    expect(deaths).toEqual([[o.id, 'starved', 0]]);
    expect(u.totals.instructions).toBe(0);
    expect(u.cells[2 * 8 + 2]).toBe(200);
    expect(u.orgs.length).toBe(0);
    expect(u.memUsed).toBe(0);
    expect(u.grid[2 * 8 + 2]).toBeNull();
    expect(u.byId.size).toBe(0);
    expect(u.inspect(o.id)).toBeNull();
    expect(dissipated(u)).toBe(L.upkeepBase);
    expectSound(u, led);
    // The node is free again: something else can exist there.
    expect(u.spawn(2, 2, null, 100).ok).toBe(true);
  });

  it('upkeep is upkeepBase + floor(length / upkeepLenDiv) + floor(age / senescence), charged every cycle', () => {
    const u = lab({ realCosts: true });
    u.setLaw('computePerEnergy', 64);
    u.setLaw('stepBudget', 1);
    u.setLaw('senescence', 10);
    const small = put(u, 1, 1, new Array(15).fill(OP.NOP), 1000, E);
    const large = put(u, 3, 3, new Array(33).fill(OP.NOP), 1000, E);
    let expectSmall = 1000;
    let expectLarge = 1000;
    for (let age = 1; age <= 35; age++) {
      u.step();
      expectSmall -= 1 + 0 + Math.floor(age / 10);
      expectLarge -= 1 + 2 + Math.floor(age / 10);
      expect(small.energy).toBe(expectSmall);
      expect(large.energy).toBe(expectLarge);
      expect(u.upkeepOf(small)).toBe(1 + Math.floor(age / 10));
    }
  });

  it('ageing is fatal even with unlimited food, and is not when senescence is 0', () => {
    const run = (senescence: number) => {
      const u = lab({ realCosts: true });
      u.setLaw('senescence', senescence);
      u.setLaw('cellCap', 2000);
      const o = put(u, 2, 2, [OP.EAT, OP.EAT], 500, E);
      let cycles = 0;
      while (o.alive && cycles < 3000) {
        if (u.cells[2 * 8 + 2] < 500) feed(u, 2, 2, 1000);
        u.step();
        cycles++;
      }
      expectSound(u);
      return { alive: o.alive, cycles };
    };
    const mortal = run(16);
    expect(mortal.alive).toBe(false);
    // Upkeep overtakes the 30 per cycle it can eat at age ~ 16 * 29; the reserve of 2000 lasts a little longer.
    expect(mortal.cycles).toBeGreaterThan(16 * 29);
    expect(mortal.cycles).toBeLessThan(1200);
    expect(run(0).alive).toBe(true);
  });

  it('every death in a living universe is a real one: energy 0, off the grid, counted once under one cause', () => {
    const u = Universe.create(cfg({ seed: 'deaths', size: 24, mutationRate: 0.05 }));
    const led = ledger(u);
    const causes: Record<string, number> = { starved: 0, killed: 0, smitten: 0 };
    const dead = new Set<number>();
    u.onDeath = (o, cause) => {
      causes[cause]++;
      expect(dead.has(o.id)).toBe(false);
      dead.add(o.id);
      expect(o.alive).toBe(false);
      expect(o.energy).toBe(0);
      expect(u.byId.has(o.id)).toBe(false);
      expect(u.grid[o.y * u.size + o.x]).toBeNull();
    };
    for (let i = 0; i < 1500; i++) {
      u.step();
      if (i === 700) u.smite(u.orgs[0].id);
    }
    expect(causes.starved).toBe(u.totals.starved);
    expect(causes.killed).toBe(u.totals.killed);
    expect(causes.smitten).toBe(1);
    expect(dead.size).toBe(u.totals.deaths);
    expect(u.totals.killed).toBeGreaterThan(0);
    for (const o of u.orgs) expect(dead.has(o.id)).toBe(false);
    expectSound(u, led);
  });

  it('energy really circulates: reservoir -> nodes -> organisms -> reservoir', () => {
    const u = Universe.create(cfg({ seed: 'cycle', mutationRate: 0.01 }));
    const start = { reservoir: u.reservoir, cells: u.cellEnergy(), orgs: u.organismEnergy() };
    expect(start.reservoir + start.cells + start.orgs).toBe(u.initialEnergy);
    expect(u.initialEnergy).toBe(150 * 16 * 16);
    for (let i = 0; i < 1000; i++) u.step();
    expect(u.totals.dissipated).toBeGreaterThan(u.initialEnergy); // more than the whole universe has passed through organisms
    expect(u.totals.acts[ACT.EAT]).toBeGreaterThan(0);
    expect(u.totalEnergy()).toBe(u.initialEnergy);
  });
});
