/**
 * Claims 7 and 8: every recorded discovery corresponds to something that
 * happened in the cycle it is dated, and new behaviour comes from mutation
 * and from nothing else: not from the passage of time, not from narration.
 */
import { describe, expect, it } from 'vitest';
import { ACT, OP, PRIMORDIAL_GENOME, Universe, type Discovery, type Snapshot, type Totals } from '../src/engine';
import { E, N, cfg, lab, put } from './helpers';

const SENSES: number[] = [OP.SENSE_HERE, OP.SENSE_AHEAD, OP.SENSE_ORG, OP.SENSE_SIGNAL, OP.SENSE_SELF];

/** The counter that must go from zero to non-zero in the very cycle a discovery is dated. */
const EVIDENCE: Record<string, (t: Totals) => number> = {
  replication: (t) => t.births,
  mutation: (t) => t.mutations,
  cooperation: (t) => t.acts[ACT.SHARE],
  kill: (t) => t.killed,
  signal: (t) => t.acts[ACT.EMIT],
};

/**
 * Steps a universe one cycle at a time and cross-examines every discovery
 * the moment it appears. Returns the discoveries made.
 */
function audit(u: Universe, cycles: number): Discovery[] {
  let seen = u.discoveries.length;
  let everHeard = false;
  for (let i = 0; i < cycles; i++) {
    const before: Totals = JSON.parse(JSON.stringify(u.totals));
    const nextIdBefore = u.nextId;
    const died = new Map<number, { signalsHeard: number; mem: number[]; energyGiven: number; energyStolen: number; generation: number; length: number }>();
    u.onDeath = (o) => died.set(o.id, { signalsHeard: o.signalsHeard, mem: o.mem.slice(), energyGiven: o.energyGiven, energyStolen: o.energyStolen, generation: o.generation, length: o.genome.length });
    u.step();
    const after = u.totals;

    // Completeness: the first time a counter leaves zero, the discovery is recorded that cycle.
    for (const [key, read] of Object.entries(EVIDENCE)) {
      if (read(before) === 0 && read(after) > 0) expect(u.discoveries.slice(seen).map((d) => d.key), `${key} at t=${u.tick}`).toContain(key);
    }

    for (const d of u.discoveries.slice(seen)) {
      const where = `${d.key} at t=${u.tick}`;
      expect(d.tick, where).toBe(u.tick);
      expect(d.organismId, where).toBeGreaterThan(0);
      expect(d.organismId, where).toBeLessThan(u.nextId);
      const alive = u.byId.get(d.organismId);
      const o = alive ?? died.get(d.organismId);
      // The discoverer existed during this cycle: it is alive now or died in it.
      expect(o, where).toBeTruthy();
      if (alive) expect(alive.speciesId, where).toBe(d.speciesId);

      const evidence = EVIDENCE[d.key];
      if (evidence) {
        expect(evidence(before), where).toBe(0);
        expect(evidence(after), where).toBeGreaterThan(0);
      }
      const info = alive ? { signalsHeard: alive.signalsHeard, mem: alive.mem, energyGiven: alive.energyGiven, energyStolen: alive.energyStolen, generation: alive.generation, length: alive.genome.length } : died.get(d.organismId)!;
      switch (d.key) {
        case 'communication':
          expect(info.signalsHeard, where).toBeGreaterThan(0);
          expect(before.acts[ACT.EMIT] + after.acts[ACT.EMIT], where).toBeGreaterThan(0);
          expect(u.discoveries.map((x) => x.key), where).toContain('signal');
          break;
        case 'memory':
          expect(info.mem.some((v) => v !== 0), where).toBe(true);
          break;
        case 'kin-cooperation':
        case 'altruism':
          expect(info.energyGiven, where).toBeGreaterThan(0);
          expect(after.acts[ACT.SHARE], where).toBeGreaterThan(0);
          break;
        case 'predation':
          // The discoverer itself holds energy it took, and an attack was counted this cycle.
          expect(info.energyStolen, where).toBeGreaterThan(0);
          expect(after.acts[ACT.ATTACK], where).toBeGreaterThan(before.acts[ACT.ATTACK]);
          break;
        case 'kill':
          expect(after.acts[ACT.ATTACK], where).toBeGreaterThan(0);
          break;
        case 'mutation':
          // The mutant was born this very cycle.
          expect(d.organismId, where).toBeGreaterThanOrEqual(nextIdBefore);
          break;
        case 'creator-heard':
          expect(u.totals.interventions, where).toBeGreaterThan(0);
          break;
        default:
          if (d.key.startsWith('generation-')) {
            expect(info.generation, where).toBe(Number(d.key.slice(11)));
            expect(d.organismId, where).toBeGreaterThanOrEqual(nextIdBefore);
          } else if (d.key.startsWith('genome-')) {
            expect(info.length, where).toBeGreaterThanOrEqual(Number(d.key.slice(7)));
            expect(d.organismId, where).toBeGreaterThanOrEqual(nextIdBefore);
          } else if (!evidence) {
            throw new Error(`unknown discovery ${d.key}`);
          }
      }
      // Each discovery is also in the chronicle, attributed to the universe, not the creator.
      const e = u.events.find((x) => x.kind === 'discovery' && x.title === d.title);
      expect(e, where).toBeTruthy();
      expect(e!.source).toBe('universe');
      expect(e!.tick).toBe(d.tick);
    }
    seen = u.discoveries.length;
    if (u.orgs.some((o) => o.signalsHeard > 0)) everHeard = true;
    if (everHeard) expect(u.discoveries.map((d) => d.key)).toContain('communication');
    // Completeness for predation: once any living organism holds stolen energy, it has been recorded.
    if (u.orgs.some((o) => o.energyStolen > 0)) expect(u.discoveries.map((d) => d.key)).toContain('predation');
  }
  u.onDeath = null;
  const keys = u.discoveries.map((d) => d.key);
  expect(new Set(keys).size).toBe(keys.length);
  // Recorded in the order they happened.
  for (let i = 1; i < u.discoveries.length; i++) expect(u.discoveries[i].tick).toBeGreaterThanOrEqual(u.discoveries[i - 1].tick);
  return u.discoveries;
}

