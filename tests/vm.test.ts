/**
 * Claim 5: the virtual machine is sealed and bounded, and every instruction
 * does what OP_INFO says it does. Each test builds a small situation by hand
 * in an empty, dark universe (see `lab` in helpers.ts).
 */
import { describe, expect, it } from 'vitest';
import { ACT, DEFAULT_LAWS, NUM_OPS, OP, OP_INFO, OP_NAMES, PRIMORDIAL_GENOME, Universe, disassemble, type Organism } from '../src/engine';
import { E, N, S, W, cfg, dissipated, expectSound, feed, lab, ledger, prng, put, stepChecked, violations } from './helpers';

const L = DEFAULT_LAWS;

/** Runs exactly `budget` instructions of a genome (fewer if it reaches a physical action). */
function exec(genome: number[], budget: number, prepare?: (o: Organism, u: Universe) => void): { o: Organism; u: Universe } {
  const u = lab({ stepBudget: budget });
  const o = put(u, 2, 2, genome, 500, E);
  prepare?.(o, u);
  u.step();
  expectSound(u);
  return { o, u };
}

describe('the instruction set is what it says it is', () => {
  it('has 27 instructions, all named and described, and the primordial genome uses only four kinds of action', () => {
    expect(NUM_OPS).toBe(27);
    expect(OP_INFO.length).toBe(NUM_OPS);
    expect(Object.keys(OP).length).toBe(NUM_OPS);
    for (const [name, code] of Object.entries(OP)) expect(OP_NAMES[code]).toBe(name);
    expect(PRIMORDIAL_GENOME).toEqual([OP.EAT, OP.REPLICATE, OP.RAND, OP.IF_NZ, OP.TURN_R, OP.MOVE]);
    // The primordial organism senses nothing, attacks nobody, shares nothing, says nothing, remembers nothing.
    for (const op of [OP.SENSE_HERE, OP.SENSE_AHEAD, OP.SENSE_ORG, OP.SENSE_SIGNAL, OP.SENSE_SELF, OP.SHARE, OP.ATTACK, OP.EMIT, OP.STORE, OP.LOAD]) {
      expect(PRIMORDIAL_GENOME).not.toContain(op);
    }
  });

  it('NOP does nothing', () => {
    const u = lab();
    const o = put(u, 2, 2, [OP.NOP, OP.NOP, OP.NOP], 500, E);
    const before = JSON.stringify({ ...u.detailOf(o), ip: 0, age: 0 });
    u.step();
    expect(u.totals.instructions).toBe(L.stepBudget);
    expect(JSON.stringify({ ...u.detailOf(o), ip: 0, age: 0 })).toBe(before);
    expect(o.age).toBe(1);
    expect(o.ip).toBe(L.stepBudget % 3);
  });

  it('SENSE_HERE reads the energy on the current node without taking it', () => {
    const { o, u } = exec([OP.SENSE_HERE, OP.NOP], 1, (_, u) => feed(u, 2, 2, 77));
    expect(o.r0).toBe(77);
    expect(u.cells[2 * 8 + 2]).toBe(77);
    expect(o.energy).toBe(500);
  });

  it('SENSE_AHEAD reads the node in front, for each heading, across the edge of the torus', () => {
    const amounts = { [N]: 11, [E]: 22, [S]: 33, [W]: 44 } as Record<number, number>;
    for (const dir of [N, E, S, W]) {
      const u = lab({ stepBudget: 1 });
      // Organism in the corner (7, 0): north of it is (7, 7), east of it is (0, 0).
      feed(u, 7, 7, amounts[N]);
      feed(u, 0, 0, amounts[E]);
      feed(u, 7, 1, amounts[S]);
      feed(u, 6, 0, amounts[W]);
      const o = put(u, 7, 0, [OP.SENSE_AHEAD, OP.NOP], 500, dir);
      u.step();
      expect(o.r0).toBe(amounts[dir]);
    }
  });

  it('SENSE_ORG: 0 for an empty node, 1 for a stranger, 2 for kin', () => {
    const empty = exec([OP.SENSE_ORG, OP.NOP], 1);
    expect(empty.o.r0).toBe(0);
    // r0 is really overwritten with 0, not just left alone.
    expect(exec([OP.SENSE_ORG, OP.NOP], 1, (o) => (o.r0 = 9)).o.r0).toBe(0);

    const stranger = exec([OP.SENSE_ORG, OP.NOP], 1, (_, u) => put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 500, W));
    expect(stranger.o.r0).toBe(1);

    const kin = exec([OP.SENSE_ORG, OP.NOP], 1, (_, u) => put(u, 3, 2, [OP.SENSE_ORG, OP.NOP], 500, E));
    expect(kin.o.r0).toBe(2);

    // Only the node ahead counts: a neighbour to the side is not seen.
    const beside = exec([OP.SENSE_ORG, OP.NOP], 1, (_, u) => put(u, 2, 3, [OP.SENSE_ORG, OP.NOP], 500, E));
    expect(beside.o.r0).toBe(0);
  });

  it('SENSE_ORG: a mutated child is still kin to its parent, and the parent to it', () => {
    let tested = 0;
    for (let s = 0; s < 40 && tested < 3; s++) {
      const u = lab({ seed: `kin${s}` });
      u.setLaw('mutationRate', 0.5);
      const parent = put(u, 2, 2, [OP.REPLICATE, OP.SENSE_ORG, OP.TURN_R, OP.TURN_R, OP.SENSE_ORG, OP.NOP], 900, E);
      u.step();
      const child = u.orgs.find((o) => o.parentId === parent.id);
      if (!child || child.speciesId === parent.speciesId) continue;
      tested++;
      child.dir = W; // facing its parent
      const cg = Array.from(child.genome);
      u.setLaw('stepBudget', 1);
      parent.ip = 1;
      // Make the child's next instruction a SENSE_ORG wherever one is, or skip the child-side check.
      const at = cg.indexOf(OP.SENSE_ORG);
      if (at >= 0 && (at === 0 || cg[at - 1] !== OP.LIT)) child.ip = at;
      u.step();
      expect(parent.r0).toBe(2);
      if (at >= 0 && (at === 0 || cg[at - 1] !== OP.LIT)) expect(child.r0).toBe(2);
    }
    expect(tested).toBeGreaterThan(0);
  });

  it('SENSE_SIGNAL reads 0 where nothing is written and the value where the creator wrote one', () => {
    expect(exec([OP.SENSE_SIGNAL, OP.NOP], 1, (o) => (o.r0 = 5)).o.r0).toBe(0);
    const heard = exec([OP.SENSE_SIGNAL, OP.NOP], 1, (_, u) => u.sendMessage(42, 2, 2, 0));
    expect(heard.o.r0).toBe(42);
    expect(heard.o.creatorSignalsHeard).toBe(1);
    expect(heard.o.signalsHeard).toBe(0);
    // A message one node away is not heard.
    expect(exec([OP.SENSE_SIGNAL, OP.NOP], 1, (_, u) => u.sendMessage(42, 3, 2, 0)).o.r0).toBe(0);
  });

  it('SENSE_SELF reads own energy', () => {
    expect(exec([OP.SENSE_SELF, OP.NOP], 1).o.r0).toBe(500);
  });

  it('TURN_L and TURN_R rotate by a quarter turn and cost nothing', () => {
    expect(exec([OP.TURN_L, OP.NOP], 1).o.dir).toBe(N);
    expect(exec([OP.TURN_R, OP.NOP], 1).o.dir).toBe(S);
    expect(exec([OP.TURN_L, OP.NOP], 1, (o) => (o.dir = N)).o.dir).toBe(W);
    expect(exec([OP.TURN_R, OP.NOP], 1, (o) => (o.dir = W)).o.dir).toBe(N);
    const four = exec([OP.TURN_R, OP.TURN_R, OP.TURN_R, OP.TURN_R], 4);
    expect(four.o.dir).toBe(E);
    expect(four.o.energy).toBe(500);
    expect([four.o.x, four.o.y]).toEqual([2, 2]);
  });

  it('MOVE goes to the node ahead for moveCost, wrapping around the torus', () => {
    const { o, u } = exec([OP.MOVE, OP.NOP], 12);
    expect([o.x, o.y]).toEqual([3, 2]);
    expect(o.energy).toBe(500 - L.moveCost);
    expect(dissipated(u)).toBe(L.moveCost);
    expect(o.acts[ACT.MOVE]).toBe(1);
    expect(u.grid[2 * 8 + 2]).toBeNull();
    expect(u.grid[2 * 8 + 3]).toBe(o);
    // A physical action ends the cycle: only one instruction ran.
    expect(u.totals.instructions).toBe(1);

    const cases: Array<[number, number, number, number, number]> = [
      [7, 3, E, 0, 3],
      [0, 3, W, 7, 3],
      [3, 0, N, 3, 7],
      [3, 7, S, 3, 0],
    ];
    for (const [x, y, dir, nx, ny] of cases) {
      const v = lab();
      const m = put(v, x, y, [OP.MOVE, OP.NOP], 500, dir);
      v.step();
      expect([m.x, m.y]).toEqual([nx, ny]);
      expectSound(v);
    }
  });

  it('MOVE into an occupied node fails: nobody moves, the mover pays failCost', () => {
    const u = lab();
    const a = put(u, 2, 2, [OP.MOVE, OP.NOP], 500, E);
    const b = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 500, E);
    u.step();
    expect([a.x, a.y, b.x, b.y]).toEqual([2, 2, 3, 2]);
    expect(a.energy).toBe(500 - L.failCost);
    expect(a.acts[ACT.MOVE]).toBe(0);
    expectSound(u);
  });

  it('EAT absorbs min(eatMax, what is there, room left) from the current node only', () => {
    const plenty = exec([OP.EAT, OP.NOP], 12, (_, u) => {
      feed(u, 2, 2, 100);
      feed(u, 3, 2, 100);
    });
    expect(plenty.o.energy).toBe(500 + L.eatMax);
    expect(plenty.u.cells[2 * 8 + 2]).toBe(100 - L.eatMax);
    expect(plenty.u.cells[2 * 8 + 3]).toBe(100);
    expect(plenty.o.energyEaten).toBe(L.eatMax);
    expect(plenty.o.acts[ACT.EAT]).toBe(1);

    const scraps = exec([OP.EAT, OP.NOP], 12, (_, u) => feed(u, 2, 2, 7));
    expect(scraps.o.energy).toBe(507);
    expect(scraps.u.cells[2 * 8 + 2]).toBe(0);

    const nothing = exec([OP.EAT, OP.NOP], 12);
    expect(nothing.o.energy).toBe(500 - L.failCost);
    expect(nothing.o.acts[ACT.EAT]).toBe(0);

    const nearlyFull = exec([OP.EAT, OP.NOP], 12, (o, u) => {
      feed(u, 2, 2, 100);
      u.smite(o.id);
      put(u, 2, 2, [OP.EAT, OP.NOP], L.energyCap - 4, E);
    });
    const full = nearlyFull.u.orgs[0];
    expect(full.energy).toBe(L.energyCap);
  });

  it('SHARE gives shareFraction of own energy to the organism ahead, for shareCost', () => {
    const u = lab();
    const giver = put(u, 2, 2, [OP.SHARE, OP.NOP], 100, E);
    const taker = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 50, N);
    u.step();
    const gift = Math.floor(100 * L.shareFraction);
    expect(giver.energy).toBe(100 - L.shareCost - gift);
    expect(taker.energy).toBe(50 + gift);
    expect(giver.energyGiven).toBe(gift);
    expect(taker.energyReceived).toBe(gift);
    expect(dissipated(u)).toBe(L.shareCost);
    expect(giver.acts[ACT.SHARE]).toBe(1);
    expect(giver.recent).toEqual([{ t: 1, k: 'gave', other: taker.id }]);
    expect(taker.recent).toEqual([{ t: 1, k: 'received', other: giver.id }]);
    expectSound(u);
  });

  it('SHARE with nobody ahead, or with a full recipient, fails for failCost', () => {
    const alone = exec([OP.SHARE, OP.NOP], 12);
    expect(alone.o.energy).toBe(500 - L.failCost);
    expect(alone.o.acts[ACT.SHARE]).toBe(0);
    expect(alone.o.energyGiven).toBe(0);

    const u = lab();
    const giver = put(u, 2, 2, [OP.SHARE, OP.NOP], 100, E);
    const taker = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], L.energyCap, N);
    u.step();
    expect(giver.energy).toBe(100 - L.failCost);
    expect(taker.energy).toBe(L.energyCap);
    expect(u.discoveries.map((d) => d.key)).not.toContain('cooperation');
  });

  it('SHARE never fills the recipient beyond energyCap and never kills the giver', () => {
    const u = lab();
    const giver = put(u, 2, 2, [OP.SHARE, OP.NOP], 2000, E);
    const taker = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], L.energyCap - 10, N);
    u.step();
    expect(taker.energy).toBe(L.energyCap);
    expect(giver.energy).toBe(2000 - L.shareCost - 10);

    const v = lab();
    v.setLaw('shareFraction', 1);
    const all = put(v, 2, 2, [OP.SHARE, OP.NOP], 100, E);
    const other = put(v, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 50, N);
    v.step();
    expect(all.alive).toBe(true);
    expect(all.energy).toBe(1);
    expect(other.energy).toBe(50 + 100 - L.shareCost - 1);
    expectSound(v);
  });

  it('ATTACK takes attackSteal from the organism ahead; the attacker keeps attackEfficiency of it and the rest dissipates', () => {
    const u = lab();
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 100, N);
    u.step();
    const gain = Math.floor(L.attackSteal * L.attackEfficiency);
    expect(prey.energy).toBe(100 - L.attackSteal);
    expect(hunter.energy).toBe(100 - L.attackCost + gain);
    expect(dissipated(u)).toBe(L.attackCost + L.attackSteal - gain);
    expect(hunter.energyStolen).toBe(gain);
    expect(prey.energyLost).toBe(L.attackSteal);
    expect(prey.alive).toBe(true);
    expect(hunter.kills).toBe(0);
    expect(hunter.acts[ACT.ATTACK]).toBe(1);
    expect(hunter.recent).toEqual([{ t: 1, k: 'attacked', other: prey.id }]);
    expect(prey.recent).toEqual([{ t: 1, k: 'attackedBy', other: hunter.id }]);
    expectSound(u);
  });

  it('ATTACK kills an organism it empties: the victim leaves the grid and its memory is freed', () => {
    const u = lab();
    const led = { founders: 0, spawns: 2 };
    const hunter = put(u, 2, 2, [OP.ATTACK, OP.NOP], 100, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 30, N);
    expect(u.memUsed).toBe(5);
    u.step();
    expect(prey.alive).toBe(false);
    expect(prey.energy).toBe(0);
    expect(u.grid[2 * 8 + 3]).toBeNull();
    expect(u.inspect(prey.id)).toBeNull();
    expect(u.orgs).toEqual([hunter]);
    expect(u.memUsed).toBe(2);
    expect(hunter.energy).toBe(100 - L.attackCost + 15);
    expect(hunter.kills).toBe(1);
    expect(u.totals.killed).toBe(1);
    expect(u.totals.deaths).toBe(1);
    expectSound(u, led);
  });

  it('ATTACK at nothing fails for failCost; an attacker that cannot afford attackCost dies without touching its target', () => {
    const miss = exec([OP.ATTACK, OP.NOP], 12);
    expect(miss.o.energy).toBe(500 - L.failCost);
    expect(miss.o.acts[ACT.ATTACK]).toBe(0);

    const u = lab();
    const weak = put(u, 2, 2, [OP.ATTACK, OP.NOP], L.attackCost, E);
    const prey = put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 100, N);
    u.step();
    expect(weak.alive).toBe(false);
    expect(prey.energy).toBe(100);
    expect(u.totals.starved).toBe(1);
    expect(u.discoveries.map((d) => d.key)).not.toContain('predation');
    expectSound(u);
  });

  it('REPLICATE copies the genome into the node ahead, pays replBase + replPerInstr * length, and endows the child', () => {
    const u = lab();
    const genome = [OP.REPLICATE, OP.NOP, OP.INC];
    const parent = put(u, 2, 2, genome, 500, E);
    parent.mem[2] = 7;
    u.step();
    const child = u.grid[2 * 8 + 3]!;
    expect(child).not.toBeNull();
    const cost = L.replBase + L.replPerInstr * genome.length;
    const endow = Math.floor((500 - cost) * L.endowFraction);
    expect(child.energy).toBe(endow);
    expect(parent.energy).toBe(500 - cost - endow);
    expect(dissipated(u)).toBe(cost);
    expect(Array.from(child.genome)).toEqual(genome);
    expect(child.genome).not.toBe(parent.genome);
    expect(child.parentId).toBe(parent.id);
    expect(child.founderId).toBe(parent.id);
    expect(child.generation).toBe(1);
    expect(child.speciesId).toBe(parent.speciesId);
    expect(child.ancestry).toEqual([parent.id]);
    expect(child.mem).toEqual([0, 0, 7, 0]);
    expect(child.mem).not.toBe(parent.mem);
    expect([child.ip, child.r0, child.r1, child.age, child.birthTick]).toEqual([0, 0, 0, 0, 1]);
    expect(parent.offspring).toBe(1);
    expect(u.totals.births).toBe(1);
    expect(u.totals.mutations).toBe(0);
    expect(u.memUsed).toBe(6);
    // The newborn did not act in the cycle of its birth: only the parent's one instruction ran.
    expect(u.totals.instructions).toBe(1);
    expectSound(u, { founders: 0, spawns: 1 });
  });

  it('REPLICATE needs cost + 2 * minEndow; one unit short it fails for failCost', () => {
    const genome = [OP.REPLICATE, OP.NOP];
    const need = L.replBase + L.replPerInstr * 2 + 2 * L.minEndow;
    const poor = lab();
    const p = put(poor, 2, 2, genome, need - 1, E);
    poor.step();
    expect(poor.orgs.length).toBe(1);
    expect(p.energy).toBe(need - 1 - L.failCost);

    const just = lab();
    const q = put(just, 2, 2, genome, need, E);
    just.step();
    expect(just.orgs.length).toBe(2);
    expect(just.orgs[1].energy).toBe(L.minEndow);
    expect(q.energy).toBe(L.minEndow);
    expectSound(just);
  });

  it('REPLICATE tries the other neighbours clockwise when the node ahead is taken, and fails when surrounded', () => {
    const u = lab();
    const parent = put(u, 2, 2, [OP.REPLICATE, OP.NOP], 500, E);
    put(u, 3, 2, [OP.NOP, OP.NOP, OP.NOP], 500, E);
    u.step();
    expect(u.grid[3 * 8 + 2]?.parentId).toBe(parent.id); // south = clockwise from east

    const v = lab();
    const boxed = put(v, 2, 2, [OP.REPLICATE, OP.NOP], 500, E);
    for (const [x, y] of [[3, 2], [1, 2], [2, 1], [2, 3]]) put(v, x, y, [OP.NOP, OP.NOP, OP.NOP], 500, E);
    v.step();
    expect(v.orgs.length).toBe(5);
    expect(boxed.energy).toBe(500 - L.failCost);
    expect(v.totals.births).toBe(0);
  });

  it('REPLICATE respects the population ceiling and the memory capacity', () => {
    const u = Universe.create(cfg({ seed: 'ceiling', size: 8, primordialCount: 0, mutationRate: 0, maxPopulation: 3 }));
    put(u, 2, 2, [OP.EAT, OP.REPLICATE], 2000, E);
    feed(u, 2, 2, 100000);
    for (let i = 0; i < 200; i++) u.step();
    expect(u.orgs.length).toBe(3);
    expectSound(u);

    const m = Universe.create(cfg({ seed: 'memory', size: 8, primordialCount: 0, mutationRate: 0, memoryCapacity: 7 }));
    put(m, 2, 2, [OP.EAT, OP.REPLICATE], 2000, E);
    for (let i = 0; i < 200; i++) m.step();
    expect(m.orgs.length).toBe(3);
    expect(m.memUsed).toBe(6);
    expectSound(m);
  });

  it('EMIT writes a signal on the current node for emitCost, and it fades after signalTTL cycles', () => {
    const { o, u } = exec([OP.LIT, 5, OP.EMIT, OP.NOP], 12);
    const idx = 2 * 8 + 2;
    expect(u.signal[idx]).not.toBe(0);
    expect(u.signalBy[idx]).toBe(o.id);
    expect(u.signalTTL[idx]).toBe(L.signalTTL);
    expect(o.energy).toBe(500 - L.emitCost);
    expect(o.acts[ACT.EMIT]).toBe(1);
    expect(u.signal.filter((v) => v !== 0).length).toBe(1);
    u.smite(o.id);
    for (let i = 0; i < L.signalTTL - 1; i++) u.step();
    expect(u.signal[idx]).not.toBe(0);
    u.step();
    expect(u.signal[idx]).toBe(0);
    expect(u.signalBy[idx]).toBe(0);
    expectSound(u);
  });

  it('EMIT then SENSE_SIGNAL: a second organism reads what the first one wrote, and r0 values stay distinguishable', () => {
    // What is read back is r0 + 1, not r0 (see defects.test.ts); distinct values stay distinct.
    const read = (value: number): { r0: number; reader: Organism; u: Universe } => {
      const u = lab();
      const writer = put(u, 2, 2, [OP.LIT, value, OP.EMIT, OP.MOVE], 500, E);
      u.step(); // writer emits on (2, 2)
      u.step(); // writer moves away to (3, 2)
      expect([writer.x, writer.y]).toEqual([3, 2]);
      u.smite(writer.id);
      const reader = put(u, 2, 3, [OP.MOVE, OP.SENSE_SIGNAL, OP.SWAP, OP.MOVE], 500, N);
      u.step(); // reader steps onto (2, 2)
      expect([reader.x, reader.y]).toEqual([2, 2]);
      expect(reader.signalsHeard).toBe(0);
      u.step(); // reader senses, swaps, moves on
      return { r0: reader.r1, reader, u };
    };
    const a = read(5);
    const b = read(9);
    expect(a.r0).not.toBe(0);
    expect(a.r0).not.toBe(b.r0);
    expect(a.reader.signalsHeard).toBe(1);
    expect(a.reader.creatorSignalsHeard).toBe(0);
    expect(a.u.discoveries.map((d) => d.key)).toContain('communication');
  });

  it('IF_Z runs the next instruction only when r0 == 0, and skips a LIT together with its operand', () => {
    // r0 == 0: the LIT runs.
    expect(exec([OP.IF_Z, OP.LIT, 9, OP.NOP, OP.NOP], 2).o.r0).toBe(9);
    // r0 != 0: LIT and its operand (9 = EAT, a physical action) are both skipped; SWAP runs next.
    const skipped = exec([OP.INC, OP.IF_Z, OP.LIT, 9, OP.SWAP, OP.NOP, OP.NOP], 3);
    expect([skipped.o.r0, skipped.o.r1, skipped.o.ip]).toEqual([0, 1, 5]);
    expect(skipped.u.totals.instructions).toBe(3);
    expect(skipped.o.energy).toBe(500);
    // A plain instruction is skipped alone.
    const plain = exec([OP.INC, OP.IF_Z, OP.INC, OP.SWAP, OP.NOP, OP.NOP], 3);
    expect([plain.o.r0, plain.o.r1]).toEqual([0, 1]);
  });

  it('IF_NZ runs the next instruction only when r0 != 0', () => {
    const zero = exec([OP.IF_NZ, OP.INC, OP.NOP, OP.NOP], 2);
    expect([zero.o.r0, zero.o.ip]).toEqual([0, 3]);
    expect(exec([OP.INC, OP.IF_NZ, OP.INC, OP.NOP, OP.NOP], 3).o.r0).toBe(2);
    expect(exec([OP.DEC, OP.IF_NZ, OP.DEC, OP.NOP, OP.NOP], 3).o.r0).toBe(-2);
    const lit = exec([OP.IF_NZ, OP.LIT, 8, OP.INC, OP.NOP, OP.NOP], 2);
    expect([lit.o.r0, lit.o.ip, lit.o.x]).toEqual([1, 4, 2]);
  });

  it('IF_GT runs the next instruction only when r0 > r1', () => {
    expect(exec([OP.INC, OP.IF_GT, OP.INC, OP.NOP, OP.NOP], 3).o.r0).toBe(2); // 1 > 0
    const equal = exec([OP.IF_GT, OP.INC, OP.NOP, OP.NOP], 2);
    expect([equal.o.r0, equal.o.ip]).toEqual([0, 3]); // 0 > 0 is false
    const less = exec([OP.IF_GT, OP.INC, OP.NOP, OP.NOP], 2, (o) => {
      o.r0 = 3;
      o.r1 = 4;
    });
    expect(less.o.r0).toBe(3);
    const negative = exec([OP.IF_GT, OP.INC, OP.NOP, OP.NOP], 2, (o) => {
      o.r0 = -1;
      o.r1 = -2;
    });
    expect(negative.o.r0).toBe(0);
  });

  it('RESTART jumps to the first instruction', () => {
    const { o } = exec([OP.INC, OP.RESTART, OP.ZERO, OP.MOVE], 5);
    expect(o.r0).toBe(3);
    expect(o.ip).toBe(1);
    expect(o.x).toBe(2);
  });

  it('SWAP, INC, DEC, ZERO and ADD do their arithmetic on 32-bit integers', () => {
    const sum = exec([OP.LIT, 7, OP.SWAP, OP.LIT, 3, OP.ADD, OP.NOP], 4);
    expect([sum.o.r0, sum.o.r1]).toEqual([10, 7]);
    expect(exec([OP.DEC, OP.DEC, OP.NOP], 2).o.r0).toBe(-2);
    expect(exec([OP.INC, OP.INC, OP.ZERO, OP.NOP], 3).o.r0).toBe(0);
    const swap = exec([OP.SWAP, OP.NOP], 1, (o) => {
      o.r0 = 4;
      o.r1 = -9;
    });
    expect([swap.o.r0, swap.o.r1]).toEqual([-9, 4]);
    // Overflow wraps instead of leaving the integers.
    expect(exec([OP.INC, OP.NOP], 1, (o) => (o.r0 = 2147483647)).o.r0).toBe(-2147483648);
    expect(exec([OP.DEC, OP.NOP], 1, (o) => (o.r0 = -2147483648)).o.r0).toBe(2147483647);
    const big = exec([OP.ADD, OP.NOP], 1, (o) => {
      o.r0 = 2147483647;
      o.r1 = 2147483647;
    });
    expect(big.o.r0).toBe(-2);
  });

  it('STORE and LOAD use memory[r1 mod 4]', () => {
    const basic = exec([OP.LIT, 9, OP.STORE, OP.ZERO, OP.LOAD, OP.NOP], 4);
    expect(basic.o.mem).toEqual([9, 0, 0, 0]);
    expect(basic.o.r0).toBe(9);
    const slot1 = exec([OP.LIT, 5, OP.SWAP, OP.LIT, 9, OP.STORE, OP.NOP], 4);
    expect(slot1.o.mem).toEqual([0, 9, 0, 0]);
    const slot2 = exec([OP.STORE, OP.NOP], 1, (o) => {
      o.r0 = 11;
      o.r1 = 4 * 1000 + 2;
    });
    expect(slot2.o.mem).toEqual([0, 0, 11, 0]);
    const negative = exec([OP.STORE, OP.NOP], 1, (o) => {
      o.r0 = 12;
      o.r1 = -1;
    });
    expect(negative.o.mem).toEqual([0, 0, 0, 12]);
    const load = exec([OP.LOAD, OP.NOP], 1, (o) => {
      o.mem = [1, 2, 3, 4];
      o.r1 = 7;
    });
    expect(load.o.r0).toBe(4);
    expect(load.o.mem.length).toBe(4);
  });

  it('RAND gives 0 or 1, both of them, about equally often', () => {
    const u = lab({ stepBudget: 1 });
    const o = put(u, 2, 2, [OP.RAND, OP.RAND], 500, E);
    const seen = [0, 0];
    for (let i = 0; i < 2000; i++) {
      o.r0 = 99;
      u.step();
      expect(o.r0 === 0 || o.r0 === 1).toBe(true);
      seen[o.r0]++;
    }
    expect(seen[0]).toBeGreaterThan(850);
    expect(seen[1]).toBeGreaterThan(850);
  });

  it('LIT loads the next slot as a value and does not execute it', () => {
    const { o, u } = exec([OP.LIT, OP.MOVE, OP.NOP, OP.NOP], 1);
    expect(o.r0).toBe(OP.MOVE);
    expect(o.ip).toBe(2);
    expect([o.x, o.y]).toEqual([2, 2]);
    expect(u.totals.instructions).toBe(1);
    for (let v = 0; v < NUM_OPS; v++) expect(exec([OP.LIT, v, OP.NOP], 1).o.r0).toBe(v);
  });

  it('the disassembler shows LIT operands as values', () => {
    expect(disassemble([OP.EAT, OP.LIT, 9, OP.MOVE])).toEqual(['EAT', 'LIT 9', 'MOVE']);
    expect(disassemble(PRIMORDIAL_GENOME)).toEqual(['EAT', 'REPLICATE', 'RAND', 'IF_NZ', 'TURN_R', 'MOVE']);
  });
});

