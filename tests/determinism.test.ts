/**
 * Claims 2 and 3: a configuration fully determines a history, and a universe
 * written to JSON and read back continues exactly as if nothing had happened.
 */
import { describe, expect, it } from 'vitest';
import { OP, Universe, type Snapshot } from '../src/engine';
import { cfg, expectSound, json } from './helpers';

function roundTrip(u: Universe): Universe {
  return Universe.restore(JSON.parse(JSON.stringify(u.snapshot())) as Snapshot);
}

describe('determinism', () => {
  it('the same configuration gives the same history, compared in full at several cycles', () => {
    const c = cfg({ seed: 'twin', size: 24, mutationRate: 0.03 });
    const a = Universe.create(c);
    const b = Universe.create({ ...c });
    expect(json(a)).toBe(json(b));
    for (const stop of [1, 2, 10, 100, 500, 1000, 2000]) {
      while (a.tick < stop) a.step();
      while (b.tick < stop) b.step();
      expect(json(a)).toBe(json(b));
    }
    expect(a.totals.births).toBeGreaterThan(500);
    expect(a.totals.mutations).toBeGreaterThan(50);
  });

  it('stepping one universe does not disturb another (no shared state)', () => {
    const c = cfg({ seed: 'solo', mutationRate: 0.05 });
    const alone = Universe.create(c);
    for (let i = 0; i < 400; i++) alone.step();

    const a = Universe.create(c);
    const noise = Universe.create(cfg({ seed: 'noise', mutationRate: 0.2 }));
    for (let i = 0; i < 400; i++) {
      a.step();
      noise.step();
      noise.step();
      noise.snapshot();
    }
    expect(json(a)).toBe(json(alone));
  });

  it('observing a universe does not change it', () => {
    const c = cfg({ seed: 'watched', mutationRate: 0.05 });
    const plain = Universe.create(c);
    const watched = Universe.create(c);
    for (let i = 0; i < 400; i++) {
      plain.step();
      watched.step();
      watched.snapshot();
      watched.topSpecies();
      watched.livingSpecies();
      watched.totalEnergy();
      watched.drainPulses();
      if (watched.orgs.length) watched.inspect(watched.orgs[0].id);
      watched.organismAt(i, i * 3);
    }
    expect(json(watched)).toBe(json(plain));
  });

  it('different seeds give different histories', () => {
    const seeds = ['a', 'b', 'c', 'd', 'e', 'f'];
    const finals = seeds.map((seed) => {
      const u = Universe.create(cfg({ seed, mutationRate: 0.02 }));
      for (let i = 0; i < 300; i++) u.step();
      return json(u);
    });
    expect(new Set(finals).size).toBe(seeds.length);
    // They differ from the very start, not only after a while.
    const starts = seeds.map((seed) => JSON.stringify(Universe.create(cfg({ seed })).snapshot().organisms.map((o) => [o.x, o.y, o.dir])));
    expect(new Set(starts).size).toBe(seeds.length);
  });

  it('every other initial condition changes the history too', () => {
    const base = cfg({ seed: 'same-seed', mutationRate: 0.02 });
    const variants = [base, { ...base, energyPerCell: 151 }, { ...base, mutationRate: 0.021 }, { ...base, primordialCount: 11 }, { ...base, size: 17 }, { ...base, sourceDensity: 0.01 }];
    const finals = variants.map((c) => {
      const u = Universe.create(c);
      for (let i = 0; i < 300; i++) u.step();
      return JSON.stringify({ o: u.snapshot().organisms, c: u.snapshot().cells });
    });
    expect(new Set(finals).size).toBe(variants.length);
  });

  it('interventions are part of the history: the same ones at the same cycles reproduce exactly', () => {
    const run = () => {
      const u = Universe.create(cfg({ seed: 'meddled', mutationRate: 0.03 }));
      for (let i = 0; i < 600; i++) {
        if (i === 100) u.injectEnergy(4, 4, 3, 5000);
        if (i === 200) u.setLaw('attackSteal', 200);
        if (i === 250) u.spawn(1, 1, [OP.SENSE_ORG, OP.IF_NZ, OP.ATTACK, OP.MOVE, OP.EAT], 900);
        if (i === 300) u.sendMessage(9, 0, 0, -1);
        if (i === 400) u.setOpEnabled(OP.REPLICATE, false);
        if (i === 450) u.setOpEnabled(OP.REPLICATE, true);
        u.step();
      }
      return json(u);
    };
    expect(run()).toBe(run());
  });
});