describe('discoveries are authentic', () => {
  it('each one is dated to the cycle its evidence first appears, in several evolving universes', () => {
    const all = new Set<string>();
    for (const seed of ['d1', 'd2', 'd3', 'd4']) {
      const u = Universe.create(cfg({ seed, size: 20, mutationRate: 0.05 }));
      for (const d of audit(u, 1500)) all.add(d.key);
      expect(u.discoveries.map((d) => d.key)).not.toContain('creator-heard');
    }
    // The audit actually saw the interesting ones.
    for (const key of ['replication', 'mutation', 'predation', 'kill', 'cooperation', 'signal', 'communication', 'generation-10', 'genome-12']) expect(all, key).toContain(key);
  });

  it('with mutation off, nothing but replication and the passing of generations is ever discovered', () => {
    for (const seed of ['still-a', 'still-b', 'still-c']) {
      const u = Universe.create(cfg({ seed, mutationRate: 0 }));
      const found = audit(u, 3000).map((d) => d.key);
      expect(found).toContain('replication');
      for (const key of found) expect(key === 'replication' || key.startsWith('generation-'), key).toBe(true);
      expect(u.totals.acts[ACT.SHARE] + u.totals.acts[ACT.ATTACK] + u.totals.acts[ACT.EMIT]).toBe(0);
      expect(u.totals.killed).toBe(0);
    }
  });

  const bans: Array<[string, number[], string[]]> = [
    ['ATTACK', [OP.ATTACK], ['predation', 'kill']],
    ['SHARE', [OP.SHARE], ['cooperation', 'kin-cooperation', 'altruism']],
    ['EMIT', [OP.EMIT], ['signal', 'communication']],
    ['SENSE_SIGNAL', [OP.SENSE_SIGNAL], ['communication', 'creator-heard']],
    ['LOAD', [OP.LOAD], ['memory']],
    ['STORE', [OP.STORE], ['memory']],
    ['REPLICATE', [OP.REPLICATE], ['replication', 'mutation', 'generation-10', 'genome-12']],
  ];
  const control = (seed: string) => Universe.create(cfg({ seed, size: 20, mutationRate: 0.1 }));

  it('the control universes (nothing forbidden) do make these discoveries', () => {
    const found = new Set<string>();
    for (const seed of ['ban-a', 'ban-b', 'ban-c']) {
      const u = control(seed);
      for (let i = 0; i < 2500; i++) u.step();
      for (const d of u.discoveries) found.add(d.key);
    }
    for (const [, , keys] of bans) for (const key of keys) if (key !== 'creator-heard') expect(found, key).toContain(key);
  });

  for (const [name, ops, keys] of bans) {
    it(`cannot fire where ${name} is forbidden: ${keys.join(', ')}`, () => {
      for (const seed of ['ban-a', 'ban-b', 'ban-c']) {
        const u = control(seed);
        for (const op of ops) u.setOpEnabled(op, false);
        // A message from the creator must not help either, unless SENSE_SIGNAL itself is the thing forbidden.
        u.sendMessage(9, 0, 0, -1);
        for (let i = 0; i < 2500; i++) u.step();
        const found = u.discoveries.map((d) => d.key);
        for (const key of keys) expect(found, `${seed}: ${key}`).not.toContain(key);
      }
    });
  }

  it("'communication' needs two different organisms; reading one's own signal is not communication", () => {
    const u = lab();
    const o = put(u, 2, 2, [OP.LIT, 5, OP.EMIT, OP.SENSE_SIGNAL, OP.NOP, OP.NOP, OP.RESTART], 500, E);
    for (let i = 0; i < 30; i++) u.step();
    expect(o.r0).not.toBe(0);
    expect(o.signalsHeard).toBe(0);
    expect(u.discoveries.map((d) => d.key)).toEqual(['signal']);
  });

  it("'creator-heard' fires only when an organism really reads a creator message, never just because one was sent", () => {
    const deaf = Universe.create(cfg({ seed: 'deaf', mutationRate: 0 }));
    deaf.sendMessage(7, 0, 0, -1);
    for (let i = 0; i < 500; i++) {
      deaf.step();
      if (i % 100 === 0) deaf.sendMessage(7, 0, 0, -1);
    }
    expect(deaf.orgs.length).toBeGreaterThan(10);
    expect(deaf.discoveries.map((d) => d.key)).not.toContain('creator-heard');

    const u = lab({ stepBudget: 1 });
    const o = put(u, 2, 2, [OP.SENSE_SIGNAL, OP.NOP], 500, E);
    u.step();
    u.step();
    expect(u.discoveries).toEqual([]);
    u.sendMessage(7, 2, 2, 0);
    u.step();
    expect(u.discoveries.map((d) => [d.key, d.tick, d.organismId])).toEqual([['creator-heard', 3, o.id]]);
    expect(o.creatorSignalsHeard).toBe(1);
  });

  it("'memory' fires on a non-zero LOAD and not on a zero one", () => {
    const zero = lab();
    put(zero, 2, 2, [OP.LOAD, OP.STORE, OP.LOAD, OP.NOP], 500, E);
    for (let i = 0; i < 10; i++) zero.step();
    expect(zero.discoveries).toEqual([]);

    const u = lab({ stepBudget: 1 });
    const o = put(u, 2, 2, [OP.INC, OP.STORE, OP.ZERO, OP.LOAD, OP.NOP], 500, E);
    for (let i = 0; i < 3; i++) u.step();
    expect(u.discoveries).toEqual([]);
    u.step();
    expect(o.r0).toBe(1);
    expect(u.discoveries.map((d) => [d.key, d.tick, d.organismId])).toEqual([['memory', 4, o.id]]);
  });

  it("'kin-cooperation' and 'altruism' are told apart by descent", () => {
    const kin = lab();
    put(kin, 2, 2, [OP.SHARE, OP.NOP], 100, E);
    put(kin, 3, 2, [OP.SHARE, OP.NOP], 100, N);
    kin.step();
    expect(kin.discoveries.map((d) => d.key).sort()).toEqual(['cooperation', 'kin-cooperation']);

    const strangers = lab();
    put(strangers, 2, 2, [OP.SHARE, OP.NOP], 100, E);
    put(strangers, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 100, N);
    strangers.step();
    expect(strangers.discoveries.map((d) => d.key).sort()).toEqual(['altruism', 'cooperation']);
  });

  it('a discovery is made once: saving and resuming neither loses nor repeats it', () => {
    const u = Universe.create(cfg({ seed: 'once', size: 20, mutationRate: 0.05 }));
    for (let i = 0; i < 800; i++) u.step();
    const first = JSON.stringify(u.discoveries);
    expect(u.discoveries.length).toBeGreaterThan(5);
    const r = Universe.restore(JSON.parse(JSON.stringify(u.snapshot())) as Snapshot);
    for (let i = 0; i < 800; i++) r.step();
    expect(JSON.stringify(r.discoveries.slice(0, u.discoveries.length))).toBe(first);
    const keys = r.discoveries.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('emergence comes from mutation, not from the clock', () => {
  const seeds = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'];
  const horizon = 4000;

  it('with mutation, the dominant species differs from the primordial one in most universes', () => {
    let changed = 0;
    let longer = 0;
    for (const seed of seeds) {
      const u = Universe.create(cfg({ seed, mutationRate: 0.02 }));
      for (let i = 0; i < horizon; i++) u.step();
      expect(u.orgs.length).toBeGreaterThan(0);
      const top = u.topSpecies(1)[0];
      if (top.genome.join() !== PRIMORDIAL_GENOME.join()) changed++;
      if (u.orgs.some((o) => o.genome.length > PRIMORDIAL_GENOME.length)) longer++;
      // The dominant genome is really carried by living organisms.
      expect(u.orgs.filter((o) => Array.from(o.genome).join() === top.genome.join()).length).toBe(top.count);
    }
    expect(changed).toBeGreaterThan(seeds.length / 2);
    expect(longer).toBeGreaterThan(seeds.length / 2);
  });

  it('sensing, attacking, sharing and signalling appear with mutation and never without it, in the same universes', () => {
    let withSensing = 0;
    for (const seed of seeds) {
      const mutating = Universe.create(cfg({ seed, mutationRate: 0.02 }));
      const frozen = Universe.create(cfg({ seed, mutationRate: 0 }));
      for (let i = 0; i < horizon; i++) {
        mutating.step();
        frozen.step();
      }
      expect(frozen.totals.acts[ACT.SHARE]).toBe(0);
      expect(frozen.totals.acts[ACT.ATTACK]).toBe(0);
      expect(frozen.totals.acts[ACT.EMIT]).toBe(0);
      expect(frozen.orgs.some((o) => o.genome.some((op) => SENSES.includes(op)))).toBe(false);
      expect(frozen.orgs.length).toBeGreaterThan(0);

      expect(mutating.totals.acts[ACT.ATTACK]).toBeGreaterThan(0);
      expect(mutating.totals.acts[ACT.SHARE]).toBeGreaterThan(0);
      expect(mutating.totals.acts[ACT.EMIT]).toBeGreaterThan(0);
      if (mutating.orgs.some((o) => o.genome.some((op) => SENSES.includes(op)))) withSensing++;
    }
    expect(withSensing).toBeGreaterThan(seeds.length / 2);
  });

  it('every living genome descends from a founder through recorded parents', () => {
    const u = Universe.create(cfg({ seed: 'descent', mutationRate: 0.05 }));
    const founders = new Set(u.orgs.map((o) => o.id));
    const parentOf = new Map<number, number>();
    for (let i = 0; i < 1500; i++) {
      const next = u.nextId;
      u.step();
      for (const o of u.orgs) {
        if (o.id >= next) {
          parentOf.set(o.id, o.parentId);
          expect(o.birthTick).toBe(u.tick);
          expect(o.parentId).toBeLessThan(next);
        }
      }
    }
    for (const o of u.orgs) {
      let id = o.id;
      let depth = 0;
      while (parentOf.has(id)) {
        id = parentOf.get(id)!;
        depth++;
      }
      // Some ancestors were born and died between two looks; where the chain is complete it must end at the founder.
      if (founders.has(id)) {
        expect(o.founderId).toBe(id);
        expect(o.generation).toBe(depth);
      }
      expect(founders.has(o.founderId)).toBe(true);
      expect(o.ancestry.length).toBe(Math.min(12, o.generation));
      if (o.generation > 0) expect(o.ancestry[0]).toBe(o.parentId);
    }
  });

  it('the laws do not depend on what time it is: the same state a million cycles later has the same future', () => {
    const u = Universe.create(cfg({ seed: 'timeless', size: 20, mutationRate: 0.05 }));
    for (let i = 0; i < 600; i++) u.step();
    const s = JSON.parse(JSON.stringify(u.snapshot())) as Snapshot;
    const later = JSON.parse(JSON.stringify(s)) as Snapshot;
    later.tick += 1_000_007;
    const a = Universe.restore(s);
    const b = Universe.restore(later);
    const physical = (x: Universe) => {
      const p = x.snapshot();
      return JSON.stringify([
        p.rng,
        p.reservoir,
        p.cells,
        p.signal,
        p.signalTTL,
        p.totals,
        p.discoveries.map((d) => [d.key, d.organismId]),
        p.organisms.map((o) => [o.id, o.x, o.y, o.dir, o.energy, o.age, o.genome, o.ip, o.r0, o.r1, o.mem, o.generation]),
      ]);
    };
    for (let i = 0; i < 1500; i++) {
      a.step();
      b.step();
    }
    expect(b.tick - a.tick).toBe(1_000_007);
    expect(physical(b)).toBe(physical(a));
    expect(a.totals.births).toBeGreaterThan(u.totals.births + 500);
  });

  it('a young universe and an old one treat the same hand-written organism identically', () => {
    // If any capability were unlocked by age, a genome using all of them would behave differently at t=0 and at t=50,000.
    const genome = [OP.SENSE_ORG, OP.IF_NZ, OP.ATTACK, OP.SENSE_HERE, OP.IF_NZ, OP.EAT, OP.LIT, 3, OP.EMIT, OP.SENSE_SIGNAL, OP.STORE, OP.LOAD, OP.SHARE, OP.REPLICATE, OP.MOVE];
    const run = (startTick: number) => {
      const u = lab({ seed: 'age' });
      u.setLaw('fluxFraction', 0.01);
      const s = u.snapshot();
      s.tick = startTick;
      const v = Universe.restore(s);
      put(v, 2, 2, genome, 1500, E);
      put(v, 3, 2, genome, 1500, N);
      for (let i = 0; i < 400; i++) v.step();
      return JSON.stringify([v.totals.acts, v.totals.births, v.totals.deaths, v.discoveries.map((d) => [d.key, d.tick - startTick]), v.orgs.map((o) => [o.x, o.y, o.energy])]);
    };
    const young = run(0);
    expect(run(50_000)).toBe(young);
    expect(JSON.parse(young)[0].every((n: number) => n > 0)).toBe(true);
  });
});
