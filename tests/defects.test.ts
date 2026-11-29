/**
 * Engine defects found by validation, each pinned by a minimal reproduction.
 *
 * Every `it.fails` below states the behaviour the universe CLAIMS; it is
 * expected to fail against the current engine. When the engine is fixed the
 * test will start passing, vitest will report the `it.fails` as an error, and
 * the `.fails` should then be removed so that it guards the fix.
 *
 * Plain `it` tests in this file characterise the faulty behaviour precisely.
 */
import { describe, expect, it } from 'vitest';
import { OP, PRIMORDIAL_GENOME, Universe, type Snapshot } from '../src/engine';
import { E, N, cfg, expectSound, json, lab, put, violations } from './helpers';

describe('D1 persistence: the "universe fell silent" flag is not part of the snapshot', () => {
  // universe.ts:305-309 keeps 'silence' in the private `discovered` set; snapshot() does not
  // save it and restore() (universe.ts:1226) rebuilds the set from `discoveries` only.
  const silent = (): Universe => {
    const u = Universe.create(cfg({ seed: 'silence', mutationRate: 0 }));
    u.setLaw('fluxFraction', 0);
    while (u.orgs.length > 0) u.step();
    u.step();
    return u;
  };

  it.fails('a dead universe saved and resumed continues exactly like the uninterrupted one', () => {
    const straight = silent();
    const resumed = Universe.restore(JSON.parse(json(straight)) as Snapshot);
    straight.step();
    resumed.step();
    expect(json(resumed)).toBe(json(straight));
  });

  it('what actually happens: the collapse is announced a second time after the restore', () => {
    const straight = silent();
    const resumed = Universe.restore(JSON.parse(json(straight)) as Snapshot);
    straight.step();
    resumed.step();
    const count = (u: Universe) => u.events.filter((e) => e.title === 'The universe fell silent').length;
    expect(count(straight)).toBe(1);
    expect(count(resumed)).toBe(2);
  });
});

describe('D2 persistence: restore(snapshot).snapshot() is not always the snapshot', () => {
  // rng.ts:10 stores the state as unsigned (`seed >>> 0`), rng.ts:15 leaves it signed (`| 0`).
  // The dynamics are unaffected, but a file re-saved without stepping differs from the one loaded.
  it.fails('restoring and immediately saving again gives the same snapshot, whatever the state of chance', () => {
    const u = Universe.create(cfg({ seed: 'idempotent' }));
    for (let i = 0; i < 64; i++) {
      u.step();
      expect(JSON.stringify(Universe.restore(u.snapshot()).snapshot())).toBe(json(u));
    }
  });

  it('what actually happens: only the sign of the saved rng word differs, and the future is unaffected', () => {
    const u = Universe.create(cfg({ seed: 'idempotent' }));
    while (u.rng.s >= 0) u.step();
    const s = u.snapshot();
    const r = Universe.restore(s);
    expect(r.snapshot().rng).toBe(s.rng >>> 0);
    expect(r.snapshot().rng).not.toBe(s.rng);
    expect(JSON.stringify({ ...r.snapshot(), rng: 0 })).toBe(JSON.stringify({ ...s, rng: 0 }));
    for (let i = 0; i < 50; i++) {
      u.step();
      r.step();
    }
    expect(json(r)).toBe(json(u));
  });
});

