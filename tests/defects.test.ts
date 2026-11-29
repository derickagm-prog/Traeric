/**
 * Defects found by validation, and the guarantees that replaced them.
 *
 * D1-D9 and D11 were engine bugs; each was first pinned here as a failing
 * reproduction, the engine was then fixed, and the same reproductions now run
 * as ordinary regression tests of the corrected behaviour. D10 and the notes
 * at the end are documented behaviour, pinned so that it cannot change
 * silently. An `it.fails` in this file marks a defect that is still open: it
 * states the behaviour claimed and is expected to fail until the engine is fixed.
 */
import { describe, expect, it } from 'vitest';
import { ACT, NUM_OPS, OP, OP_INFO, PRIMORDIAL_GENOME, Universe, type Snapshot } from '../src/engine';
import { E, N, cfg, expectSound, json, lab, put, stepChecked, violations } from './helpers';

describe('D1 (fixed) the "universe fell silent" state is part of the snapshot', () => {
  const silent = (): Universe => {
    const u = Universe.create(cfg({ seed: 'silence', mutationRate: 0 }));
    u.setLaw('fluxFraction', 0);
    while (u.orgs.length > 0) u.step();
    u.step();
    return u;
  };
  const count = (u: Universe) => u.events.filter((e) => e.title === 'The universe fell silent').length;

  it('a dead universe saved and resumed continues exactly like the uninterrupted one', () => {
    const straight = silent();
    expect(straight.snapshot().silent).toBe(true);
    const resumed = Universe.restore(JSON.parse(json(straight)) as Snapshot);
    for (let i = 0; i < 30; i++) {
      straight.step();
      resumed.step();
    }
    expect(json(resumed)).toBe(json(straight));
    expect(count(resumed)).toBe(1);
  });

  it('life placed in a silent universe ends the silence, and a second extinction is announced again', () => {
    const u = silent();
    expect(u.spawn(1, 1, [OP.NOP, OP.NOP], 5).ok).toBe(true);
    u.step();
    expect(u.snapshot().silent).toBe(false);
    while (u.orgs.length > 0) u.step();
    expect(count(u)).toBe(2);
    expect(u.snapshot().silent).toBe(true);
  });

  it('a snapshot written before the fix (no `silent` field) still loads', () => {
    const u = Universe.create(cfg({ seed: 'old-file' }));
    for (let i = 0; i < 50; i++) u.step();
    const s = JSON.parse(json(u)) as Snapshot;
    delete s.silent;
    const r = Universe.restore(s);
    for (let i = 0; i < 50; i++) {
      u.step();
      r.step();
    }
    expect(json(r)).toBe(json(u));
  });

  // Still open, introduced by the fix: universe.ts step() now announces silence whenever pop === 0,
  // having dropped the old `births + primordialCount > 0` guard.
  it('a universe that never held an organism does not announce that "the last organism ceased to exist"', () => {
    const u = Universe.create(cfg({ seed: 'never-alive', primordialCount: 0 }));
    u.step();
    expect(count(u)).toBe(0);
  });
});

describe('D2 (fixed) restore(snapshot).snapshot() is the snapshot', () => {
  it('restoring and immediately saving again gives the same file, whatever the state of chance', () => {
    const u = Universe.create(cfg({ seed: 'idempotent', mutationRate: 0.03 }));
    let negative = 0;
    for (let i = 0; i < 200; i++) {
      u.step();
      if (u.snapshot().rng < 0) negative++;
      expect(JSON.stringify(Universe.restore(u.snapshot()).snapshot())).toBe(json(u));
    }
    // The case that used to fail (a negative state word) really occurred.
    expect(negative).toBeGreaterThan(20);
  });

  it('a snapshot written before the fix (unsigned rng word) continues identically', () => {
    const u = Universe.create(cfg({ seed: 'idempotent' }));
    while (u.rng.s >= 0) u.step();
    const s = u.snapshot();
    const r = Universe.restore({ ...s, rng: s.rng >>> 0 });
    for (let i = 0; i < 50; i++) {
      u.step();
      r.step();
    }
    expect(json(r)).toBe(json(u));
  });
});

