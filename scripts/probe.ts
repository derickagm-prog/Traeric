// Quick look at how a universe behaves. Usage: tsx scripts/probe.ts [seed] [ticks] [size] [energyPerCell] [mutationRate]
import { Universe, DEFAULT_CONFIG, disassemble, hex } from '../src/engine';

const [seed = 'genesis', ticks = '20000', size = '64', epc = '150', mu = '0.01'] = process.argv.slice(2);
const u = Universe.create({ ...DEFAULT_CONFIG, seed, size: +size, energyPerCell: +epc, mutationRate: +mu });
const t0 = Date.now();
const every = Math.max(1, Math.floor(+ticks / 10));
for (let i = 0; i < +ticks; i++) {
  u.step();
  if (u.tick % every === 0) {
    const h = u.history[u.history.length - 1];
    console.log(
      `t=${u.tick} pop=${u.orgs.length} species=${u.livingSpecies()} meanLen=${h?.meanLen.toFixed(1)} maxGen=${h?.maxGen} res=${u.reservoir} cells=${u.cellEnergy()} orgs=${u.organismEnergy()} ok=${u.totalEnergy() === u.expectedEnergy()}`,
    );
  }
}
const ms = Date.now() - t0;
console.log(`${(+ticks / (ms / 1000)).toFixed(0)} ticks/s`);
console.log('totals', JSON.stringify(u.totals));
console.log('discoveries', u.discoveries.map((d) => `${d.tick}:${d.key}`).join(' '));
for (const s of u.topSpecies(5)) console.log(hex(s.id), s.count, disassemble(s.genome).join(' '));