describe('D3 EMIT does not write r0', () => {
  // OP_INFO: "EMIT: Write r0 as a signal on the current node."
  // OP_INFO: "SENSE_SIGNAL: r0 = signal stored on the current node (0 if none)."
  // universe.ts:510 stores ((r0 mod 255) + 1), so the value read back is never the value written.
  const emitAndRead = (value: number): number => {
    const u = lab();
    const o = put(u, 2, 2, [OP.LIT, value, OP.EMIT, OP.SENSE_SIGNAL, OP.SWAP, OP.MOVE], 500, E);
    u.step(); // LIT, EMIT
    u.step(); // SENSE_SIGNAL, SWAP, MOVE
    return o.r1;
  };

  it.fails('a signal reads back as the value that was emitted', () => {
    expect(emitAndRead(5)).toBe(5);
  });

  it('what actually happens: r0 = 5 reads back as 6, r0 = 0 as 1, and r0 = 255 collides with r0 = 0', () => {
    expect(emitAndRead(5)).toBe(6);
    expect(emitAndRead(0)).toBe(1);
    const u = lab({ stepBudget: 1 });
    const o = put(u, 2, 2, [OP.EMIT, OP.EMIT], 500, E);
    o.r0 = 255;
    u.step();
    expect(u.signal[2 * 8 + 2]).toBe(1);
    o.r0 = -1;
    u.step();
    expect(u.signal[2 * 8 + 2]).toBe(255);
  });
});

describe("D4 the 'mutation' discovery and totals.mutations count copies that did not change", () => {
  // universe.ts:708-712: a point mutation draws rng.int(NUM_OPS), which is the original opcode
  // one time in 27; it is still counted, and universe.ts:690 then announces
  // "First mutation — A copy differed from its parent." for an identical copy.
  const firstMutation = () => {
    const u = Universe.create(cfg({ seed: 'silent73', size: 16, mutationRate: 0.02 }));
    while (!u.discoveries.some((d) => d.key === 'mutation')) u.step();
    const d = u.discoveries.find((x) => x.key === 'mutation')!;
    return { u, d, child: u.byId.get(d.organismId)! };
  };

  it.fails("the organism credited with the first mutation differs from its parent", () => {
    const { u, child } = firstMutation();
    const parent = u.byId.get(child.parentId)!;
    expect(Array.from(child.genome)).not.toEqual(Array.from(parent.genome));
  });

  it('what actually happens: at cycle 2 of seed "silent73" the "mutant" is a perfect copy of a primordial parent', () => {
    const { u, d, child } = firstMutation();
    expect(d.tick).toBe(2);
    const parent = u.byId.get(child.parentId)!;
    expect(Array.from(parent.genome)).toEqual(PRIMORDIAL_GENOME);
    expect(Array.from(child.genome)).toEqual(PRIMORDIAL_GENOME);
    expect(child.speciesId).toBe(parent.speciesId);
  });

  it.fails('totals.mutations never exceeds the number of copies that differ from their parent', () => {
    const u = Universe.create(cfg({ seed: 'overcount', size: 16, mutationRate: 0.2 }));
    // With at most one counted mutation per differing child this could not happen; count differing births directly.
    let differing = 0;
    for (let i = 0; i < 300; i++) {
      const next = u.nextId;
      const genomes = new Map(u.orgs.map((o) => [o.id, Array.from(o.genome).join()]));
      const before = u.totals.mutations;
      u.step();
      let changedChildren = 0;
      for (const o of u.orgs) if (o.id >= next && genomes.has(o.parentId) && genomes.get(o.parentId) !== Array.from(o.genome).join()) changedChildren++;
      differing += changedChildren;
      // A cycle in which mutations were counted but no surviving child differs from its parent.
      if (u.totals.mutations > before && changedChildren === 0 && u.orgs.filter((o) => o.id >= next).length === u.nextId - next) {
        throw new Error(`t=${u.tick}: ${u.totals.mutations - before} mutation(s) counted, no child differs from its parent`);
      }
    }
    expect(differing).toBeGreaterThan(0);
  });
});

describe("D5 'predation' is recorded for attacks that gain the attacker nothing", () => {
  // universe.ts:482-495: the discovery "An organism took energy from another by force" and the
  // attack counter fire whenever a target exists, even when `gain` is 0.
  it.fails('an attack that transfers nothing to the attacker is not predation (attackSteal = 0)', () => {
    const u = lab();
    u.setLaw('attackSteal', 0);
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 100, N);
    u.step();
    expect(prey.energy).toBe(100);
    expect(hunter.energyStolen).toBe(0);
    expect(u.discoveries.map((d) => d.key)).not.toContain('predation');
  });

  it.fails('under the default laws, emptying a victim that holds 1 unit gains nothing and is not "taking energy"', () => {
    const u = lab();
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 1, N);
    u.step();
    expect(hunter.energyStolen).toBe(0); // floor(1 * 0.5)
    expect(u.discoveries.map((d) => d.key)).not.toContain('predation');
  });
});