describe('D3 (fixed in the description) EMIT writes (r0 mod 255) + 1', () => {
  const emitAndRead = (value: number): number => {
    const u = lab();
    const o = put(u, 2, 2, [OP.LIT, value, OP.EMIT, OP.SENSE_SIGNAL, OP.SWAP, OP.MOVE], 500, E);
    u.step(); // LIT, EMIT
    u.step(); // SENSE_SIGNAL, SWAP, MOVE
    return o.r1;
  };

  it('OP_INFO says so', () => {
    expect(OP_INFO[OP.EMIT].desc).toContain('(r0 mod 255) + 1');
  });

  it('and the machine does so, for every value LIT can load and at the edges of the range', () => {
    for (let v = 0; v < NUM_OPS; v++) expect(emitAndRead(v)).toBe(v + 1);
    const u = lab({ stepBudget: 1 });
    const o = put(u, 2, 2, [OP.EMIT, OP.EMIT], 500, E);
    for (const [r0, signal] of [[254, 255], [255, 1], [256, 2], [-1, 255], [-255, 1], [2147483647, (2147483647 % 255) + 1]]) {
      o.r0 = r0;
      u.step();
      expect(u.signal[2 * 8 + 2]).toBe(signal);
    }
    // So a written signal is never 0, and "0 if none" stays unambiguous.
  });
});

describe('D4 (fixed) a counted mutation is a real one', () => {
  it('in the universe that used to show the bug, the first mutant differs from its parent', () => {
    const u = Universe.create(cfg({ seed: 'silent73', size: 16, mutationRate: 0.02 }));
    while (!u.discoveries.some((d) => d.key === 'mutation')) u.step();
    const child = u.byId.get(u.discoveries.find((x) => x.key === 'mutation')!.organismId)!;
    const parent = u.byId.get(child.parentId)!;
    expect(Array.from(child.genome)).not.toEqual(Array.from(parent.genome));
  });

  it("in 300 universes the organism credited with 'mutation' always differs from its parent", () => {
    let checked = 0;
    for (let s = 0; s < 300; s++) {
      const u = Universe.create(cfg({ seed: `first-mutant-${s}`, size: 12, mutationRate: 0.02 }));
      let parents = new Map<number, string>();
      for (let i = 0; i < 300 && !u.discoveries.some((d) => d.key === 'mutation'); i++) {
        parents = new Map(u.orgs.map((o) => [o.id, Array.from(o.genome).join()]));
        u.step();
      }
      const d = u.discoveries.find((x) => x.key === 'mutation');
      if (!d) continue;
      const child = u.byId.get(d.organismId);
      if (!child || !parents.has(child.parentId)) continue;
      checked++;
      expect(Array.from(child.genome).join(), `seed first-mutant-${s}`).not.toBe(parents.get(child.parentId));
    }
    expect(checked).toBeGreaterThan(250);
  });

  it('totals.mutations moves in a cycle if and only if some newborn differs from its parent', () => {
    for (const rate of [0.02, 0.2, 0.5]) {
      const u = Universe.create(cfg({ seed: `exact-${rate}`, size: 16, mutationRate: rate }));
      let cyclesWithMutants = 0;
      for (let i = 0; i < 400; i++) {
        const next = u.nextId;
        const genomes = new Map(u.orgs.map((o) => [o.id, Array.from(o.genome).join()]));
        const before = u.totals.mutations;
        const born: Array<[number, string]> = [];
        // Newborns can be killed in the cycle of their birth; catch those too.
        u.onDeath = (o) => {
          if (o.id >= next) born.push([o.parentId, Array.from(o.genome).join()]);
        };
        u.step();
        for (const o of u.orgs) if (o.id >= next) born.push([o.parentId, Array.from(o.genome).join()]);
        expect(born.length).toBe(u.nextId - next);
        const differing = born.filter(([parent, genome]) => genomes.get(parent) !== genome).length;
        const counted = u.totals.mutations - before;
        if (differing > 0) cyclesWithMutants++;
        expect(counted >= differing, `t=${u.tick}: ${counted} counted, ${differing} differing`).toBe(true);
        expect(counted === 0, `t=${u.tick}: ${counted} counted, ${differing} differing`).toBe(differing === 0);
      }
      expect(cyclesWithMutants).toBeGreaterThan(20);
    }
  });

  it('a point mutation never redraws the same instruction, and every instruction can still be reached', () => {
    // Genomes of fixed length 2 cannot shrink, so with insertion and duplication ruled out by maxGenome
    // every difference between parent and child is a point mutation.
    const u = Universe.create(cfg({ seed: 'points', size: 12, primordialCount: 0, mutationRate: 0.3 }));
    u.setLaw('maxGenome', 8);
    const reached = new Set<number>();
    u.onDeath = (o) => o.genome.forEach((op) => reached.add(op));
    for (let x = 0; x < 12; x++) u.spawn(x, 5, [OP.EAT, OP.REPLICATE], 2000);
    for (let i = 0; i < 3000; i++) {
      u.step();
      if (i % 50 === 0) for (let x = 0; x < 12; x++) u.spawn(x, (i / 50) % 12, [OP.EAT, OP.REPLICATE], 2000);
    }
    expect(reached.size).toBe(NUM_OPS);
  });
});