describe('persistence', () => {
  it('snapshot -> JSON -> restore -> continue equals the uninterrupted run, at several points', () => {
    const c = cfg({ seed: 'saved', size: 24, mutationRate: 0.04 });
    const straight = Universe.create(c);
    let saved = Universe.create(c);
    for (const stop of [0, 1, 37, 500, 1500]) {
      while (straight.tick < stop) straight.step();
      while (saved.tick < stop) saved.step();
      saved = roundTrip(saved);
      expectSound(saved);
      for (let i = 0; i < 250; i++) {
        straight.step();
        saved.step();
      }
      expect(json(saved)).toBe(json(straight));
    }
  });

  it('saving after every single cycle changes nothing', () => {
    const c = cfg({ seed: 'paranoid', mutationRate: 0.05 });
    const straight = Universe.create(c);
    let saved = Universe.create(c);
    for (let i = 0; i < 300; i++) {
      straight.step();
      saved = roundTrip(saved);
      saved.step();
    }
    expect(json(saved)).toBe(json(straight));
  });

  it('a restored universe keeps its changed laws, forbidden instructions, signals and intervention totals', () => {
    const u = Universe.create(cfg({ seed: 'laws', mutationRate: 0.05 }));
    for (let i = 0; i < 300; i++) u.step();
    u.setLaw('moveCost', 9);
    u.setLaw('mutationRate', 0.2);
    u.setOpEnabled(OP.ATTACK, false);
    u.setOpEnabled(OP.SHARE, false);
    u.sendMessage(77, 3, 3, 2);
    u.injectEnergy(3, 3, 2, 4000);
    u.addSource(1, 1);
    const r = roundTrip(u);
    expect(r.laws).toEqual(u.laws);
    expect(r.laws.disabledOps).toEqual([OP.SHARE, OP.ATTACK]);
    expect(r.totals).toEqual(u.totals);
    expect(r.sources).toEqual(u.sources);
    expect(Array.from(r.signal)).toEqual(Array.from(u.signal));
    expect(r.expectedEnergy()).toBe(u.expectedEnergy());
    const before = r.totals.acts.slice();
    for (let i = 0; i < 300; i++) {
      u.step();
      r.step();
    }
    expect(json(r)).toBe(json(u));
    // The forbidden instructions stayed forbidden after the restore.
    expect(r.totals.acts[2]).toBe(before[2]);
    expect(r.totals.acts[3]).toBe(before[3]);
  });

  it('the snapshot is plain JSON: nothing is lost or altered by serialising it', () => {
    const u = Universe.create(cfg({ seed: 'plain', mutationRate: 0.05 }));
    for (let i = 0; i < 500; i++) u.step();
    const s = u.snapshot();
    expect(JSON.parse(JSON.stringify(s))).toEqual(JSON.parse(JSON.stringify(JSON.parse(JSON.stringify(s)))));
    const text = JSON.stringify(s);
    expect(text).not.toContain('null,null');
    expect(text).not.toMatch(/NaN|Infinity/);
  });

  it('a snapshot is a copy: the universe moving on does not alter it', () => {
    const u = Universe.create(cfg({ seed: 'copy', mutationRate: 0.05 }));
    for (let i = 0; i < 200; i++) u.step();
    const s = u.snapshot();
    const frozen = JSON.stringify(s);
    for (let i = 0; i < 200; i++) u.step();
    u.setLaw('eatMax', 99);
    u.setOpEnabled(OP.EAT, false);
    expect(JSON.stringify(s)).toBe(frozen);
    // And restoring twice from it gives two independent, identical universes.
    const a = Universe.restore(s);
    const b = Universe.restore(s);
    for (let i = 0; i < 100; i++) a.step();
    expect(JSON.stringify(s)).toBe(frozen);
    for (let i = 0; i < 100; i++) b.step();
    expect(json(a)).toBe(json(b));
  });

  it('refuses a snapshot it does not understand', () => {
    expect(() => Universe.restore({ version: 2 } as unknown as Snapshot)).toThrow();
    expect(() => Universe.restore(null as unknown as Snapshot)).toThrow();
  });
});