describe('D6 interventions accept coordinates, radii and amounts that are not finite numbers', () => {
  // disc() (universe.ts:992), injectEnergy (1004), drainEnergy (1019), spawn (1032) and
  // sendMessage (1063) do not validate their arguments; setLaw (1115) is the only one that does.
  it.fails('injectEnergy(NaN, ...) is refused, or at least keeps the books balanced', () => {
    const u = Universe.create(cfg({ seed: 'nan-inject' }));
    u.injectEnergy(NaN, 3, 2, 5000);
    expect(u.totalEnergy()).toBe(u.expectedEnergy());
  });

  it('what actually happens: 5000 units are logged as injected and none arrive', () => {
    const u = Universe.create(cfg({ seed: 'nan-inject' }));
    const before = u.totalEnergy();
    expect(u.injectEnergy(NaN, 3, 2, 5000).ok).toBe(true);
    expect(u.totalEnergy()).toBe(before);
    expect(u.totals.creatorInjected).toBeGreaterThan(0);
    expect(u.totalEnergy()).not.toBe(u.expectedEnergy());
  });

  it.fails('injectEnergy with a NaN radius leaves creatorInjected a number', () => {
    const u = Universe.create(cfg({ seed: 'nan-radius' }));
    u.injectEnergy(3, 3, NaN, 5000);
    expect(Number.isFinite(u.totals.creatorInjected)).toBe(true);
    expect(u.totalEnergy()).toBe(u.expectedEnergy());
  });

  it.fails('drainEnergy(NaN, ...) leaves creatorRemoved a number', () => {
    const u = Universe.create(cfg({ seed: 'nan-drain' }));
    u.drainEnergy(NaN, NaN, 2);
    expect(Number.isFinite(u.totals.creatorRemoved)).toBe(true);
    expect(u.totalEnergy()).toBe(u.expectedEnergy());
  });

  it.fails('spawn(NaN, ...) does not create an organism outside the grid', () => {
    const u = Universe.create(cfg({ seed: 'nan-spawn', primordialCount: 0 }));
    u.spawn(NaN, 0, null, 500);
    expect(violations(u)).toEqual([]);
    for (let i = 0; i < 5; i++) u.step();
    expect(violations(u)).toEqual([]);
  });

  it('what actually happens: the organism lives at (NaN, 0), eats from nowhere and its energy becomes NaN', () => {
    const u = Universe.create(cfg({ seed: 'nan-spawn', primordialCount: 0 }));
    const r = u.spawn(NaN, 0, null, 500);
    expect(r.ok).toBe(true);
    const o = u.byId.get(r.id!)!;
    expect(Number.isNaN(o.x)).toBe(true);
    u.step();
    expect(Number.isNaN(o.energy)).toBe(true);
    expect(Number.isNaN(u.totalEnergy())).toBe(true);
  });

  it.fails('spawn with NaN energy is refused', () => {
    const u = Universe.create(cfg({ seed: 'nan-energy', primordialCount: 0 }));
    u.spawn(1, 1, null, NaN);
    expect(violations(u)).toEqual([]);
  });

  it.fails('sendMessage(NaN) does not log a message it did not write', () => {
    const u = Universe.create(cfg({ seed: 'nan-message' }));
    const r = u.sendMessage(NaN, 0, 0, -1);
    // Either refuse, or write a real signal.
    expect(r.ok && u.signal[0] === 0).toBe(false);
  });
});