describe("D5 (fixed) 'predation' means energy was really taken", () => {
  it('attackSteal = 0: nothing is taken, nothing is counted, nothing is discovered', () => {
    const u = lab();
    u.setLaw('attackSteal', 0);
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 100, N);
    u.step();
    expect(prey.energy).toBe(100);
    expect(hunter.energyStolen).toBe(0);
    expect(hunter.energy).toBe(100 - u.laws.attackCost);
    expect(u.totals.acts[ACT.ATTACK]).toBe(0);
    expect(u.discoveries).toEqual([]);
    expectSound(u);
  });

  it('emptying a victim that holds 1 unit is a kill but not predation: the attacker gained nothing', () => {
    const u = lab();
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 1, N);
    u.step();
    expect(prey.alive).toBe(false);
    expect(hunter.energyStolen).toBe(0);
    expect(u.totals.acts[ACT.ATTACK]).toBe(1);
    expect(u.discoveries.map((d) => d.key)).toEqual(['kill']);
    expectSound(u);
  });

  it('attackEfficiency = 0: the victim is robbed, the attacker gains nothing, and it is not called predation', () => {
    const u = lab();
    u.setLaw('attackEfficiency', 0);
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 100, N);
    u.step();
    expect(prey.energy).toBe(60);
    expect(hunter.energyStolen).toBe(0);
    expect(u.discoveries).toEqual([]);
  });

  it('an attack that does gain energy is predation, credited to the attacker in that cycle', () => {
    const u = lab();
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 100, N);
    u.step();
    expect(hunter.energyStolen).toBe(20);
    expect(u.discoveries.map((d) => [d.key, d.tick, d.organismId])).toEqual([['predation', 1, hunter.id]]);
  });
});

describe('D6 (fixed) interventions refuse arguments that are not finite numbers', () => {
  const bad = [NaN, Infinity, -Infinity, '3' as unknown as number, undefined as unknown as number, null as unknown as number];

  it('every intervention, every argument position: refused, and the universe is left exactly as it was', () => {
    const u = Universe.create(cfg({ seed: 'garbage', mutationRate: 0.03 }));
    for (let i = 0; i < 100; i++) u.step();
    const before = json(u);
    const id = u.orgs[0].id;
    let attempts = 0;
    for (const v of bad) {
      const calls: Array<[string, () => { ok: boolean; reason?: string }]> = [
        ['injectEnergy x', () => u.injectEnergy(v, 3, 2, 5000)],
        ['injectEnergy y', () => u.injectEnergy(3, v, 2, 5000)],
        ['injectEnergy radius', () => u.injectEnergy(3, 3, v, 5000)],
        ['injectEnergy amount', () => u.injectEnergy(3, 3, 2, v)],
        ['drainEnergy x', () => u.drainEnergy(v, 3, 2)],
        ['drainEnergy y', () => u.drainEnergy(3, v, 2)],
        ['drainEnergy radius', () => u.drainEnergy(3, 3, v)],
        ['spawn x', () => u.spawn(v, 0, null, 500)],
        ['spawn y', () => u.spawn(0, v, null, 500)],
        ['spawn energy', () => u.spawn(0, 0, null, v)],
        ['spawn genome', () => u.spawn(0, 0, [OP.EAT, v, OP.MOVE], 500)],
        ['smite', () => u.smite(v)],
        ['sendMessage value', () => u.sendMessage(v, 0, 0, -1)],
        ['sendMessage x', () => u.sendMessage(5, v, 0, 2)],
        ['sendMessage y', () => u.sendMessage(5, 0, v, 2)],
        ['sendMessage radius', () => u.sendMessage(5, 0, 0, v)],
        ['addSource x', () => u.addSource(v, 1)],
        ['addSource y', () => u.addSource(1, v)],
        ['removeSource x', () => u.removeSource(v, 1)],
        ['removeSource y', () => u.removeSource(1, v)],
        ['setLaw', () => u.setLaw('eatMax', v)],
        ['setOpEnabled', () => u.setOpEnabled(v, false)],
      ];
      for (const [name, call] of calls) {
        const r = call();
        attempts++;
        expect(r.ok, `${name}(${String(v)})`).toBe(false);
        expect(r.reason, `${name}(${String(v)})`).toBeTruthy();
      }
    }
    expect(attempts).toBe(22 * bad.length);
    expect(json(u)).toBe(before);
    expect(u.byId.has(id)).toBe(true);
    stepChecked(u, 50);
  });

  it('finite but wild arguments are still handled: wrapped, clamped or refused, never corrupting', () => {
    const u = Universe.create(cfg({ seed: 'wild', mutationRate: 0.03 }));
    for (let i = 0; i < 100; i++) u.step();
    for (const v of [-1e15, 1e15, -0.5, 1e300, Number.MAX_SAFE_INTEGER, Number.MIN_VALUE]) {
      u.injectEnergy(v, v, 2, 5000);
      u.injectEnergy(3, 3, v, 5000);
      u.injectEnergy(3, 3, 2, v);
      u.drainEnergy(v, v, v);
      u.spawn(v, v, [v, v, v], v);
      u.smite(v);
      u.sendMessage(v, v, v, v);
      u.addSource(v, v);
      u.removeSource(v, v);
      expect(violations(u), String(v)).toEqual([]);
    }
    stepChecked(u, 100);
  });
});

