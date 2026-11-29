/**
 * Keeps a universe existing without a browser.
 *
 *   npx tsx scripts/headless.ts --file universes/<name>.json [options]
 *
 *   --file <path>         Snapshot file. Resumed if it exists, created otherwise. (required)
 *   --seed <text>         } Initial conditions, used only when the file does not exist yet.
 *   --size <n>            } Defaults are the engine's DEFAULT_CONFIG.
 *   --energy <n>          } energy per node
 *   --primordial <n>      } number of primordial organisms
 *   --mutation <rate>     }
 *   --intervention <lvl>  } observer | messages | full
 *   --tps <n>             Cycles per second to aim for. 0 = as fast as possible (default).
 *   --cycles <n>          Stop after running n more cycles in this invocation.
 *   --until <cycle>       Stop when the universe reaches this cycle.
 *   --save-every <secs>   Seconds between saves (default 30).
 *   --quiet               No status lines.
 *
 * The file is exactly JSON.stringify(Universe.snapshot()), so the browser can
 * import it and Universe.restore() continues it. Saves are atomic (written to
 * a temporary file, then renamed), and one is made on SIGINT / SIGTERM and on
 * normal exit. A resumed universe continues exactly as an uninterrupted one
 * would have (tests/headless.test.ts checks this against the real process).
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DEFAULT_CONFIG, Universe, type InterventionLevel, type Snapshot, type UniverseConfig } from '../src/engine';

interface Options {
  file: string;
  seed?: string;
  size?: number;
  energy?: number;
  primordial?: number;
  mutation?: number;
  intervention?: InterventionLevel;
  tps: number;
  cycles?: number;
  until?: number;
  saveEvery: number;
  quiet: boolean;
}

function fail(message: string): never {
  console.error(`headless: ${message}`);
  console.error('usage: npx tsx scripts/headless.ts --file universes/<name>.json [--seed s --size n --energy n --primordial n --mutation r --intervention observer|messages|full] [--tps n] [--cycles n | --until cycle] [--save-every seconds] [--quiet]');
  process.exit(2);
}

function parseArgs(argv: string[]): Options {
  const raw = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) fail(`unexpected argument "${a}"`);
    const eq = a.indexOf('=');
    if (eq > 0) raw.set(a.slice(2, eq), a.slice(eq + 1));
    else if (a === '--quiet') raw.set('quiet', 'true');
    else {
      if (i + 1 >= argv.length) fail(`${a} needs a value`);
      raw.set(a.slice(2), argv[++i]);
    }
  }
  const known = ['file', 'seed', 'size', 'energy', 'primordial', 'mutation', 'intervention', 'tps', 'cycles', 'until', 'save-every', 'quiet'];
  for (const k of raw.keys()) if (!known.includes(k)) fail(`unknown option --${k}`);
  const num = (key: string, min: number, integer = true): number | undefined => {
    const v = raw.get(key);
    if (v === undefined) return undefined;
    const n = Number(v);
    if (v.trim() === '' || !Number.isFinite(n) || n < min || (integer && !Number.isInteger(n))) fail(`--${key} must be ${integer ? 'an integer' : 'a number'} >= ${min}, got "${v}"`);
    return n;
  };
  const file = raw.get('file');
  if (!file) fail('--file is required');
  const intervention = raw.get('intervention');
  if (intervention !== undefined && !['observer', 'messages', 'full'].includes(intervention)) fail('--intervention must be observer, messages or full');
  return {
    file: resolve(file),
    seed: raw.get('seed'),
    size: num('size', 8),
    energy: num('energy', 1),
    primordial: num('primordial', 0),
    mutation: num('mutation', 0, false),
    intervention: intervention as InterventionLevel | undefined,
    tps: num('tps', 0, false) ?? 0,
    cycles: num('cycles', 0),
    until: num('until', 0),
    saveEvery: num('save-every', 0, false) ?? 30,
    quiet: raw.has('quiet'),
  };
}

function load(opt: Options): { universe: Universe; resumed: boolean } {
  if (existsSync(opt.file)) {
    let snapshot: Snapshot;
    try {
      snapshot = JSON.parse(readFileSync(opt.file, 'utf8')) as Snapshot;
    } catch (e) {
      // Never overwrite a file we could not read: it may be someone's universe.
      fail(`${opt.file} exists but is not valid JSON (${(e as Error).message}); refusing to overwrite it`);
    }
    let universe: Universe;
    try {
      universe = Universe.restore(snapshot);
    } catch (e) {
      fail(`${opt.file} is not a universe snapshot (${(e as Error).message}); refusing to overwrite it`);
    }
    const ignored = (['seed', 'size', 'energy', 'primordial', 'mutation', 'intervention'] as const).filter((k) => opt[k] !== undefined);
    if (ignored.length && !opt.quiet) console.error(`headless: resuming an existing universe; ignoring ${ignored.map((k) => `--${k}`).join(', ')} (initial conditions are immutable)`);
    return { universe, resumed: true };
  }
  const config: UniverseConfig = {
    ...DEFAULT_CONFIG,
    seed: opt.seed ?? DEFAULT_CONFIG.seed,
    size: opt.size ?? DEFAULT_CONFIG.size,
    energyPerCell: opt.energy ?? DEFAULT_CONFIG.energyPerCell,
    primordialCount: opt.primordial ?? DEFAULT_CONFIG.primordialCount,
    mutationRate: opt.mutation ?? DEFAULT_CONFIG.mutationRate,
    interventionLevel: opt.intervention ?? DEFAULT_CONFIG.interventionLevel,
  };
  return { universe: Universe.create(config), resumed: false };
}

/** Writes the snapshot next to its destination and renames it into place, so a reader never sees half a file. */
function save(universe: Universe, file: string): number {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const text = JSON.stringify(universe.snapshot());
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, file);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {
      /* nothing to clean up */
    }
    throw e;
  }
  return text.length;
}