describe('branching', () => {
  const c = cfg({ seed: 'trunk', size: 24, mutationRate: 0.03 });

  function physical(u: Universe): string {
    const s = u.snapshot();
    return JSON.stringify([s.organisms, s.cells, s.reservoir, s.signal, s.species, s.discoveries, s.history, s.totals.births, s.totals.deaths]);
  }

  it('shares the past exactly', () => {
    const u = Universe.create(c);
    for (let i = 0; i < 800; i++) u.step();
    const s = JSON.parse(json(u)) as Snapshot;
    const b = Universe.branch(s, 'other');
    expect(b.tick).toBe(u.tick);
    expect(b.branchedAt).toBe(800);
    expect(physical(b)).toBe(physical(u));
    // The shared record of the past is intact; the branch itself is one logged creator event on top.
    expect(b.events.slice(0, -1)).toEqual(JSON.parse(JSON.stringify(u.events)));
    expect(b.events[b.events.length - 1].source).toBe('creator');
    expect(b.totals.interventions).toBe(u.totals.interventions + 1);
    expect(b.totalEnergy()).toBe(u.totalEnergy());
    expectSound(b);
    // Branching did not touch the original or the snapshot.
    expect(JSON.stringify(s)).toBe(json(u));
  });

  it('diverges afterwards, and differently for each new seed', () => {
    const u = Universe.create(c);
    for (let i = 0; i < 800; i++) u.step();
    const s = u.snapshot();
    const b1 = Universe.branch(s, 'left');
    const b2 = Universe.branch(s, 'right');
    for (let i = 0; i < 50; i++) {
      u.step();
      b1.step();
      b2.step();
    }
    expect(physical(b1)).not.toBe(physical(u));
    expect(physical(b2)).not.toBe(physical(u));
    expect(physical(b1)).not.toBe(physical(b2));
    expectSound(b1);
    expectSound(b2);
    expect(b1.totalEnergy()).toBe(u.totalEnergy());
  });

  it('is itself deterministic and can be saved and resumed', () => {
    const u = Universe.create(c);
    for (let i = 0; i < 400; i++) u.step();
    const s = u.snapshot();
    const b1 = Universe.branch(s, 'again');
    let b2 = Universe.branch(JSON.parse(JSON.stringify(s)), 'again');
    for (let i = 0; i < 200; i++) {
      b1.step();
      b2.step();
    }
    expect(json(b1)).toBe(json(b2));
    b2 = roundTrip(b2);
    for (let i = 0; i < 200; i++) {
      b1.step();
      b2.step();
    }
    expect(json(b1)).toBe(json(b2));
    expect(b2.branchedAt).toBe(400);
  });

  it('branching with the original seed does not replay the original future', () => {
    const u = Universe.create(c);
    for (let i = 0; i < 400; i++) u.step();
    const b = Universe.branch(u.snapshot(), c.seed);
    for (let i = 0; i < 50; i++) {
      u.step();
      b.step();
    }
    expect(physical(b)).not.toBe(physical(u));
  });
});