describe('D7 (fixed) setLaw only knows the laws', () => {
  it('names inherited from Object.prototype are refused like any other unknown law', () => {
    const u = lab();
    const before = json(u);
    for (const key of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf', 'isPrototypeOf', '', 'disabledOps']) {
      expect(u.setLaw(key, 1).ok, key).toBe(false);
    }
    expect(json(u)).toBe(before);
    expect(Object.keys(u.snapshot().laws).sort()).toEqual(Object.keys(lab().snapshot().laws).sort());
  });
});

describe('D8 (fixed) creation respects its limits and records what it did', () => {
  it('founders stop at memoryCapacity', () => {
    const u = Universe.create(cfg({ seed: 'cramped', primordialCount: 10, memoryCapacity: 20 }));
    expect(u.orgs.length).toBe(3); // 3 genomes of 6 instructions fit in 20
    expect(u.totals.founders).toBe(3);
    expect(u.memUsed).toBeLessThanOrEqual(u.memoryCapacity);
    expectSound(u);
    stepChecked(u, 200);
  });

  it('when fewer founders fit than were asked for, the number placed is recorded and the shortfall is in the chronicle', () => {
    const u = Universe.create(cfg({ seed: 'crowd', size: 8, primordialCount: 60 }));
    expect(u.orgs.length).toBeLessThan(60);
    expect(u.totals.founders).toBe(u.orgs.length);
    expect(u.snapshot().config.primordialCount).toBe(60);
    const e = u.events.find((x) => x.title === 'Not every primordial organism found room');
    expect(e?.detail).toBe(`${u.orgs.length} of the 60 requested organisms could be placed.`);
    expect(e?.source).toBe('universe');
    expectSound(u);
    stepChecked(u, 200);
  });

  it('when they all fit, exactly that many exist and nothing is said', () => {
    for (const n of [0, 1, 10, 25]) {
      const u = Universe.create(cfg({ seed: `fit${n}`, primordialCount: n }));
      expect(u.orgs.length).toBe(n);
      expect(u.totals.founders).toBe(n);
      expect(u.events.length).toBe(1);
    }
  });

  it('the population ceiling also bounds the founders', () => {
    const u = Universe.create(cfg({ seed: 'few', primordialCount: 10, maxPopulation: 4 }));
    expect(u.totals.founders).toBe(4);
    expectSound(u);
  });

  // Documented behaviour, not a defect: placement is random and gives up after 50 tries per founder,
  // so a nearly full grid receives fewer founders than would physically fit. It is now recorded.
  it('random placement can leave free nodes unused on a crowded grid (with memory to spare)', () => {
    const u = Universe.create(cfg({ seed: 'crowd', size: 8, primordialCount: 60, memoryCapacity: 100000 }));
    expect(u.totals.founders).toBeLessThanOrEqual(60);
    expect(u.totals.founders).toBe(u.orgs.length);
    expect(u.totals.founders).toBeGreaterThan(40);
    expectSound(u);
  });
});