describe('D7 setLaw accepts names inherited from Object.prototype', () => {
  // universe.ts:1114: `LAW_LIMITS[key]` is truthy for 'constructor', 'toString', '__proto__', ...
  it.fails("setLaw('toString', 1) is refused like any other unknown law", () => {
    const u = lab();
    const before = json(u);
    expect(u.setLaw('toString', 1).ok).toBe(false);
    expect(json(u)).toBe(before);
  });

  it('what actually happens: a NaN "law" is stored, logged as an intervention and saved in the snapshot', () => {
    const u = lab();
    const n = u.totals.interventions;
    expect(u.setLaw('toString', 1).ok).toBe(true);
    expect(u.totals.interventions).toBe(n + 1);
    expect(Object.keys(u.snapshot().laws)).toContain('toString');
    expect(u.events[u.events.length - 1].detail).toContain('NaN');
    // The universe still runs.
    put(u, 1, 1, [OP.EAT, OP.MOVE], 100, E);
    for (let i = 0; i < 20; i++) u.step();
    expectSound(u);
  });
});

describe('D8 creation does not check its own limits', () => {
  // universe.ts:160-173: founders are placed without consulting memoryCapacity, and a founder
  // that finds no free node in 50 random tries is silently dropped.
  it.fails('founders respect memoryCapacity', () => {
    const u = Universe.create(cfg({ seed: 'cramped', primordialCount: 10, memoryCapacity: 20 }));
    expect(u.memUsed).toBeLessThanOrEqual(u.memoryCapacity);
  });

  it.fails('the number of founders actually placed is the number asked for when there is room', () => {
    // 60 founders on 64 nodes: there is room, but random placement gives up.
    const u = Universe.create(cfg({ seed: 'crowd', size: 8, primordialCount: 60 }));
    expect(u.orgs.length).toBe(60);
  });

  it('what actually happens: fewer founders exist than config.primordialCount says, and nothing records how many', () => {
    const u = Universe.create(cfg({ seed: 'crowd', size: 8, primordialCount: 60 }));
    expect(u.orgs.length).toBeLessThan(60);
    expect(u.snapshot().config.primordialCount).toBe(60);
    // So `births - deaths + config.primordialCount === population` cannot be checked from a snapshot alone.
    expect(u.totals.births - u.totals.deaths + u.config.primordialCount).not.toBe(u.orgs.length);
    // And the default memory capacity (4 instructions per node) is already exceeded at cycle 0.
    expect(u.memUsed).toBeGreaterThan(u.memoryCapacity);
    expect(violations(u)).toEqual([`t=0: memUsed ${u.memUsed} > capacity ${u.memoryCapacity}`]);
  });
});

describe('D9 lowering energyCap below what an organism holds makes its next attack a loss', () => {
  // universe.ts:483: gain = min(floor(steal * eff), energyCap - o.energy) is negative when
  // o.energy > energyCap. Energy is still conserved (the excess dissipates), but the attacker's
  // `energyStolen` goes negative.
  it.fails('energyStolen is never negative', () => {
    const u = lab();
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 1500, E);
    put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 500, N);
    u.setLaw('energyCap', 100);
    u.step();
    expect(hunter.energyStolen).toBeGreaterThanOrEqual(0);
  });

  it('what actually happens: the attacker is cut down to the cap and credited with a negative theft; totals still balance', () => {
    const u = lab();
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 1500, E);
    put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 500, N);
    u.setLaw('energyCap', 100);
    u.step();
    expect(hunter.energy).toBe(100);
    expect(hunter.energyStolen).toBe(100 - (1500 - 8));
    expect(u.totalEnergy()).toBe(u.expectedEnergy());
  });
});

