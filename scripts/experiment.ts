/**
 * Do different initial conditions produce different outcomes, beyond chance?
 *
 *   npx tsx scripts/experiment.ts                 full sweep (defaults below)
 *   npx tsx scripts/experiment.ts --seeds 3 --horizon 5000
 *   npx tsx scripts/experiment.ts --out tables.md --json runs.json
 *
 * Sweeps size x energy per node x mutation rate, with several replicate seeds
 * per condition, runs every universe to the same horizon and prints, as
 * Markdown tables: the outcome of each condition (mean and standard deviation
 * across seeds), how much of the variation each factor explains compared with
 * chance, action shares, causes of death, discoveries, and every single run
 * with its dominant genome. Everything printed is measured; nothing is narrated.
 *
 * Options: --seeds n (5)  --horizon cycles (20000)  --sizes 32,64
 *          --energies 60,150,300  --mutations 0,0.002,0.01,0.05
 *          --jobs n (CPU count, at most 8)  --out file.md  --json file.json
 * Runs are independent and deterministic, so --jobs changes speed, not results.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ACT_NAMES, DEFAULT_CONFIG, PRIMORDIAL_GENOME, Universe, disassemble } from '../src/engine';

interface Job {
  seed: string;
  size: number;
  energy: number;
  mutation: number;
  horizon: number;
}

interface Result extends Job {
  population: number;
  /** Mean population over the second half of the run (from the universe's own samples). */
  meanPopulation: number;
  popPeak: number;
  extinctAt: number;
  species: number;
  shannon: number;
  meanLen: number;
  maxLen: number;
  maxGen: number;
  births: number;
  deaths: number;
  starved: number;
  killed: number;
  mutations: number;
  acts: number[];
  discoveries: Array<[string, number]>;
  dominant: string;
  dominantShare: number;
  dominantIsPrimordial: boolean;
  primordialShare: number;
  conserved: boolean;
  ms: number;
}

function runOne(job: Job): Result {
  const t0 = Date.now();
  const u = Universe.create({ ...DEFAULT_CONFIG, seed: job.seed, size: job.size, energyPerCell: job.energy, mutationRate: job.mutation, interventionLevel: 'observer' });
  let extinctAt = -1;
  let conserved = true;
  for (let i = 0; i < job.horizon; i++) {
    u.step();
    if (extinctAt < 0 && u.orgs.length === 0) extinctAt = u.tick;
    if ((i & 1023) === 0 && u.totalEnergy() !== u.expectedEnergy()) conserved = false;
  }
  if (u.totalEnergy() !== u.expectedEnergy()) conserved = false;

  const pop = u.orgs.length;
  let shannon = 0;
  for (const sp of u.species.values()) {
    if (sp.count > 0) {
      const p = sp.count / pop;
      shannon -= p * Math.log(p);
    }
  }
  let lenSum = 0;
  let maxLen = 0;
  let maxGen = 0;
  let primordial = 0;
  const prim = PRIMORDIAL_GENOME.join();
  for (const o of u.orgs) {
    lenSum += o.genome.length;
    if (o.genome.length > maxLen) maxLen = o.genome.length;
    if (o.generation > maxGen) maxGen = o.generation;
    if (o.genome.length === PRIMORDIAL_GENOME.length && Array.from(o.genome).join() === prim) primordial++;
  }
  const late = u.history.filter((h) => h.tick > job.horizon / 2);
  const top = u.topSpecies(1)[0];
  return {
    ...job,
    population: pop,
    meanPopulation: late.length ? late.reduce((s, h) => s + h.pop, 0) / late.length : pop,
    popPeak: u.popPeak,
    extinctAt,
    species: u.livingSpecies(),
    shannon,
    meanLen: pop ? lenSum / pop : NaN,
    maxLen,
    maxGen,
    births: u.totals.births,
    deaths: u.totals.deaths,
    starved: u.totals.starved,
    killed: u.totals.killed,
    mutations: u.totals.mutations,
    acts: u.totals.acts.slice(),
    discoveries: u.discoveries.map((d) => [d.key, d.tick]),
    dominant: top ? disassemble(top.genome).join(' ') : '(none)',
    dominantShare: top && pop ? top.count / pop : 0,
    dominantIsPrimordial: !!top && top.genome.join() === prim,
    primordialShare: pop ? primordial / pop : 0,
    conserved,
    ms: Date.now() - t0,
  };
}

