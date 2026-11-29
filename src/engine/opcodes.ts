/**
 * LOGOS — the internal instruction language of the universe.
 *
 * A genome is a sequence of these opcodes. The virtual machine that runs them
 * can only touch the organism's own registers and the cells next to it, so
 * nothing written in this language can reach outside the simulation.
 */
export const OP = {
  NOP: 0,
  SENSE_HERE: 1,
  SENSE_AHEAD: 2,
  SENSE_ORG: 3,
  SENSE_SIGNAL: 4,
  SENSE_SELF: 5,
  TURN_L: 6,
  TURN_R: 7,
  MOVE: 8,
  EAT: 9,
  SHARE: 10,
  ATTACK: 11,
  REPLICATE: 12,
  EMIT: 13,
  IF_Z: 14,
  IF_NZ: 15,
  IF_GT: 16,
  RESTART: 17,
  SWAP: 18,
  INC: 19,
  DEC: 20,
  ZERO: 21,
  ADD: 22,
  STORE: 23,
  LOAD: 24,
  RAND: 25,
  LIT: 26,
} as const;

export const NUM_OPS = 27;

export type OpKind = 'sense' | 'action' | 'control' | 'compute' | 'memory';

export interface OpInfo {
  name: string;
  kind: OpKind;
  desc: string;
}

export const OP_INFO: OpInfo[] = [
  { name: 'NOP', kind: 'compute', desc: 'Do nothing.' },
  { name: 'SENSE_HERE', kind: 'sense', desc: 'r0 = energy on the current node.' },
  { name: 'SENSE_AHEAD', kind: 'sense', desc: 'r0 = energy on the node ahead.' },
  { name: 'SENSE_ORG', kind: 'sense', desc: 'r0 = 0 if the node ahead is empty, 1 for a stranger, 2 for kin.' },
  { name: 'SENSE_SIGNAL', kind: 'sense', desc: 'r0 = signal stored on the current node (0 if none).' },
  { name: 'SENSE_SELF', kind: 'sense', desc: 'r0 = own energy.' },
  { name: 'TURN_L', kind: 'compute', desc: 'Rotate left.' },
  { name: 'TURN_R', kind: 'compute', desc: 'Rotate right.' },
  { name: 'MOVE', kind: 'action', desc: 'Move to the node ahead if it is free.' },
  { name: 'EAT', kind: 'action', desc: 'Absorb energy from the current node.' },
  { name: 'SHARE', kind: 'action', desc: 'Give part of own energy to the organism ahead.' },
  { name: 'ATTACK', kind: 'action', desc: 'Take energy from the organism ahead.' },
  { name: 'REPLICATE', kind: 'action', desc: 'Copy own genome (with possible mutations) into a free neighbouring node.' },
  { name: 'EMIT', kind: 'action', desc: 'Write a signal on the current node: (r0 mod 255) + 1, so it is always 1-255.' },
  { name: 'IF_Z', kind: 'control', desc: 'Run the next instruction only if r0 == 0.' },
  { name: 'IF_NZ', kind: 'control', desc: 'Run the next instruction only if r0 != 0.' },
  { name: 'IF_GT', kind: 'control', desc: 'Run the next instruction only if r0 > r1.' },
  { name: 'RESTART', kind: 'control', desc: 'Jump to the first instruction.' },
  { name: 'SWAP', kind: 'compute', desc: 'Exchange r0 and r1.' },
  { name: 'INC', kind: 'compute', desc: 'r0 = r0 + 1.' },
  { name: 'DEC', kind: 'compute', desc: 'r0 = r0 - 1.' },
  { name: 'ZERO', kind: 'compute', desc: 'r0 = 0.' },
  { name: 'ADD', kind: 'compute', desc: 'r0 = r0 + r1.' },
  { name: 'STORE', kind: 'memory', desc: 'memory[r1 mod 4] = r0.' },
  { name: 'LOAD', kind: 'memory', desc: 'r0 = memory[r1 mod 4].' },
  { name: 'RAND', kind: 'compute', desc: 'r0 = 0 or 1 at random.' },
  { name: 'LIT', kind: 'compute', desc: 'r0 = the value of the next genome slot (which is not executed).' },
];

export const OP_NAMES: string[] = OP_INFO.map((o) => o.name);

/** Index of each physical action in an organism's action counters. */
export const ACT = { EAT: 0, MOVE: 1, SHARE: 2, ATTACK: 3, REPLICATE: 4, EMIT: 5 } as const;
export const ACT_NAMES = ['eat', 'move', 'share', 'attack', 'replicate', 'emit'];

/**
 * Genome of the primordial replicator: feed, try to copy itself, then wander.
 * It senses nothing and knows nothing; everything else has to be found by mutation.
 */
export const PRIMORDIAL_GENOME: number[] = [
  OP.EAT,
  OP.REPLICATE,
  OP.RAND,
  OP.IF_NZ,
  OP.TURN_R,
  OP.MOVE,
];

/** Human-readable listing of a genome. LIT operands are shown as values. */
export function disassemble(genome: ArrayLike<number>): string[] {
  const out: string[] = [];
  for (let i = 0; i < genome.length; i++) {
    const op = genome[i];
    if (op === OP.LIT && i + 1 < genome.length) {
      out.push(`LIT ${genome[i + 1]}`);
      i++;
    } else {
      out.push(OP_NAMES[op] ?? `?${op}`);
    }
  }
  return out;
}