describe('D10 genome-length limits are not retroactive', () => {
  // setLaw('maxGenome' | 'minGenome') (universe.ts:1120-1121) leaves existing genomes outside the new range.
  it.fails('after maxGenome is lowered, every living genome is within minGenome..maxGenome', () => {
    const u = lab();
    put(u, 2, 2, new Array(40).fill(OP.NOP), 500, E);
    u.setLaw('maxGenome', 8);
    expect(violations(u)).toEqual([]);
  });

  it('what actually happens: old genomes stay and breed true at their old length, but can no longer grow', () => {
    const u = Universe.create(cfg({ seed: 'long-genes', size: 8, primordialCount: 0, mutationRate: 0.3, memoryCapacity: 100000 }));
    const long = [OP.EAT, OP.REPLICATE, OP.MOVE, ...new Array(37).fill(OP.NOP)];
    for (let x = 0; x < 6; x++) u.spawn(x, 3, long, 2000);
    u.setLaw('maxGenome', 8);
    let longest = 0;
    for (let i = 0; i < 400; i++) {
      u.step();
      for (const o of u.orgs) longest = Math.max(longest, o.genome.length);
    }
    expect(u.totals.births).toBeGreaterThan(0);
    expect(longest).toBeLessThanOrEqual(40);
    expect(longest).toBeGreaterThan(8);
  });
});

describe('D11 node energy is a 32-bit integer and creator injections can overflow it', () => {
  // universe.ts:180 `cells = new Int32Array(n)`; injectEnergy (universe.ts:1011) adds without a bound
  // other than `amount <= initialEnergy`, and initialEnergy itself is unbounded (energyPerCell is not clamped).
  const rich = () => Universe.create(cfg({ seed: 'overflow', energyPerCell: 10_000_000, primordialCount: 0 }));

  it.fails('injecting a large amount onto one node keeps the books balanced', () => {
    const u = rich();
    expect(u.injectEnergy(0, 0, 0, 2_500_000_000).ok).toBe(true);
    expect(violations(u)).toEqual([]);
  });

  it('what actually happens: the node wraps to a negative energy and 2^32 units vanish from the total', () => {
    const u = rich();
    u.injectEnergy(0, 0, 0, 2_500_000_000);
    expect(u.cells[0]).toBeLessThan(0);
    expect(u.expectedEnergy() - u.totalEnergy()).toBe(2 ** 32);
  });
});

describe('notes: behaviour that is consistent but may surprise', () => {
  it('branch() works on an observer universe and is counted there as an intervention', () => {
    const u = Universe.create(cfg({ seed: 'observed', interventionLevel: 'observer' }));
    for (let i = 0; i < 50; i++) u.step();
    const b = Universe.branch(u.snapshot(), 'other');
    expect(b.config.interventionLevel).toBe('observer');
    expect(b.totals.interventions).toBe(1);
    // The original is untouched.
    expect(u.totals.interventions).toBe(0);
  });

  it('a forbidden LIT runs as NOP (its operand is then executed), yet a skipping IF still jumps over both slots', () => {
    const u = lab({ stepBudget: 3 });
    u.setOpEnabled(OP.LIT, false);
    const o = put(u, 2, 2, [OP.INC, OP.IF_Z, OP.LIT, OP.INC, OP.NOP, OP.NOP], 500, E);
    u.step();
    // INC (r0 = 1), IF_Z skips LIT *and* the INC after it, NOP.
    expect([o.r0, o.ip]).toEqual([1, 5]);
    const v = lab({ stepBudget: 3 });
    v.setOpEnabled(OP.LIT, false);
    const p = put(v, 2, 2, [OP.LIT, OP.INC, OP.NOP, OP.NOP], 500, E);
    v.step();
    // LIT as NOP, then its "operand" INC is executed as an instruction.
    expect(p.r0).toBe(1);
  });

  it('free energy stops condensing when reservoir * fluxFraction < packetSize: a universe of 1 unit per node is born dead', () => {
    const u = Universe.create(cfg({ seed: 'thin', energyPerCell: 1, primordialCount: 0 }));
    const cells = u.cellEnergy();
    for (let i = 0; i < 500; i++) u.step();
    expect(u.cellEnergy()).toBe(cells);
    expect(u.reservoir * u.laws.fluxFraction).toBeLessThan(u.laws.packetSize);
    expectSound(u);
  });
});