describe('D9 (fixed) an attacker over a lowered energyCap gains nothing rather than a negative amount', () => {
  it('energyStolen stays at 0, the attacker keeps what it had minus the cost, and everything stolen dissipates', () => {
    const u = lab();
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 1500, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 500, N);
    u.setLaw('energyCap', 100);
    u.step();
    expect(hunter.energyStolen).toBe(0);
    expect(hunter.energy).toBe(1500 - u.laws.attackCost);
    expect(prey.energy).toBe(500 - u.laws.attackSteal);
    expect(u.discoveries.map((d) => d.key)).not.toContain('predation');
    expectSound(u);
  });

  it('holds across a living universe whose cap is cut to the minimum', () => {
    const u = Universe.create(cfg({ seed: 'cap', size: 24, mutationRate: 0.05 }));
    for (let i = 0; i < 2000; i++) u.step();
    expect(u.orgs.some((o) => o.energy > 100)).toBe(true);
    u.setLaw('energyCap', 100);
    const attacks = u.totals.acts[ACT.ATTACK];
    stepChecked(u, 300);
    expect(u.totals.acts[ACT.ATTACK]).toBeGreaterThan(attacks);
  });
});

describe('D10 (documented behaviour) genome-length limits apply to new copies, not to existing genomes', () => {
  it('the intervention says so in the chronicle', () => {
    const u = lab();
    u.setLaw('maxGenome', 8);
    u.setLaw('minGenome', 4);
    const notes = u.events.filter((e) => e.kind === 'intervention').slice(-2);
    for (const e of notes) expect(e.detail).toContain('Existing genomes keep their length; the limit applies to new copies.');
    u.setLaw('eatMax', 40);
    expect(u.events[u.events.length - 1].detail).not.toContain('Existing genomes');
  });

  it('old genomes stay and breed at their old length, but can no longer grow', () => {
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
    expect(violations(u, undefined, { skipGenomeBounds: true })).toEqual([]);
  });
});

describe('D11 (fixed) node energy cannot overflow', () => {
  it('energyPerCell is clamped to 1..10000 at creation', () => {
    const n = 16 * 16;
    expect(Universe.create(cfg({ energyPerCell: 10_000_000 })).initialEnergy).toBe(10000 * n);
    expect(Universe.create(cfg({ energyPerCell: 10000 })).initialEnergy).toBe(10000 * n);
    expect(Universe.create(cfg({ energyPerCell: 0 })).initialEnergy).toBe(n);
    expect(Universe.create(cfg({ energyPerCell: -5 })).initialEnergy).toBe(n);
    expect(Universe.create(cfg({ energyPerCell: NaN })).initialEnergy).toBe(n);
    expect(Universe.create(cfg({ energyPerCell: 150.9 })).initialEnergy).toBe(150 * n);
    for (const e of [10_000_000, 0, NaN]) {
      const u = Universe.create(cfg({ seed: 'clamped', energyPerCell: e }));
      stepChecked(u, 100);
    }
  });

  it('injectEnergy never raises a node above 1e9, logs only what it really added, and refuses when nothing fits', () => {
    const u = Universe.create(cfg({ seed: 'overflow', size: 64, energyPerCell: 10000, primordialCount: 0 }));
    expect(u.initialEnergy).toBe(40_960_000);
    let rounds = 0;
    let last = { ok: true } as { ok: boolean; reason?: string };
    while (last.ok && rounds < 100) {
      const before = u.totals.creatorInjected;
      const cell = u.cells[0];
      last = u.injectEnergy(0, 0, 0, 1e12);
      const added = u.totals.creatorInjected - before;
      expect(u.cells[0] - cell).toBe(added);
      expect(u.cells[0]).toBeLessThanOrEqual(1_000_000_000);
      expect(violations(u)).toEqual([]);
      if (last.ok) expect(added).toBeGreaterThan(0);
      else expect(added).toBe(0);
      rounds++;
    }
    expect(last.ok).toBe(false);
    expect(last.reason).toBeTruthy();
    expect(u.cells[0]).toBe(1_000_000_000);
    expect(rounds).toBeGreaterThan(20);
    // A full node next to nodes with room: only the room is used and only that is logged.
    const before = u.totals.creatorInjected;
    const total = u.totalEnergy();
    expect(u.injectEnergy(0, 0, 1, 5000).ok).toBe(true);
    expect(u.cells[0]).toBe(1_000_000_000);
    expect(u.totals.creatorInjected - before).toBe(4000);
    expect(u.totalEnergy() - total).toBe(4000);
    stepChecked(u, 20);
  });
});

