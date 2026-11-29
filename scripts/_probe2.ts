import { Universe, DEFAULT_CONFIG, PRIMORDIAL_GENOME, OP } from '../src/engine';
// 1. silent mutation search
let found = 0;
for (let s = 0; s < 400 && found < 3; s++) {
  const u = Universe.create({ ...DEFAULT_CONFIG, seed: `silent${s}`, size: 16, mutationRate: 0.02 });
  for (let i = 0; i < 400; i++) {
    u.step();
    const d = u.discoveries.find((d) => d.key === 'mutation');
    if (d) {
      const child = u.byId.get(d.organismId);
      if (child && Array.from(child.genome).join() === PRIMORDIAL_GENOME.join() && d.tick === u.tick) { console.log('silent', s, 'tick', u.tick, 'muts', u.totals.mutations, 'species', u.species.size); found++; }
      break;
    }
  }
}
// 2. zero flux
for (const seed of ['z1','z2','z3']) {
  const u = Universe.create({ ...DEFAULT_CONFIG, seed, size: 16, mutationRate: 0.02 });
  u.setLaw('fluxFraction', 0);
  let peak = 0;
  while (u.orgs.length > 0 && u.tick < 50000) { u.step(); peak = Math.max(peak, u.orgs.length); }
  console.log('zero flux', seed, 'extinct at', u.tick, 'peak', peak, 'cells', u.cellEnergy(), 'res', u.reservoir, u.initialEnergy);
}
// 3. emergence
for (const size of [16, 24]) for (const seed of ['e1','e2','e3','e4','e5','e6']) {
  const t0 = Date.now();
  const u = Universe.create({ ...DEFAULT_CONFIG, seed, size, mutationRate: 0.01 });
  for (let i = 0; i < 4000; i++) u.step();
  const top = u.topSpecies(1)[0];
  console.log(size, seed, 'pop', u.orgs.length, 'dominant', top?.genome.join(','), 'acts', u.totals.acts.join(','), Date.now() - t0, 'ms', u.discoveries.map(d=>d.key).join(' '));
}
