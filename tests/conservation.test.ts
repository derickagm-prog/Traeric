/**
 * Claims 1 and 4: energy is conserved exactly, every cycle, under every law,
 * and the universe's bookkeeping always matches its raw state.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ACT, LAW_LIMITS, NUM_OPS, OP, PRIMORDIAL_GENOME, Universe, type Snapshot } from '../src/engine';
import { cfg, expectSound, ledger, prng, stepChecked, violations } from './helpers';

/** A small universe old enough to contain attackers, sharers and signallers. */
let evolved: Snapshot;
let evolvedFounders = 0;

beforeAll(() => {
  const u = Universe.create(cfg({ seed: 'evolved', size: 24, mutationRate: 0.05, primordialCount: 12 }));
  evolvedFounders = u.orgs.length;
  for (let i = 0; i < 2500; i++) u.step();
  evolved = JSON.parse(JSON.stringify(u.snapshot()));
});

function resume(): { u: Universe; led: { founders: number; spawns: number } } {
  const u = Universe.restore(evolved);
  return { u, led: { founders: evolvedFounders, spawns: 0 } };
}

describe('conservation and bookkeeping, checked after every cycle', () => {
  it('the test universe really exercises attacks, kills, sharing, signals, deaths and births', () => {
    const { u } = resume();
    expect(u.totals.acts[ACT.ATTACK]).toBeGreaterThan(100);
    expect(u.totals.acts[ACT.SHARE]).toBeGreaterThan(10);
    expect(u.totals.acts[ACT.EMIT]).toBeGreaterThan(10);
    expect(u.totals.killed).toBeGreaterThan(10);
    expect(u.totals.starved).toBeGreaterThan(100);
    expect(u.totals.births).toBeGreaterThan(1000);
    expect(u.orgs.length).toBeGreaterThan(20);
    stepChecked(u, 400, { founders: evolvedFounders, spawns: 0 });
  });

  const cases: Array<[string, Parameters<typeof cfg>[0]]> = [
    ['default laws', { seed: 'c1', mutationRate: 0.01 }],
    ['no mutation', { seed: 'c2', mutationRate: 0 }],
    ['violent mutation', { seed: 'c3', mutationRate: 0.5 }],
    ['poor universe', { seed: 'c4', energyPerCell: 20, mutationRate: 0.02 }],
    ['rich universe', { seed: 'c5', energyPerCell: 1000, mutationRate: 0.02 }],
    ['crowded start', { seed: 'c6', size: 8, primordialCount: 40, mutationRate: 0.05 }],
    ['tiny memory', { seed: 'c7', memoryCapacity: 200, mutationRate: 0.05 }],
    ['population ceiling', { seed: 'c8', maxPopulation: 30, mutationRate: 0.05 }],
    ['every node a core', { seed: 'c9', sourceDensity: 1, mutationRate: 0.02 }],
    ['one unit of energy per node', { seed: 'c10', energyPerCell: 1 }],
    ['no founders', { seed: 'c11', primordialCount: 0 }],
  ];
  for (const [name, c] of cases) {
    it(`holds from the first cycle: ${name}`, () => {
      const u = Universe.create(cfg(c));
      const led = ledger(u);
      expectSound(u, led);
      stepChecked(u, 700, led);
    });
  }

  it('holds on a larger grid over a longer run', () => {
    const u = Universe.create(cfg({ seed: 'long', size: 32, mutationRate: 0.02 }));
    const led = ledger(u);
    stepChecked(u, 1500, led);
    expect(u.orgs.length).toBeGreaterThan(50);
  });

  it('holds with every law at either end of its permitted range', () => {
    for (const [key, [lo, hi]] of Object.entries(LAW_LIMITS)) {
      for (const v of [lo, hi]) {
        const { u, led } = resume();
        expect(u.setLaw(key, v).ok).toBe(true);
        try {
          // Genome bounds are not applied retroactively when the law itself moves (see defects.test.ts).
          stepChecked(u, 80, led, { skipGenomeBounds: key === 'minGenome' || key === 'maxGenome', capLowered: key === 'energyCap' });
        } catch (e) {
          throw new Error(`${key}=${v}: ${(e as Error).message}`);
        }
      }
    }
  });

  it('holds under random combinations of laws and forbidden instructions', () => {
    const rnd = prng(7);
    const keys = Object.keys(LAW_LIMITS);
    for (let round = 0; round < 40; round++) {
      const { u, led } = resume();
      const changes: string[] = [];
      for (let i = 0; i < 6; i++) {
        const key = keys[Math.floor(rnd() * keys.length)];
        const [lo, hi] = LAW_LIMITS[key];
        const r = rnd();
        const v = r < 0.2 ? lo : r < 0.4 ? hi : lo + (hi - lo) * rnd() * rnd();
        u.setLaw(key, v);
        changes.push(`${key}=${v}`);
      }
      for (let i = 0; i < 3; i++) {
        const op = Math.floor(rnd() * NUM_OPS);
        u.setOpEnabled(op, false);
        changes.push(`-${op}`);
      }
      try {
        stepChecked(u, 60, led, { skipGenomeBounds: true, capLowered: true });
      } catch (e) {
        throw new Error(`${changes.join(' ')}: ${(e as Error).message}`);
      }
    }
  });
});