describe('edges of the genome', () => {
  it('LIT in the last slot takes slot 0 as its operand and does not execute it', () => {
    const { o } = exec([OP.INC, OP.LIT], 2);
    expect(o.r0).toBe(OP.INC);
    expect(o.ip).toBe(1);
  });

  it('IF in the last slot skips slot 0; IF before a final LIT skips the LIT and slot 0', () => {
    const last = exec([OP.INC, OP.INC, OP.IF_Z], 3);
    expect([last.o.r0, last.o.ip]).toEqual([2, 1]);
    const beforeLit = exec([OP.INC, OP.NOP, OP.IF_Z, OP.LIT], 3);
    expect([beforeLit.o.r0, beforeLit.o.ip]).toEqual([1, 1]);
  });

  it('IF before LIT, taken: the LIT runs with its operand', () => {
    const { o } = exec([OP.IF_Z, OP.LIT, OP.ATTACK, OP.NOP, OP.NOP], 2);
    expect(o.r0).toBe(OP.ATTACK);
    expect(o.ip).toBe(3);
  });

  it('all-RESTART and all-NOP genomes stop after exactly stepBudget instructions, cycle after cycle', () => {
    for (const op of [OP.RESTART, OP.NOP]) {
      for (const len of [2, 96]) {
        const u = lab({ realCosts: true });
        const o = put(u, 2, 2, new Array(len).fill(op), 2000, E);
        for (let i = 1; i <= 20; i++) {
          u.step();
          expect(u.totals.instructions).toBe(i * L.stepBudget);
        }
        // Existence and thinking were paid for: upkeep + stepBudget / computePerEnergy per cycle.
        const perCycle = L.upkeepBase + Math.floor(len / L.upkeepLenDiv) + L.stepBudget / L.computePerEnergy;
        expect(o.energy).toBe(2000 - 20 * perCycle);
        expectSound(u);
      }
    }
  });

  it('an idle program starves: thinking and existing are never free', () => {
    const u = lab({ realCosts: true });
    const o = put(u, 2, 2, [OP.RESTART, OP.RESTART], 50, E);
    let cycles = 0;
    while (o.alive && cycles < 1000) {
      u.step();
      cycles++;
      expectSound(u);
    }
    expect(o.alive).toBe(false);
    expect(cycles).toBe(13); // 4 per cycle from 50: dies during the 13th
    expect(u.totals.starved).toBe(1);
    expect(u.memUsed).toBe(0);
    expect(u.orgs.length).toBe(0);
    expect(dissipated(u)).toBe(50);
  });

  it('every instruction works as a one-instruction genome', () => {
    for (let op = 0; op < NUM_OPS; op++) {
      const u = lab({ realCosts: true });
      expect(u.setLaw('minGenome', 1).ok).toBe(true);
      const led = { founders: 0, spawns: 1 };
      feed(u, 2, 2, 500);
      const r = u.spawn(2, 2, [op], 800);
      expect(r.ok).toBe(true);
      stepChecked(u, 150, led);
    }
  });

  it('maximum-length genomes run, at the default limit and at the largest limit a creator can set', () => {
    const rnd = prng(5);
    for (const max of [96, 256]) {
      const u = Universe.create(cfg({ seed: `max${max}`, size: 12, primordialCount: 0, mutationRate: 0.05, memoryCapacity: 100000 }));
      u.setLaw('maxGenome', max);
      const led = ledger(u);
      for (let k = 0; k < 20; k++) {
        const g = Array.from({ length: max }, () => (rnd() < 0.5 ? [OP.EAT, OP.REPLICATE, OP.MOVE][Math.floor(rnd() * 3)] : Math.floor(rnd() * NUM_OPS)));
        if (u.spawn(Math.floor(rnd() * 12), Math.floor(rnd() * 12), g, 2000).ok) led.spawns++;
      }
      expect(u.spawn(0, 0, new Array(max + 1).fill(0), 100).ok).toBe(false);
      stepChecked(u, 300, led);
      for (const o of u.orgs) expect(o.genome.length).toBeLessThanOrEqual(max);
    }
  });

  it('spawn folds any number into a valid opcode', () => {
    const u = lab();
    const o = put(u, 1, 1, [-1, 27, 1000, 3.9, -28, 26], 100, E);
    expect(Array.from(o.genome)).toEqual([26, 0, 1, 3, 26, 26]);
    expectSound(u);
  });
});

