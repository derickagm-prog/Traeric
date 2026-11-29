/**
 * The functional colour code of the view. Every colour means one thing.
 * Exported so a legend can show exactly what the renderer draws.
 */
export const PALETTE = {
  background: '#03050a',
  /** Free energy on a node: dark → this → white-cyan as it rises. */
  energyLow: '#0a1f55',
  energyHigh: '#7fe9ff',
  /** A processing core, where free energy condenses. */
  core: '#eaffff',
  /** A signal written by an organism (and the emission that wrote it). */
  signal: '#b06bff',
  /** Anything done by the creator: creator signals and the tool brush. */
  creator: '#ff9a1f',
  birth: '#5dff8f',
  share: '#ffe45c',
  attack: '#ff3148',
  death: '#aab4c8',
  emit: '#b06bff',
  selection: '#ffffff',
} as const;

/** Pulse colour by PULSE kind index (BIRTH, SHARE, ATTACK, DEATH, EMIT). */
export const PULSE_COLORS = [PALETTE.birth, PALETTE.share, PALETTE.attack, PALETTE.death, PALETTE.emit] as const;