async function main(): Promise<void> {
  const opt = parseArgs(process.argv.slice(2));
  const { universe: u, resumed } = load(opt);
  const say = (line: string) => {
    if (!opt.quiet) console.log(line);
  };

  const startTick = u.tick;
  let target = Infinity;
  if (opt.cycles !== undefined) target = Math.min(target, startTick + opt.cycles);
  if (opt.until !== undefined) target = Math.min(target, opt.until);

  let stopping: string | null = null;
  // A terminal's Ctrl-C can reach this process more than once (directly and relayed by the
  // tsx launcher), so repeated signals are simply absorbed: the save below always completes.
  const onSignal = (signal: string) => {
    stopping ??= signal;
  };
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));

  say(
    `${resumed ? 'resumed' : 'created'} ${opt.file} seed="${u.config.seed}" size=${u.size} energy/node=${u.initialEnergy / u.n} mutation=${u.laws.mutationRate} intervention=${u.config.interventionLevel} cycle=${u.tick}` +
      (target === Infinity ? '' : ` target=${target}`) +
      ` tps=${opt.tps || 'max'}`,
  );
  // A new universe exists on disk from its first moment.
  if (!resumed) save(u, opt.file);

  const began = Date.now();
  let lastSave = began;
  let lastSaveTick = u.tick;
  const status = (bytes: number, now: number) => {
    const dt = (now - lastSave) / 1000;
    const rate = dt > 0 ? (u.tick - lastSaveTick) / dt : 0;
    const balanced = u.totalEnergy() === u.expectedEnergy();
    say(`cycle=${u.tick} population=${u.orgs.length} species=${u.livingSpecies()} cycles/s=${rate.toFixed(0)} energy=${balanced ? 'conserved' : 'VIOLATED'} saved=${(bytes / 1024).toFixed(0)}KiB`);
    lastSave = now;
    lastSaveTick = u.tick;
  };

  while (!stopping && u.tick < target) {
    // Work in short slices so that signals and the save timer are noticed promptly.
    const sliceEnd = Date.now() + 20;
    if (opt.tps > 0) {
      const due = Math.floor(((Date.now() - began) / 1000) * opt.tps) - (u.tick - startTick);
      for (let i = 0; i < due && u.tick < target && Date.now() < sliceEnd; i++) u.step();
    } else {
      do {
        for (let i = 0; i < 16 && u.tick < target; i++) u.step();
      } while (u.tick < target && Date.now() < sliceEnd);
    }
    const now = Date.now();
    if (now - lastSave >= opt.saveEvery * 1000) status(save(u, opt.file), now);
    await new Promise<void>((done) => (opt.tps > 0 ? setTimeout(done, Math.max(1, Math.min(50, 1000 / opt.tps))) : setImmediate(done)));
  }

  status(save(u, opt.file), Date.now());
  say(`${stopping ? `stopped by ${stopping}` : 'finished'} at cycle ${u.tick} after ${u.tick - startTick} cycles in ${((Date.now() - began) / 1000).toFixed(1)}s; universe saved to ${opt.file}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