describe('fuzzing: random byte soup', () => {
  it('5,000 random genomes never throw, never overrun the budget, never leave the grid, never break the books', () => {
    const rnd = prng(2024);
    let genomes = 0;
    let acted = 0;
    for (let round = 0; round < 170; round++) {
      const u = Universe.create(cfg({ seed: `fuzz${round}`, size: 12, primordialCount: 3, mutationRate: rnd() < 0.5 ? 0.05 : 0.5, energyPerCell: 100 + Math.floor(rnd() * 400), memoryCapacity: round % 4 === 0 ? undefined : 50000 }));
      const led = ledger(u);
      if (round % 3 === 1) u.setLaw('stepBudget', 64);
      if (round % 5 === 2) {
        u.setLaw('minGenome', 1);
        u.setLaw('maxGenome', 256);
      }
      if (round % 7 === 3) u.setLaw('computePerEnergy', 1);
      for (let k = 0; k < 40; k++) {
        const maxLen = u.laws.maxGenome;
        const r = rnd();
        const len = r < 0.1 ? u.laws.minGenome : r < 0.2 ? maxLen : u.laws.minGenome + Math.floor(rnd() * rnd() * (maxLen - u.laws.minGenome + 1));
        // Half pure noise, half noise biased towards physical actions so that things actually happen.
        const biased = rnd() < 0.5;
        const g = Array.from({ length: len }, () => (biased && rnd() < 0.5 ? 8 + Math.floor(rnd() * 6) : Math.floor(rnd() * NUM_OPS)));
        const res = u.spawn(Math.floor(rnd() * 12), Math.floor(rnd() * 12), g, 1 + Math.floor(rnd() * 2000));
        if (res.ok) {
          led.spawns++;
          genomes++;
        }
      }
      stepChecked(u, 30, led);
      acted += u.totals.acts[ACT.ATTACK] + u.totals.acts[ACT.SHARE] + u.totals.acts[ACT.EMIT];
    }
    expect(genomes).toBeGreaterThanOrEqual(5000);
    expect(acted).toBeGreaterThan(1000);
  });

  it('a packed grid of random attackers and sharers stays sound', () => {
    const rnd = prng(31);
    const u = Universe.create(cfg({ seed: 'packed', size: 8, primordialCount: 0, mutationRate: 0.1, energyPerCell: 400, memoryCapacity: 5000 }));
    const led = ledger(u);
    const ops = [OP.ATTACK, OP.SHARE, OP.TURN_R, OP.EAT, OP.REPLICATE, OP.MOVE, OP.EMIT, OP.SENSE_SIGNAL, OP.SENSE_ORG, OP.IF_NZ, OP.LOAD, OP.STORE];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const g = Array.from({ length: 2 + Math.floor(rnd() * 10) }, () => ops[Math.floor(rnd() * ops.length)]);
        if (u.spawn(x, y, g, 1 + Math.floor(rnd() * 600)).ok) led.spawns++;
      }
    }
    expect(u.orgs.length).toBe(64);
    expect(u.spawn(0, 0, null, 10).ok).toBe(false);
    stepChecked(u, 600, led);
    expect(u.totals.killed).toBeGreaterThan(0);
    expect(u.totals.acts[ACT.SHARE]).toBeGreaterThan(0);
    expect(violations(u, led)).toEqual([]);
  });
});