describe('the founders/spawned identity can be checked from a snapshot alone', () => {
  const holds = (s: Snapshot) => s.totals.founders + s.totals.spawned + s.totals.births - s.totals.deaths === s.organisms.length;

  it('holds in every snapshot of a history with births, deaths, spawns, smitings and an extinction', () => {
    const u = Universe.create(cfg({ seed: 'identity', size: 8, primordialCount: 60, mutationRate: 0.05 }));
    expect(u.totals.founders).toBeLessThan(60);
    expect(holds(u.snapshot())).toBe(true);
    let spawned = 0;
    for (let i = 0; i < 1200; i++) {
      if (i % 40 === 5 && u.spawn(i, i * 3, [OP.EAT, OP.REPLICATE, OP.ATTACK, OP.MOVE], 800).ok) spawned++;
      if (i % 40 === 6) u.spawn(u.orgs[0]?.x ?? 0, u.orgs[0]?.y ?? 0, null, 800); // refused when occupied
      if (i % 90 === 7 && u.orgs.length) u.smite(u.orgs[u.orgs.length - 1].id);
      if (i === 800) u.setLaw('fluxFraction', 0);
      u.step();
      const s = JSON.parse(json(u)) as Snapshot;
      if (!holds(s)) throw new Error(`identity broken at t=${u.tick}`);
      expect(s.totals.spawned).toBe(spawned);
      expect(s.totals.starved + s.totals.killed + s.totals.smitten).toBe(s.totals.deaths);
    }
    expect(spawned).toBeGreaterThan(10);
    expect(u.totals.smitten).toBeGreaterThan(5);
    expect(u.totals.births).toBeGreaterThan(100);
    // And it survives the round trip and a branch.
    const r = Universe.restore(JSON.parse(json(u)) as Snapshot);
    expect(r.totals.founders).toBe(u.totals.founders);
    expect(r.totals.spawned).toBe(spawned);
    const b = Universe.branch(u.snapshot(), 'elsewhere');
    for (let i = 0; i < 100; i++) b.step();
    expect(holds(b.snapshot())).toBe(true);
  });

  it('a refused spawn is not counted', () => {
    const u = Universe.create(cfg({ seed: 'refused', interventionLevel: 'messages' }));
    u.spawn(0, 0, null, 100);
    expect(u.totals.spawned).toBe(0);
    const v = Universe.create(cfg({ seed: 'refused' }));
    const o = v.orgs[0];
    v.spawn(o.x, o.y, null, 100);
    v.spawn(0, 0, [OP.EAT], 100);
    v.spawn(NaN, 0, null, 100);
    expect(v.totals.spawned).toBe(0);
    expect(holds(v.snapshot())).toBe(true);
  });
});

describe('branching is an intervention and obeys the intervention level', () => {
  it("is refused on an 'observer' universe, which is left untouched", () => {
    const u = Universe.create(cfg({ seed: 'observed', interventionLevel: 'observer', mutationRate: 0.03 }));
    for (let i = 0; i < 50; i++) u.step();
    const s = u.snapshot();
    const frozen = JSON.stringify(s);
    expect(() => Universe.branch(s, 'other')).toThrow(/observation/);
    expect(() => Universe.branch(JSON.parse(frozen) as Snapshot, 'other')).toThrow(/observation/);
    expect(JSON.stringify(s)).toBe(frozen);
    expect(json(u)).toBe(frozen);
    expect(u.totals.interventions).toBe(0);
    // Restoring it (which changes nothing) is still allowed.
    expect(json(Universe.restore(s))).toBe(frozen);
  });

  it("is allowed on 'messages' and 'full' universes, and is logged there as one creator intervention", () => {
    for (const level of ['messages', 'full'] as const) {
      const u = Universe.create(cfg({ seed: 'branchable', interventionLevel: level }));
      for (let i = 0; i < 50; i++) u.step();
      const b = Universe.branch(u.snapshot(), 'other');
      expect(b.totals.interventions).toBe(1);
      expect(b.events[b.events.length - 1].source).toBe('creator');
      expect(b.branchedAt).toBe(50);
      expect(u.totals.interventions).toBe(0);
    }
  });
});

describe('notes: documented behaviour that may surprise', () => {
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

  it('the primordial genome is unchanged by any of the fixes', () => {
    expect(PRIMORDIAL_GENOME).toEqual([OP.EAT, OP.REPLICATE, OP.RAND, OP.IF_NZ, OP.TURN_R, OP.MOVE]);
  });
});
