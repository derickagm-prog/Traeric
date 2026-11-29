import { useSyncExternalStore } from 'react';
import { NUM_OPS, OP_NAMES, PRIMORDIAL_GENOME, disassemble } from '../../engine/opcodes';
import type { Intervention } from '../../worker/protocol';
import { cosmosApi } from '../cosmosApi';
import { sim } from '../sim';

/**
 * Creator tools that need a place in the universe. Arming one hands the next
 * clicks on the universe to it; the state lives outside React so it survives
 * switching panels.
 */

export type ToolKind = 'inject' | 'drain' | 'spawn' | 'message' | 'addSource' | 'removeSource';

export interface ToolState {
  armed: ToolKind | null;
  /** How many times the armed tool has been used since it was armed. */
  uses: number;
  injectAmount: number;
  injectRadius: number;
  drainRadius: number;
  spawnEnergy: number;
  spawnGenome: string;
  messageValue: number;
  messageRadius: number;
}

export const PRIMORDIAL_TEXT = disassemble(PRIMORDIAL_GENOME).join('\n');

export const TOOL_LABEL: Record<ToolKind, string> = {
  inject: 'Introduce energy',
  drain: 'Remove energy',
  spawn: 'Create organism',
  message: 'Send message',
  addSource: 'Create processing core',
  removeSource: 'Remove processing core',
};

export const TOOL_HINT: Record<ToolKind, string> = {
  inject: 'Click or tap a node to place the energy.',
  drain: 'Click or tap a node to empty the area around it.',
  spawn: 'Click or tap a free node to place the organism.',
  message: 'Click or tap a node to write the signal around it.',
  addSource: 'Click or tap a node to place the core.',
  removeSource: 'Click or tap near a core to remove it.',
};

let state: ToolState = {
  armed: null,
  uses: 0,
  injectAmount: 5000,
  injectRadius: 4,
  drainRadius: 4,
  spawnEnergy: 200,
  spawnGenome: PRIMORDIAL_TEXT,
  messageValue: 1,
  messageRadius: 6,
};

const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

/** Parses a listing of opcode names (numbers are raw genome slots, e.g. the operand of LIT). */
export function parseGenome(text: string): { genome: number[]; error: string | null } {
  const genome: number[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    if (!raw) continue;
    const tok = raw.toUpperCase();
    if (/^\d+$/.test(tok)) {
      const v = Number(tok);
      if (v >= NUM_OPS) return { genome, error: `Raw slot values must be 0–${NUM_OPS - 1}; got ${v}.` };
      genome.push(v);
      continue;
    }
    const op = OP_NAMES.indexOf(tok);
    if (op < 0) return { genome, error: `Unknown instruction “${raw}”.` };
    genome.push(op);
  }
  if (genome.length === 0) return { genome, error: 'The genome is empty.' };
  return { genome, error: null };
}

function brushOf(s: ToolState): number | null {
  switch (s.armed) {
    case 'inject':
      return s.injectRadius;
    case 'drain':
      return s.drainRadius;
    case 'message':
      return s.messageRadius;
    case 'spawn':
    case 'addSource':
    case 'removeSource':
      return 0;
    default:
      return null;
  }
}

function actionAt(x: number, y: number): Intervention | null {
  const s = state;
  switch (s.armed) {
    case 'inject':
      return { kind: 'inject', x, y, radius: s.injectRadius, amount: s.injectAmount };
    case 'drain':
      return { kind: 'drain', x, y, radius: s.drainRadius };
    case 'spawn': {
      const { genome, error } = parseGenome(s.spawnGenome);
      if (error) return null;
      const primordial = genome.length === PRIMORDIAL_GENOME.length && genome.every((v, i) => v === PRIMORDIAL_GENOME[i]);
      return { kind: 'spawn', x, y, genome: primordial ? null : genome, energy: s.spawnEnergy };
    }
    case 'message':
      return { kind: 'message', value: s.messageValue, x, y, radius: s.messageRadius };
    case 'addSource':
      return { kind: 'addSource', x, y };
    case 'removeSource':
      return { kind: 'removeSource', x, y };
    default:
      return null;
  }
}

function onNode(x: number, y: number): void {
  const action = actionAt(Math.floor(x), Math.floor(y));
  if (!action) return;
  sim.intervene(action);
  state = { ...state, uses: state.uses + 1 };
  emit();
}

function sync(): void {
  if (state.armed) cosmosApi.setClickHandler(onNode, brushOf(state));
  else if (cosmosApi.clickHandler) cosmosApi.setClickHandler(null);
}

export const tools = {
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  get state(): ToolState {
    return state;
  },
  set(patch: Partial<ToolState>): void {
    state = { ...state, ...patch };
    sync();
    emit();
  },
  arm(kind: ToolKind): void {
    if (!sim.canIntervene(kind)) return;
    state = { ...state, armed: kind, uses: 0 };
    sync();
    emit();
  },
  disarm(): void {
    if (!state.armed) return;
    state = { ...state, armed: null, uses: 0 };
    sync();
    emit();
  },
};

export function useTools(): ToolState {
  return useSyncExternalStore(tools.subscribe, () => state);
}

/** Why an intervention of this kind is currently refused, or null if it is allowed. */
export function blockReason(kind: Intervention['kind'] | 'time', observerLock: boolean, level: string): string | null {
  if (level === 'observer') return 'This universe was created for observation only. Its creator can never intervene.';
  if (observerLock) return 'Strict Observation is on. Turn it off to intervene.';
  if (level === 'messages' && kind !== 'message') return 'This universe accepts only messages from its creator.';
  return null;
}