describe('creator interventions change the total only by what was logged', () => {
  it('injectEnergy adds exactly creatorInjected, spread over the disc', () => {
    const { u, led } = resume();
    const before = u.totalEnergy();
    const cellsBefore = u.cellEnergy();
    expect(u.injectEnergy(5, 5, 3, 10000).ok).toBe(true);
    const added = u.totals.creatorInjected;
    expect(added).toBeGreaterThan(0);
    expect(added).toBeLessThanOrEqual(10000);
    expect(u.totalEnergy()).toBe(before + added);
    expect(u.cellEnergy()).toBe(cellsBefore + added);
    expect(u.totals.creatorRemoved).toBe(0);
    stepChecked(u, 50, led);
  });

  it('injectEnergy refuses an amount too small to place and changes nothing', () => {
    const { u } = resume();
    const before = JSON.stringify(u.snapshot());
    expect(u.injectEnergy(5, 5, 5, 3).ok).toBe(false);
    expect(u.injectEnergy(5, 5, 5, -100).ok).toBe(false);
    expect(JSON.stringify(u.snapshot())).toBe(before);
  });

  it('injectEnergy never adds more than the universe was created with, however much is asked', () => {
    const { u, led } = resume();
    u.injectEnergy(0, 0, 2, 1e15);
    expect(u.totals.creatorInjected).toBeLessThanOrEqual(u.initialEnergy);
    stepChecked(u, 20, led);
  });

  it('drainEnergy removes exactly creatorRemoved', () => {
    const { u, led } = resume();
    const before = u.totalEnergy();
    const cellsBefore = u.cellEnergy();
    expect(u.drainEnergy(8, 8, 6).ok).toBe(true);
    const removed = u.totals.creatorRemoved;
    expect(removed).toBeGreaterThan(0);
    expect(u.totalEnergy()).toBe(before - removed);
    expect(u.cellEnergy()).toBe(cellsBefore - removed);
    stepChecked(u, 50, led);
  });

  it('spawn adds exactly the energy of the organism placed', () => {
    const { u, led } = resume();
    const before = u.totalEnergy();
    let free = -1;
    for (let i = 0; i < u.n && free < 0; i++) if (!u.grid[i]) free = i;
    const r = u.spawn(free % u.size, Math.floor(free / u.size), [OP.EAT, OP.ATTACK, OP.MOVE], 321);
    expect(r.ok).toBe(true);
    led.spawns++;
    expect(u.totals.creatorInjected).toBe(321);
    expect(u.totalEnergy()).toBe(before + 321);
    expect(u.byId.get(r.id!)!.energy).toBe(321);
    stepChecked(u, 50, led);
  });

  it('spawn caps the energy at energyCap and logs the capped amount', () => {
    const { u, led } = resume();
    let free = -1;
    for (let i = 0; i < u.n && free < 0; i++) if (!u.grid[i]) free = i;
    const r = u.spawn(free % u.size, Math.floor(free / u.size), null, 1e9);
    led.spawns++;
    expect(u.byId.get(r.id!)!.energy).toBe(u.laws.energyCap);
    expect(u.totals.creatorInjected).toBe(u.laws.energyCap);
    expect(Array.from(u.byId.get(r.id!)!.genome)).toEqual(PRIMORDIAL_GENOME);
    expectSound(u, led);
  });

  it('spawn refuses an occupied node, a full universe and an out-of-range genome, changing nothing', () => {
    const { u } = resume();
    const o = u.orgs[0];
    const before = JSON.stringify(u.snapshot());
    expect(u.spawn(o.x, o.y, null, 100).ok).toBe(false);
    expect(u.spawn(0, 0, [OP.EAT], 100).ok).toBe(false);
    expect(u.spawn(0, 0, new Array(97).fill(OP.EAT), 100).ok).toBe(false);
    expect(JSON.stringify(u.snapshot())).toBe(before);

    const full = Universe.create(cfg({ seed: 'full', maxPopulation: 3, primordialCount: 3 }));
    expect(full.orgs.length).toBe(3);
    let free = -1;
    for (let i = 0; i < full.n && free < 0; i++) if (!full.grid[i]) free = i;
    expect(full.spawn(free % full.size, Math.floor(free / full.size), null, 100).ok).toBe(false);

    const cramped = Universe.create(cfg({ seed: 'cramped', memoryCapacity: 20, primordialCount: 3 }));
    free = -1;
    for (let i = 0; i < cramped.n && free < 0; i++) if (!cramped.grid[i]) free = i;
    expect(cramped.spawn(free % cramped.size, Math.floor(free / cramped.size), null, 100).ok).toBe(false);
    expectSound(cramped);
  });

  it('smite leaves the energy on the node, frees the memory and counts the death', () => {
    const { u, led } = resume();
    const o = u.orgs[3];
    const { id, x, y, energy } = o;
    const len = o.genome.length;
    const idx = y * u.size + x;
    const cellBefore = u.cells[idx];
    const memBefore = u.memUsed;
    const total = u.totalEnergy();
    expect(u.smite(id).ok).toBe(true);
    expect(u.cells[idx]).toBe(cellBefore + energy);
    expect(u.memUsed).toBe(memBefore - len);
    expect(u.totalEnergy()).toBe(total);
    expect(u.totals.smitten).toBe(1);
    expect(u.inspect(id)).toBeNull();
    expect(u.grid[idx]).toBeNull();
    expect(u.smite(id).ok).toBe(false);
    expect(u.totals.smitten).toBe(1);
    stepChecked(u, 50, led);
  });

  it('messages, cores, law changes and forbidden instructions move no energy at all', () => {
    const { u, led } = resume();
    const total = u.totalEnergy();
    u.sendMessage(42, 3, 3, 4);
    u.sendMessage(7, 0, 0, -1);
    u.addSource(2, 2);
    u.removeSource(2, 2);
    u.setLaw('eatMax', 100);
    u.setOpEnabled(OP.ATTACK, false);
    expect(u.totalEnergy()).toBe(total);
    expect(u.totals.creatorInjected).toBe(0);
    expect(u.totals.creatorRemoved).toBe(0);
    expect(u.totals.interventions).toBe(6);
    stepChecked(u, 50, led);
  });

  it('every successful intervention is logged as a creator event, and nothing else is', () => {
    const { u } = resume();
    const count = () => u.events.filter((e) => e.source === 'creator').length;
    expect(count()).toBe(0);
    u.injectEnergy(1, 1, 1, 500);
    u.drainEnergy(1, 1, 1);
    u.sendMessage(1, 1, 1, 1);
    u.addSource(1, 1);
    u.removeSource(1, 1);
    u.setLaw('moveCost', 5);
    u.setOpEnabled(OP.EMIT, false);
    u.smite(u.orgs[0].id);
    expect(count()).toBe(8);
    expect(u.totals.interventions).toBe(8);
    for (let i = 0; i < 100; i++) u.step();
    expect(count()).toBe(8);
    expect(u.events.filter((e) => e.kind === 'intervention').every((e) => e.source === 'creator')).toBe(true);
  });

  it('a storm of random interventions between cycles never breaks the books', () => {
    const rnd = prng(99);
    const { u, led } = resume();
    for (let i = 0; i < 400; i++) {
      const x = Math.floor(rnd() * 60) - 20;
      const y = Math.floor(rnd() * 60) - 20;
      const before = u.totalEnergy();
      const inj = u.totals.creatorInjected;
      const rem = u.totals.creatorRemoved;
      switch (Math.floor(rnd() * 9)) {
        case 0:
          u.injectEnergy(x, y, rnd() * 30, rnd() * 20000);
          break;
        case 1:
          u.drainEnergy(x, y, rnd() * 6);
          break;
        case 2: {
          const g = Array.from({ length: 2 + Math.floor(rnd() * 20) }, () => Math.floor(rnd() * 300) - 100);
          if (u.spawn(x + rnd(), y + rnd(), g, rnd() * 4000 - 100).ok) led.spawns++;
          break;
        }
        case 3:
          if (u.orgs.length) u.smite(u.orgs[Math.floor(rnd() * u.orgs.length)].id);
          break;
        case 4:
          u.sendMessage(rnd() * 400 - 50, x, y, rnd() * 10 - 2);
          break;
        case 5:
          u.addSource(x, y);
          break;
        case 6:
          u.removeSource(x, y);
          break;
        case 7:
          u.setOpEnabled(Math.floor(rnd() * NUM_OPS), rnd() < 0.5);
          break;
        default:
          u.smite(-5);
      }
      expect(u.totalEnergy() - before).toBe(u.totals.creatorInjected - inj - (u.totals.creatorRemoved - rem));
      const bad = violations(u, led);
      if (bad.length) throw new Error(bad.join('\n'));
      stepChecked(u, 3, led);
    }
    expect(u.totals.creatorInjected).toBeGreaterThan(0);
    expect(u.totals.creatorRemoved).toBeGreaterThan(0);
  });
});
