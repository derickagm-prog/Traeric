import { TICKS_PER_DAY, TICKS_PER_YEAR } from '../../engine/types';

/** Formatting and colour helpers shared by every panel. */

export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** 1,234 → 1.23k, 4,500,000 → 4.5M. Exact below 10,000. */
export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  if (a < 10000) return fmtInt(n);
  if (a < 1e6) return `${(n / 1e3).toFixed(a < 1e5 ? 1 : 0)}k`;
  if (a < 1e9) return `${(n / 1e6).toFixed(a < 1e7 ? 2 : 1)}M`;
  if (a < 1e12) return `${(n / 1e9).toFixed(a < 1e10 ? 2 : 1)}B`;
  return `${(n / 1e12).toFixed(2)}T`;
}

export function fmtNum(n: number, digits = 1): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Trims a number for display without inventing precision. */
export function fmtLoose(n: number): string {
  if (Number.isInteger(n)) return fmtInt(n);
  const a = Math.abs(n);
  if (a >= 100) return n.toFixed(0);
  if (a >= 1) return n.toFixed(2);
  return String(Number(n.toPrecision(3)));
}

export function fmtPct(share: number): string {
  const p = share * 100;
  if (p > 0 && p < 1) return '<1%';
  return `${Math.round(p)}%`;
}

export interface DigitalAge {
  years: number;
  days: number;
  hours: number;
}

/** One cycle is one digital hour. */
export function ageOf(tick: number): DigitalAge {
  return {
    years: Math.floor(tick / TICKS_PER_YEAR),
    days: Math.floor((tick % TICKS_PER_YEAR) / TICKS_PER_DAY),
    hours: tick % TICKS_PER_DAY,
  };
}

/** A span of cycles in digital time, two most significant units. */
export function fmtSpan(ticks: number): string {
  const a = ageOf(Math.max(0, Math.floor(ticks)));
  if (a.years > 0) return `${fmtInt(a.years)}y ${a.days}d`;
  if (a.days > 0) return `${a.days}d ${a.hours}h`;
  return `${a.hours}h`;
}

/** A moment in the universe's history. */
export function fmtMoment(tick: number): string {
  const a = ageOf(tick);
  return `Y${fmtInt(a.years)} D${a.days} H${a.hours}`;
}

/** Human (wall clock) duration. */
export function fmtHuman(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (v: number) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}

export function fmtAgo(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtRate(tps: number): string {
  if (tps >= 100) return fmtInt(tps);
  if (tps >= 10) return tps.toFixed(1);
  if (tps >= 1) return tps.toFixed(2);
  if (tps <= 0) return '0';
  return tps.toPrecision(2);
}

/** Fixed colours for the six physical actions (eat, move, share, attack, replicate, emit). Validated for colour-blind separation on the dark surface. */
export const ACT_COLORS = ['#2fa874', '#4b8ef0', '#bd9117', '#e5566a', '#9f7be8', '#22a9b0'];
export const ACT_LABELS = ['Eat', 'Move', 'Share', 'Attack', 'Replicate', 'Emit'];
export const ACT_VERBS = ['feeding', 'moving', 'sharing', 'attacking', 'replicating', 'signalling'];

/** Where the energy is: reservoir, nodes, organisms. */
export const ENERGY_COLORS = ['#7b74e8', '#22a9b0', '#d28e05'];
export const ENERGY_LABELS = ['Reservoir', 'On nodes', 'In organisms'];

export const BIRTH_COLOR = '#4b8ef0';
export const DEATH_COLOR = '#e5566a';

export function speciesColor(hue: number, light = 62): string {
  return `hsl(${hue.toFixed(0)} 78% ${light}%)`;
}

export const DIRS = ['north', 'east', 'south', 'west'];

export function randomSeed(): string {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return (a[0].toString(36) + a[1].toString(36)).slice(0, 10);
}