// ------------------------------------------------------------------ arguments

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const list = (name: string, fallback: number[]): number[] => (arg(name) ? arg(name)!.split(',').map(Number) : fallback);

if (arg('worker')) {
  // Child process: run the jobs handed over on stdin, one JSON result per line.
  let input = '';
  process.stdin.on('data', (d) => (input += String(d)));
  process.stdin.on('end', () => {
    for (const job of JSON.parse(input) as Job[]) process.stdout.write(`${JSON.stringify(runOne(job))}\n`);
  });
} else {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

// ----------------------------------------------------------------- statistics

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
function sd(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}
function median(xs: number[]): number {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
}
const f = (x: number, digits = 1): string => (Number.isFinite(x) ? x.toFixed(digits) : '—');
const pm = (xs: number[], digits = 1): string => (xs.length ? `${f(mean(xs), digits)} ± ${f(sd(xs), digits)}` : '—');
const pct = (x: number, digits = 1): string => (Number.isFinite(x) ? `${(100 * x).toFixed(digits)}%` : '—');

function table(head: string[], rows: string[][]): string {
  return [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

type Factor = 'size' | 'energy' | 'mutation';

/**
 * Splits the variance of a metric over all runs (balanced design) into the
 * part explained by each factor alone, the part explained by the factors in
 * combination (interactions), and the part left between replicate seeds of
 * the same condition, i.e. chance. Fractions of the total sum of squares.
 */
function decompose(results: Result[], value: (r: Result) => number): Record<Factor | 'interactions' | 'chance', number> & { total: number } {
  const xs = results.map(value);
  const grand = mean(xs);
  const total = xs.reduce((s, x) => s + (x - grand) ** 2, 0);
  const main = (key: Factor): number => {
    const groups = new Map<number, number[]>();
    results.forEach((r, i) => groups.set(r[key], [...(groups.get(r[key]) ?? []), xs[i]]));
    let ss = 0;
    for (const g of groups.values()) ss += g.length * (mean(g) - grand) ** 2;
    return ss;
  };
  const cells = new Map<string, number[]>();
  results.forEach((r, i) => {
    const k = `${r.size}/${r.energy}/${r.mutation}`;
    cells.set(k, [...(cells.get(k) ?? []), xs[i]]);
  });
  let within = 0;
  for (const g of cells.values()) {
    const m = mean(g);
    within += g.reduce((s, x) => s + (x - m) ** 2, 0);
  }
  const size = main('size');
  const energy = main('energy');
  const mutation = main('mutation');
  const d = total || 1;
  return { size: size / d, energy: energy / d, mutation: mutation / d, interactions: Math.max(0, total - within - size - energy - mutation) / d, chance: within / d, total };
}

// ----------------------------------------------------------------------- main

async function main(): Promise<void> {
  const nSeeds = Number(arg('seeds') ?? 5);
  const horizon = Number(arg('horizon') ?? 20000);
  const sizes = list('sizes', [32, 64]);
  const energies = list('energies', [60, 150, 300]);
  const mutations = list('mutations', [0, 0.002, 0.01, 0.05]);
  const jobsN = Math.max(1, Math.min(Number(arg('jobs') ?? Math.min(8, cpus().length)), 64));
  const seeds = Array.from({ length: nSeeds }, (_, i) => `exp-${i + 1}`);

  const jobs: Job[] = [];
  for (const size of sizes) for (const energy of energies) for (const mutation of mutations) for (const seed of seeds) jobs.push({ seed, size, energy, mutation, horizon });

  // Spread the work: heaviest universes first, each to the least loaded worker.
  const buckets: Job[][] = Array.from({ length: Math.min(jobsN, jobs.length) }, () => []);
  const load = buckets.map(() => 0);
  for (const job of jobs.slice().sort((a, b) => b.size * b.size * b.energy - a.size * a.size * a.energy)) {
    const k = load.indexOf(Math.min(...load));
    buckets[k].push(job);
    load[k] += job.size * job.size * job.energy;
  }

  const t0 = Date.now();
  const results: Result[] = [];
  const self = fileURLToPath(import.meta.url);
  await Promise.all(
    buckets.map(
      (bucket) =>
        new Promise<void>((done, failed) => {
          const child = spawn(process.execPath, [...process.execArgv, self, '--worker', '1'], { stdio: ['pipe', 'pipe', 'inherit'] });
          let buffer = '';
          child.stdout.on('data', (d) => {
            buffer += String(d);
            let nl: number;
            while ((nl = buffer.indexOf('\n')) >= 0) {
              results.push(JSON.parse(buffer.slice(0, nl)) as Result);
              buffer = buffer.slice(nl + 1);
              process.stderr.write(`\r${results.length}/${jobs.length} universes run (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
            }
          });
          child.on('exit', (code) => (code === 0 ? done() : failed(new Error(`worker exited with ${code}`))));
          child.stdin.end(JSON.stringify(bucket));
        }),
    ),
  );
  process.stderr.write('\n');
  const elapsed = (Date.now() - t0) / 1000;

  const order = (r: Job) => sizes.indexOf(r.size) * 1e6 + energies.indexOf(r.energy) * 1e4 + mutations.indexOf(r.mutation) * 100 + seeds.indexOf(r.seed);
  results.sort((a, b) => order(a) - order(b));
  if (results.length !== jobs.length) throw new Error(`expected ${jobs.length} results, got ${results.length}`);

  const out: string[] = [];
  const cmd = `npx tsx scripts/experiment.ts${process.argv.slice(2).filter((a, i, all) => !['--out', '--json', '--jobs'].includes(a) && !['--out', '--json', '--jobs'].includes(all[i - 1])).map((a) => ` ${a}`).join('')}`;
  out.push(`Command: \`${cmd}\``);
  out.push('');
  out.push(
    `${results.length} universes: sizes ${sizes.join(', ')} × energy per node ${energies.join(', ')} × mutation rate ${mutations.join(', ')} × ${nSeeds} seeds (${seeds.join(', ')}); ` +
      `${horizon} cycles each; ${DEFAULT_CONFIG.primordialCount} primordial organisms; default laws; no interventions. ` +
      `Total ${results.reduce((s, r) => s + r.horizon, 0).toLocaleString('en-US')} cycles simulated in ${elapsed.toFixed(0)} s wall time on ${buckets.length} processes ` +
      `(${(results.reduce((s, r) => s + r.ms, 0) / 1000).toFixed(0)} s of CPU). ` +
      `Energy conservation held at every check in ${results.filter((r) => r.conserved).length}/${results.length} universes.`,
  );

  const cellsOf = (size: number, energy: number, mutation: number) => results.filter((r) => r.size === size && r.energy === energy && r.mutation === mutation);
  const alive = (rs: Result[]) => rs.filter((r) => r.population > 0);

  // 1. Outcomes per condition.
  out.push('', '### Table 1. Outcome at the horizon, per condition (mean ± standard deviation across seeds)', '');
  out.push('Population columns include extinct universes as 0; the other columns average the surviving universes only. "mean pop., 2nd half" is the time-average of the universe\'s own samples over the second half of the run.', '');
  const rows1: string[][] = [];
  for (const size of sizes) for (const energy of energies) for (const mutation of mutations) {
    const rs = cellsOf(size, energy, mutation);
    const a = alive(rs);
    rows1.push([
      String(size),
      String(energy),
      String(mutation),
      `${rs.length - a.length}/${rs.length}`,
      pm(rs.map((r) => r.population), 0),
      pm(rs.map((r) => r.meanPopulation), 0),
      pm(a.map((r) => r.species), 0),
      pm(a.map((r) => r.shannon), 2),
      pm(a.map((r) => r.meanLen), 2),
      pm(a.map((r) => r.maxLen), 0),
      pm(a.map((r) => r.maxGen), 0),
    ]);
  }
  out.push(table(['size', 'energy', 'mutation', 'extinct', 'final population', 'mean pop., 2nd half', 'living species', 'Shannon H', 'mean genome length', 'max genome length', 'max generation'], rows1));

  // 2. Effect of conditions versus chance.
  out.push('', '### Table 2. How much of the variation between universes each initial condition explains', '');
  out.push(
    'Share of the total variance (sum of squares over all runs) attributable to each factor on its own, to the factors in combination, and to chance, i.e. to the difference between replicate seeds of the same condition. Each row sums to 100%. ' +
      'Extinct universes enter with their real values (population 0, 0 species, H = 0); mean genome length and max generation use surviving universes only.',
    '',
  );
  const metrics: Array<[string, (r: Result) => number, boolean]> = [
    ['final population', (r) => r.population, false],
    ['mean population, 2nd half', (r) => r.meanPopulation, false],
    ['living species', (r) => r.species, false],
    ['Shannon H', (r) => r.shannon, false],
    ['mean genome length', (r) => r.meanLen, true],
    ['max generation', (r) => r.maxGen, true],
    ['share of deaths by killing', (r) => (r.deaths ? r.killed / r.deaths : 0), false],
    ['attack share of actions', (r) => r.acts[3] / (r.acts.reduce((a, b) => a + b, 0) || 1), false],
  ];
  const rows2: string[][] = [];
  for (const [name, value, survivorsOnly] of metrics) {
    const rs = survivorsOnly ? alive(results) : results;
    const d = decompose(rs, value);
    rows2.push([name + (survivorsOnly && rs.length !== results.length ? ` (n=${rs.length})` : ''), pct(d.energy), pct(d.mutation), pct(d.size), pct(d.interactions), pct(d.chance)]);
  }
  out.push(table(['outcome', 'energy per node', 'mutation rate', 'size', 'interactions', 'chance (seed)'], rows2));

  // 3. Resource level against seed-to-seed variation, directly.
  out.push('', '### Table 3. Resource levels against seed-to-seed variation', '');
  out.push('For each size and mutation rate: mean population over the second half of the run at each energy level (± SD across seeds), and for each step between adjacent levels the gap between the means divided by the larger of the two SDs. "separated" means every seed at the richer level ended above every seed at the poorer level.', '');
  const rows3: string[][] = [];
  for (const size of sizes) for (const mutation of mutations) {
    const per = energies.map((e) => cellsOf(size, e, mutation).map((r) => r.meanPopulation));
    const steps: string[] = [];
    for (let i = 1; i < energies.length; i++) {
      const gap = mean(per[i]) - mean(per[i - 1]);
      const noise = Math.max(sd(per[i]), sd(per[i - 1]));
      const separated = Math.min(...per[i]) > Math.max(...per[i - 1]);
      steps.push(`${f(gap / noise, 1)}× SD, ${separated ? 'separated' : 'overlapping'}`);
    }
    rows3.push([String(size), String(mutation), ...per.map((p) => pm(p, 0)), ...steps]);
  }
  out.push(table(['size', 'mutation', ...energies.map((e) => `energy ${e}`), ...energies.slice(1).map((e, i) => `${energies[i]} → ${e}`)], rows3));

  // 4. Actions and deaths.
  out.push('', '### Table 4. What organisms did, and how they died (whole run, mean across seeds)', '');
  out.push('Share of each physical action among all successful actions, and share of deaths by cause. The primordial genome can only eat, move and replicate.', '');
  const rows4: string[][] = [];
  for (const size of sizes) for (const energy of energies) for (const mutation of mutations) {
    const rs = cellsOf(size, energy, mutation);
    const share = (i: number) => mean(rs.map((r) => r.acts[i] / (r.acts.reduce((a, b) => a + b, 0) || 1)));
    rows4.push([
      String(size),
      String(energy),
      String(mutation),
      ...ACT_NAMES.map((_, i) => pct(share(i), i === 2 || i === 5 ? 2 : 1)),
      f(mean(rs.map((r) => r.deaths)), 0),
      pct(mean(rs.map((r) => (r.deaths ? r.starved / r.deaths : NaN)))),
      pct(mean(rs.map((r) => (r.deaths ? r.killed / r.deaths : NaN)))),
    ]);
  }
  out.push(table(['size', 'energy', 'mutation', ...ACT_NAMES, 'deaths', 'starved', 'killed'], rows4));

  // 5. Discoveries.
  const keys: string[] = [];
  for (const r of results) for (const [k] of r.discoveries) if (!keys.includes(k)) keys.push(k);
  const rank = (k: string) => median(results.flatMap((r) => r.discoveries.filter((d) => d[0] === k).map((d) => d[1])));
  keys.sort((a, b) => rank(a) - rank(b));
  out.push('', '### Table 5. Discoveries: in how many seeds each occurred, and the median cycle at which it did', '');
  out.push(`Each cell is "seeds in which it happened / ${nSeeds}, median cycle of first occurrence". A dash means it never happened in that condition within ${horizon} cycles.`, '');
  const rows5: string[][] = [];
  for (const size of sizes) for (const energy of energies) for (const mutation of mutations) {
    const rs = cellsOf(size, energy, mutation);
    rows5.push([
      String(size),
      String(energy),
      String(mutation),
      ...keys.map((k) => {
        const ticks = rs.flatMap((r) => r.discoveries.filter((d) => d[0] === k).map((d) => d[1]));
        return ticks.length ? `${ticks.length}/${rs.length}, ${f(median(ticks), 0)}` : '—';
      }),
    ]);
  }
  out.push(table(['size', 'energy', 'mutation', ...keys], rows5));

  // 6. Dominant genomes.
  out.push('', '### Table 6. Did the dominant species change?', '');
  out.push('Per condition: universes (of the surviving ones) whose most numerous species at the horizon is no longer the primordial genome, the mean share of the population still carrying the primordial genome, and how many different dominant genomes the seeds ended with.', '');
  const rows6: string[][] = [];
  for (const size of sizes) for (const energy of energies) for (const mutation of mutations) {
    const a = alive(cellsOf(size, energy, mutation));
    rows6.push([String(size), String(energy), String(mutation), `${a.filter((r) => !r.dominantIsPrimordial).length}/${a.length}`, pct(mean(a.map((r) => r.primordialShare))), String(new Set(a.map((r) => r.dominant)).size)]);
  }
  out.push(table(['size', 'energy', 'mutation', 'dominant ≠ primordial', 'population still primordial', 'distinct dominant genomes'], rows6));

  // 7. Every run.
  out.push('', '### Table 7. Every universe', '');
  out.push(`Primordial genome: \`${disassemble(PRIMORDIAL_GENOME).join(' ')}\`. "dominant" is the most numerous living species at cycle ${horizon}, with its share of the population.`, '');
  out.push(
    table(
      ['size', 'energy', 'mutation', 'seed', 'population', 'peak', 'species', 'H', 'mean len', 'max len', 'max gen', 'starved', 'killed', 'extinct at', 'dominant genome', 'share'],
      results.map((r) => [
        String(r.size),
        String(r.energy),
        String(r.mutation),
        r.seed,
        String(r.population),
        String(r.popPeak),
        String(r.species),
        f(r.shannon, 2),
        f(r.meanLen, 2),
        String(r.maxLen),
        String(r.maxGen),
        String(r.starved),
        String(r.killed),
        r.extinctAt < 0 ? '—' : String(r.extinctAt),
        `\`${r.dominant}\``,
        pct(r.dominantShare, 0),
      ]),
    ),
  );

  const text = out.join('\n');
  console.log(text);
  if (arg('out')) writeFileSync(arg('out')!, `${text}\n`);
  if (arg('json')) writeFileSync(arg('json')!, JSON.stringify(results, null, 1));
}
