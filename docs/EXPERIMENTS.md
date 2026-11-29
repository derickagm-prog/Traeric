# Experiments: do initial conditions matter more than chance?

This document reports one experiment on the GENESIS engine. **It was re-run in full after the engine fixes that followed validation** (defects D1–D9 and D11 in `tests/defects.test.ts`); the fix to the mutation operator changes every history with mutation on, so all numbers below replace the earlier ones. Universes with mutation rate 0 came out identical to the earlier run, as they should, since no fix touches their dynamics. Every number below was produced by the script named in the command line and is reproducible bit for bit, because a universe is fully determined by its configuration and seed (verified in `tests/determinism.test.ts`). Nothing here was estimated, rounded by hand from memory, or filled in for runs that were not made.

To regenerate every table: `npx tsx scripts/experiment.ts` (about 3 minutes on 4 cores; the script prints the tables below and `--out <file>` writes them).

## Design

- **Factors.** Grid size (32, 64) × total energy per node (60, 150, 300) × mutation rate (0, 0.002, 0.01, 0.05): 24 conditions.
- **Replication.** 5 seeds per condition (`exp-1` … `exp-5`), 120 universes in all. Replicates are what let the effect of a condition be told apart from the effect of chance.
- **Held fixed.** 10 primordial organisms carrying the primordial genome, default laws, no creator interventions (the universes are created with `interventionLevel: 'observer'`).
- **Horizon.** 20,000 cycles per universe, the same for all. 2,400,000 cycles in total.
- **Measured at the horizon:** population, living species, Shannon diversity over species (natural log), mean and maximum genome length, maximum generation, dominant genome. **Measured over the whole run:** share of each physical action, deaths by cause, discoveries and the cycle of each, extinction.
- **A caveat about the replicates.** The positions of the processing cores are the first thing drawn from the seed, so two universes of the same size and seed have the same geography whatever their energy or mutation rate. Seeds are therefore a blocking factor (paired comparisons across conditions), and "chance" below includes the luck of the geography.

## Reading of the results

What the data supports:

1. **Resources set the population, far beyond seed-to-seed variation.** Going from 60 to 150 units per node separated the populations completely in all 8 size × mutation combinations (every richer universe above every poorer one; gaps of 2.9 to 6.4 seed standard deviations, Table 3). Going from 150 to 300 separated them in 6 of 8 and overlapped in the other 2 (size 32, mutation 0 and 0.002, gaps of 1.3 and 2.3 SD). So the claim holds without reservation for the lower step and for the larger grid, and only as a difference of means on the small grid at the upper step.
2. **The response to resources is sublinear.** At mutation 0 on the 64 grid, mean population in the second half of the run was 670, 1455 and 1894 for 60, 150 and 300 (Table 3): 2.5× the energy gave 2.2× the organisms, a further 2× gave 1.3×. Density per node is nearly the same on both grids (0.16 / 0.39 / 0.49 organisms per node at size 32 against 0.16 / 0.36 / 0.46 at size 64), so the large "size" share of population variance in Table 2 (59%) is area, not a different regime.
3. **Chance accounts for about 2% of the variance in population** over the whole design (Table 2), and for 1% (living species) to 5% (Shannon H) of the variance in diversity. For these outcomes the initial conditions, not the seed, decide the result.
4. **Mutation rate sets diversity, and costs population.** Shannon H rose with mutation rate in every size × energy combination (79% of its variance is the mutation main effect), while mean population fell with it almost everywhere (e.g. 64/150: 1455 → 1257 → 1109 → 998).
5. **Without mutation nothing new ever happens.** In all 30 universes with mutation rate 0 the only species at cycle 20,000 was the primordial one, the only discoveries were replication and generation counts, no attack, share or signal ever occurred and every death was starvation (Tables 4, 5, 6). With mutation, all 88 surviving universes were dominated by a genome other than the primordial one, the primordial genome had vanished from the population in all but one condition (2.4% remaining at 32/150/0.002), and the 88 universes ended with 61 different dominant genomes; 47 of those dominant genomes contain a sensing instruction and 12 an attack, none of which the primordial genome has.
6. **Predation depends on resources.** With mutation on, killing caused 2–13% of deaths at 60 units per node, 41–59% at 150 and 58–73% at 300 (Table 4); energy and mutation together explain 80% of the variance of that share and chance 4% (Table 2). Sharing was discovered in every mutating universe but never became common: its share of actions stayed below 0.7% in every condition's mean and at or below 1.0% in every single universe.
7. **Extinction happened, and only in the harshest corner.** 2 of 120 universes died out, both on the 32 grid at mutation rate 0.05 with 60 units per node (cycles 4302 and 14278). No universe at any other condition went extinct within the horizon.

What the data does not support:

- **Anything about genome length as a function of resources.** Chance accounts for 40% of the variance in mean genome length and energy for 3% (Table 2). Mutation rate has a visible effect (genomes stay at 6 without it and average about 8–9 at 0.05), but beyond that the replicates disagree too much to say more.
- **Statistical significance.** With 5 seeds per condition, Table 2 is a descriptive split of variance, not a test. "Separated" in Table 3 means exactly what it says for these 5 seeds and no more.
- **Long-run or equilibrium claims.** Everything is measured at, or up to, cycle 20,000. One extinction occurred as late as cycle 14,278, so more may lie beyond the horizon; the "max generation" and late discoveries (`memory`, `genome-24`) are still moving at the end.
- **Other laws or other starting populations.** Only default laws and 10 primordial organisms were run.
- **An unexplained observation, reported as such:** without mutation, richer universes went through far *fewer* generations (max generation about 370–413 at 60 units per node, 53–143 at 150, 40–54 at 300, Table 1). We have not investigated why and do not offer the obvious guesses as findings.

## Results

Command: `npx tsx scripts/experiment.ts`

120 universes: sizes 32, 64 × energy per node 60, 150, 300 × mutation rate 0, 0.002, 0.01, 0.05 × 5 seeds (exp-1, exp-2, exp-3, exp-4, exp-5); 20000 cycles each; 10 primordial organisms; default laws; no interventions. Total 2,400,000 cycles simulated in 184 s wall time on 4 processes (696 s of CPU). Energy conservation held at every check in 120/120 universes.

### Table 1. Outcome at the horizon, per condition (mean ± standard deviation across seeds)

Population columns include extinct universes as 0; the other columns average the surviving universes only. "mean pop., 2nd half" is the time-average of the universe's own samples over the second half of the run.

| size | energy | mutation | extinct | final population | mean pop., 2nd half | living species | Shannon H | mean genome length | max genome length | max generation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 0/5 | 163 ± 12 | 165 ± 3 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 370 ± 78 |
| 32 | 60 | 0.002 | 0/5 | 150 ± 22 | 164 ± 9 | 9 ± 3 | 1.32 ± 0.30 | 4.72 ± 0.43 | 6 ± 1 | 404 ± 46 |
| 32 | 60 | 0.01 | 0/5 | 147 ± 15 | 148 ± 12 | 36 ± 4 | 2.62 ± 0.20 | 5.95 ± 1.12 | 9 ± 1 | 346 ± 62 |
| 32 | 60 | 0.05 | 2/5 | 53 ± 49 | 61 ± 49 | 60 ± 9 | 3.80 ± 0.21 | 7.86 ± 1.08 | 12 ± 2 | 241 ± 40 |
| 32 | 150 | 0 | 0/5 | 392 ± 61 | 398 ± 66 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 53 ± 5 |
| 32 | 150 | 0.002 | 0/5 | 300 ± 52 | 321 ± 53 | 20 ± 5 | 1.79 ± 0.11 | 5.77 ± 1.52 | 9 ± 2 | 446 ± 155 |
| 32 | 150 | 0.01 | 0/5 | 272 ± 25 | 287 ± 42 | 78 ± 15 | 3.44 ± 0.30 | 7.78 ± 1.12 | 16 ± 2 | 407 ± 76 |
| 32 | 150 | 0.05 | 0/5 | 242 ± 47 | 245 ± 20 | 172 ± 22 | 4.92 ± 0.18 | 9.04 ± 1.78 | 17 ± 1 | 288 ± 57 |
| 32 | 300 | 0 | 0/5 | 503 ± 75 | 499 ± 77 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 40 ± 3 |
| 32 | 300 | 0.002 | 0/5 | 424 ± 57 | 446 ± 50 | 33 ± 10 | 2.29 ± 0.29 | 6.23 ± 1.99 | 9 ± 3 | 468 ± 41 |
| 32 | 300 | 0.01 | 0/5 | 440 ± 55 | 444 ± 50 | 117 ± 24 | 3.87 ± 0.51 | 7.70 ± 1.60 | 19 ± 1 | 400 ± 63 |
| 32 | 300 | 0.05 | 0/5 | 405 ± 63 | 391 ± 45 | 275 ± 39 | 5.36 ± 0.23 | 8.35 ± 1.11 | 19 ± 3 | 219 ± 45 |
| 64 | 60 | 0 | 0/5 | 681 ± 14 | 670 ± 5 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 413 ± 34 |
| 64 | 60 | 0.002 | 0/5 | 684 ± 28 | 677 ± 18 | 33 ± 5 | 1.88 ± 0.52 | 5.26 ± 0.63 | 9 ± 1 | 388 ± 52 |
| 64 | 60 | 0.01 | 0/5 | 584 ± 62 | 594 ± 43 | 91 ± 14 | 2.69 ± 0.82 | 8.17 ± 1.32 | 15 ± 2 | 326 ± 24 |
| 64 | 60 | 0.05 | 0/5 | 393 ± 28 | 380 ± 36 | 252 ± 19 | 5.19 ± 0.21 | 9.40 ± 1.48 | 19 ± 4 | 249 ± 33 |
| 64 | 150 | 0 | 0/5 | 1446 ± 120 | 1455 ± 122 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 143 ± 62 |
| 64 | 150 | 0.002 | 0/5 | 1203 ± 112 | 1257 ± 124 | 82 ± 8 | 2.80 ± 0.53 | 6.68 ± 1.57 | 11 ± 2 | 558 ± 76 |
| 64 | 150 | 0.01 | 0/5 | 1093 ± 179 | 1109 ± 148 | 238 ± 49 | 4.19 ± 0.53 | 7.91 ± 2.43 | 18 ± 2 | 474 ± 100 |
| 64 | 150 | 0.05 | 0/5 | 942 ± 147 | 998 ± 105 | 628 ± 65 | 6.11 ± 0.08 | 8.89 ± 1.81 | 20 ± 3 | 199 ± 54 |
| 64 | 300 | 0 | 0/5 | 1906 ± 108 | 1894 ± 130 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 54 ± 7 |
| 64 | 300 | 0.002 | 0/5 | 1707 ± 104 | 1746 ± 88 | 106 ± 8 | 3.32 ± 0.26 | 6.49 ± 0.82 | 14 ± 2 | 460 ± 48 |
| 64 | 300 | 0.01 | 0/5 | 1569 ± 234 | 1586 ± 165 | 365 ± 36 | 4.61 ± 0.19 | 7.60 ± 0.75 | 18 ± 2 | 453 ± 63 |
| 64 | 300 | 0.05 | 0/5 | 1522 ± 93 | 1537 ± 83 | 1038 ± 75 | 6.65 ± 0.11 | 9.05 ± 0.42 | 26 ± 2 | 219 ± 84 |

### Table 2. How much of the variation between universes each initial condition explains

Share of the total variance (sum of squares over all runs) attributable to each factor on its own, to the factors in combination, and to chance, i.e. to the difference between replicate seeds of the same condition. Each row sums to 100%. Extinct universes enter with their real values (population 0, 0 species, H = 0); mean genome length and max generation use surviving universes only.

| outcome | energy per node | mutation rate | size | interactions | chance (seed) |
| --- | --- | --- | --- | --- | --- |
| final population | 26.7% | 2.8% | 58.9% | 9.5% | 2.2% |
| mean population, 2nd half | 27.0% | 2.6% | 59.2% | 9.7% | 1.6% |
| living species | 10.1% | 42.3% | 13.0% | 33.4% | 1.1% |
| Shannon H | 6.4% | 78.6% | 3.6% | 6.4% | 5.0% |
| mean genome length (n=118) | 2.8% | 49.9% | 2.5% | 5.2% | 39.5% |
| max generation (n=118) | 2.4% | 54.2% | 0.4% | 29.6% | 13.4% |
| share of deaths by killing | 41.4% | 38.6% | 0.2% | 15.7% | 4.2% |
| attack share of actions | 46.5% | 29.0% | 0.2% | 18.9% | 5.4% |

### Table 3. Resource levels against seed-to-seed variation

For each size and mutation rate: mean population over the second half of the run at each energy level (± SD across seeds), and for each step between adjacent levels the gap between the means divided by the larger of the two SDs. "separated" means every seed at the richer level ended above every seed at the poorer level.

| size | mutation | energy 60 | energy 150 | energy 300 | 60 → 150 | 150 → 300 |
| --- | --- | --- | --- | --- | --- | --- |
| 32 | 0 | 165 ± 3 | 398 ± 66 | 499 ± 77 | 3.5× SD, separated | 1.3× SD, overlapping |
| 32 | 0.002 | 164 ± 9 | 321 ± 53 | 446 ± 50 | 2.9× SD, separated | 2.3× SD, overlapping |
| 32 | 0.01 | 148 ± 12 | 287 ± 42 | 444 ± 50 | 3.3× SD, separated | 3.2× SD, separated |
| 32 | 0.05 | 61 ± 49 | 245 ± 20 | 391 ± 45 | 3.8× SD, separated | 3.2× SD, separated |
| 64 | 0 | 670 ± 5 | 1455 ± 122 | 1894 ± 130 | 6.4× SD, separated | 3.4× SD, separated |
| 64 | 0.002 | 677 ± 18 | 1257 ± 124 | 1746 ± 88 | 4.7× SD, separated | 4.0× SD, separated |
| 64 | 0.01 | 594 ± 43 | 1109 ± 148 | 1586 ± 165 | 3.5× SD, separated | 2.9× SD, separated |
| 64 | 0.05 | 380 ± 36 | 998 ± 105 | 1537 ± 83 | 5.9× SD, separated | 5.2× SD, separated |

### Table 4. What organisms did, and how they died (whole run, mean across seeds)

Share of each physical action among all successful actions, and share of deaths by cause. The primordial genome can only eat, move and replicate.

| size | energy | mutation | eat | move | share | attack | replicate | emit | deaths | starved | killed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 46.5% | 49.0% | 0.00% | 0.0% | 4.5% | 0.00% | 60521 | 100.0% | 0.0% |
| 32 | 60 | 0.002 | 46.0% | 49.6% | 0.01% | 0.1% | 4.3% | 0.04% | 58018 | 98.0% | 2.0% |
| 32 | 60 | 0.01 | 43.6% | 52.1% | 0.05% | 0.4% | 3.5% | 0.27% | 48516 | 93.3% | 6.7% |
| 32 | 60 | 0.05 | 40.6% | 53.9% | 0.37% | 0.7% | 2.5% | 1.87% | 18742 | 88.1% | 11.9% |
| 32 | 150 | 0 | 64.4% | 31.4% | 0.00% | 0.0% | 4.2% | 0.00% | 101916 | 100.0% | 0.0% |
| 32 | 150 | 0.002 | 56.8% | 32.7% | 0.02% | 4.9% | 5.5% | 0.12% | 147196 | 57.6% | 42.4% |
| 32 | 150 | 0.01 | 58.2% | 30.5% | 0.10% | 5.7% | 5.0% | 0.51% | 121550 | 50.4% | 49.6% |
| 32 | 150 | 0.05 | 54.9% | 33.5% | 0.55% | 4.1% | 3.9% | 3.03% | 79365 | 57.1% | 42.9% |
| 32 | 300 | 0 | 71.2% | 25.0% | 0.00% | 0.0% | 3.8% | 0.00% | 111335 | 100.0% | 0.0% |
| 32 | 300 | 0.002 | 60.5% | 20.2% | 0.03% | 12.4% | 6.8% | 0.13% | 266148 | 35.1% | 64.9% |
| 32 | 300 | 0.01 | 60.0% | 20.7% | 0.15% | 12.7% | 5.8% | 0.67% | 230543 | 28.7% | 71.3% |
| 32 | 300 | 0.05 | 64.6% | 19.2% | 0.70% | 8.1% | 4.0% | 3.43% | 129564 | 42.2% | 57.8% |
| 64 | 60 | 0 | 47.2% | 48.3% | 0.00% | 0.0% | 4.5% | 0.00% | 241283 | 100.0% | 0.0% |
| 64 | 60 | 0.002 | 47.7% | 48.0% | 0.01% | 0.1% | 4.1% | 0.04% | 221190 | 98.0% | 2.0% |
| 64 | 60 | 0.01 | 45.8% | 50.0% | 0.04% | 0.6% | 3.4% | 0.23% | 189387 | 90.8% | 9.2% |
| 64 | 60 | 0.05 | 41.5% | 54.0% | 0.20% | 0.7% | 2.4% | 1.14% | 101818 | 87.5% | 12.5% |
| 64 | 150 | 0 | 62.9% | 32.9% | 0.00% | 0.0% | 4.2% | 0.00% | 382174 | 100.0% | 0.0% |
| 64 | 150 | 0.002 | 54.9% | 32.2% | 0.02% | 7.0% | 5.7% | 0.15% | 624925 | 45.7% | 54.3% |
| 64 | 150 | 0.01 | 53.8% | 33.3% | 0.11% | 7.1% | 5.0% | 0.73% | 538031 | 41.4% | 58.6% |
| 64 | 150 | 0.05 | 55.5% | 34.3% | 0.42% | 3.8% | 3.4% | 2.62% | 292005 | 59.4% | 40.6% |
| 64 | 300 | 0 | 69.9% | 26.2% | 0.00% | 0.0% | 3.9% | 0.00% | 438470 | 100.0% | 0.0% |
| 64 | 300 | 0.002 | 58.8% | 22.5% | 0.02% | 12.4% | 6.1% | 0.15% | 957632 | 31.6% | 68.4% |
| 64 | 300 | 0.01 | 57.1% | 22.4% | 0.14% | 14.1% | 5.7% | 0.56% | 909100 | 26.8% | 73.2% |
| 64 | 300 | 0.05 | 62.6% | 21.0% | 0.65% | 8.6% | 3.7% | 3.47% | 488330 | 40.6% | 59.4% |

### Table 5. Discoveries: in how many seeds each occurred, and the median cycle at which it did

Each cell is "seeds in which it happened / 5, median cycle of first occurrence". A dash means it never happened in that condition within 20000 cycles.

| size | energy | mutation | replication | mutation | cooperation | predation | signal | altruism | kin-cooperation | kill | generation-10 | genome-12 | communication | memory | generation-100 | genome-24 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 56 | — | — | — | 5/5, 4424 | — |
| 32 | 60 | 0.002 | 5/5, 2 | 5/5, 4 | 5/5, 598 | 5/5, 169 | 5/5, 220 | 5/5, 604 | 5/5, 598 | 5/5, 169 | 5/5, 68 | 3/5, 1014 | 5/5, 11369 | — | 5/5, 4436 | — |
| 32 | 60 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 54 | 5/5, 47 | 5/5, 21 | 5/5, 54 | 5/5, 118 | 5/5, 48 | 5/5, 56 | 5/5, 490 | 5/5, 461 | 5/5, 8679 | 5/5, 4722 | — |
| 32 | 60 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 18 | 5/5, 22 | 5/5, 8 | 5/5, 22 | 5/5, 18 | 5/5, 22 | 5/5, 70 | 5/5, 48 | 5/5, 82 | 5/5, 219 | 4/5, 6122 | 2/5, 10763 |
| 32 | 150 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 47 | — | — | — | — | — |
| 32 | 150 | 0.002 | 5/5, 2 | 5/5, 13 | 5/5, 90 | 5/5, 31 | 5/5, 93 | 5/5, 509 | 5/5, 90 | 5/5, 31 | 5/5, 47 | 5/5, 3460 | 5/5, 4113 | 2/5, 3223 | 5/5, 5183 | — |
| 32 | 150 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 25 | 5/5, 30 | 5/5, 28 | 5/5, 25 | 5/5, 36 | 5/5, 34 | 5/5, 46 | 5/5, 451 | 5/5, 1015 | 5/5, 1572 | 5/5, 5365 | 2/5, 14477 |
| 32 | 150 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 14 | 5/5, 14 | 5/5, 9 | 5/5, 14 | 5/5, 17 | 5/5, 14 | 5/5, 42 | 5/5, 5 | 5/5, 62 | 5/5, 278 | 5/5, 5382 | 5/5, 5935 |
| 32 | 300 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 44 | — | — | — | — | — |
| 32 | 300 | 0.002 | 5/5, 2 | 5/5, 4 | 5/5, 557 | 5/5, 177 | 5/5, 195 | 5/5, 561 | 5/5, 557 | 5/5, 205 | 5/5, 47 | 5/5, 1159 | 4/5, 5134 | 1/5, 10745 | 5/5, 5082 | — |
| 32 | 300 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 22 | 5/5, 26 | 5/5, 32 | 5/5, 26 | 5/5, 22 | 5/5, 31 | 5/5, 41 | 5/5, 186 | 5/5, 431 | 5/5, 1966 | 5/5, 4887 | 3/5, 10970 |
| 32 | 300 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 8 | 5/5, 11 | 5/5, 15 | 5/5, 19 | 5/5, 10 | 5/5, 14 | 5/5, 40 | 5/5, 2 | 5/5, 110 | 5/5, 488 | 5/5, 8105 | 5/5, 2750 |
| 64 | 60 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 47 | — | — | — | 5/5, 3923 | — |
| 64 | 60 | 0.002 | 5/5, 2 | 5/5, 4 | 5/5, 123 | 5/5, 99 | 5/5, 76 | 5/5, 243 | 5/5, 232 | 5/5, 99 | 5/5, 47 | 5/5, 3336 | 3/5, 8018 | 3/5, 6799 | 5/5, 3644 | — |
| 64 | 60 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 21 | 5/5, 34 | 5/5, 35 | 5/5, 33 | 5/5, 21 | 5/5, 34 | 5/5, 41 | 5/5, 96 | 5/5, 228 | 4/5, 200 | 5/5, 4496 | — |
| 64 | 60 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 20 | 5/5, 15 | 5/5, 5 | 5/5, 21 | 5/5, 20 | 5/5, 20 | 5/5, 49 | 5/5, 28 | 5/5, 70 | 5/5, 64 | 5/5, 5820 | 4/5, 2289 |
| 64 | 150 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 41 | — | — | — | 3/5, 8696 | — |
| 64 | 150 | 0.002 | 5/5, 2 | 5/5, 5 | 5/5, 40 | 5/5, 65 | 5/5, 57 | 5/5, 43 | 5/5, 40 | 5/5, 67 | 5/5, 41 | 5/5, 400 | 5/5, 953 | 4/5, 7105 | 5/5, 3613 | — |
| 64 | 150 | 0.01 | 5/5, 2 | 5/5, 4 | 5/5, 23 | 5/5, 20 | 5/5, 36 | 5/5, 23 | 5/5, 31 | 5/5, 24 | 5/5, 41 | 5/5, 52 | 5/5, 150 | 5/5, 628 | 5/5, 3523 | 5/5, 9436 |
| 64 | 150 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 12 | 5/5, 11 | 5/5, 10 | 5/5, 13 | 5/5, 17 | 5/5, 11 | 5/5, 42 | 5/5, 24 | 5/5, 74 | 5/5, 71 | 5/5, 4580 | 5/5, 1953 |
| 64 | 300 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 41 | — | — | — | 1/5, 9872 | — |
| 64 | 300 | 0.002 | 5/5, 2 | 5/5, 5 | 5/5, 36 | 5/5, 58 | 5/5, 54 | 5/5, 36 | 5/5, 43 | 5/5, 58 | 5/5, 41 | 5/5, 229 | 5/5, 1690 | 4/5, 9471 | 5/5, 4286 | — |
| 64 | 300 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 20 | 5/5, 31 | 5/5, 22 | 5/5, 29 | 5/5, 23 | 5/5, 39 | 5/5, 41 | 5/5, 39 | 5/5, 153 | 5/5, 414 | 5/5, 3789 | 5/5, 7294 |
| 64 | 300 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 15 | 5/5, 16 | 5/5, 11 | 5/5, 17 | 5/5, 18 | 5/5, 22 | 5/5, 42 | 5/5, 14 | 5/5, 65 | 5/5, 56 | 5/5, 5399 | 5/5, 439 |

### Table 6. Did the dominant species change?

Per condition: universes (of the surviving ones) whose most numerous species at the horizon is no longer the primordial genome, the mean share of the population still carrying the primordial genome, and how many different dominant genomes the seeds ended with.

| size | energy | mutation | dominant ≠ primordial | population still primordial | distinct dominant genomes |
| --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 0/5 | 100.0% | 1 |
| 32 | 60 | 0.002 | 5/5 | 0.0% | 3 |
| 32 | 60 | 0.01 | 5/5 | 0.0% | 5 |
| 32 | 60 | 0.05 | 3/3 | 0.0% | 3 |
| 32 | 150 | 0 | 0/5 | 100.0% | 1 |
| 32 | 150 | 0.002 | 5/5 | 2.4% | 5 |
| 32 | 150 | 0.01 | 5/5 | 0.0% | 4 |
| 32 | 150 | 0.05 | 5/5 | 0.0% | 5 |
| 32 | 300 | 0 | 0/5 | 100.0% | 1 |
| 32 | 300 | 0.002 | 5/5 | 0.0% | 5 |
| 32 | 300 | 0.01 | 5/5 | 0.0% | 4 |
| 32 | 300 | 0.05 | 5/5 | 0.0% | 5 |
| 64 | 60 | 0 | 0/5 | 100.0% | 1 |
| 64 | 60 | 0.002 | 5/5 | 0.0% | 3 |
| 64 | 60 | 0.01 | 5/5 | 0.0% | 5 |
| 64 | 60 | 0.05 | 5/5 | 0.0% | 5 |
| 64 | 150 | 0 | 0/5 | 100.0% | 1 |
| 64 | 150 | 0.002 | 5/5 | 0.0% | 5 |
| 64 | 150 | 0.01 | 5/5 | 0.0% | 2 |
| 64 | 150 | 0.05 | 5/5 | 0.0% | 3 |
| 64 | 300 | 0 | 0/5 | 100.0% | 1 |
| 64 | 300 | 0.002 | 5/5 | 0.0% | 5 |
| 64 | 300 | 0.01 | 5/5 | 0.0% | 5 |
| 64 | 300 | 0.05 | 5/5 | 0.0% | 5 |

### Table 7. Every universe

Primordial genome: `EAT REPLICATE RAND IF_NZ TURN_R MOVE`. "dominant" is the most numerous living species at cycle 20000, with its share of the population.

| size | energy | mutation | seed | population | peak | species | H | mean len | max len | max gen | starved | killed | extinct at | dominant genome | share |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | exp-1 | 151 | 224 | 1 | 0.00 | 6.00 | 6 | 413 | 62126 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-2 | 174 | 238 | 1 | 0.00 | 6.00 | 6 | 409 | 62693 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-3 | 168 | 262 | 1 | 0.00 | 6.00 | 6 | 379 | 61379 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-4 | 173 | 236 | 1 | 0.00 | 6.00 | 6 | 234 | 54959 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-5 | 150 | 259 | 1 | 0.00 | 6.00 | 6 | 417 | 61447 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0.002 | exp-1 | 133 | 241 | 11 | 1.39 | 4.65 | 6 | 393 | 59913 | 529 | — | `EAT REPLICATE TURN_R MOVE` | 50% |
| 32 | 60 | 0.002 | exp-2 | 168 | 226 | 5 | 1.38 | 5.34 | 7 | 430 | 59195 | 164 | — | `EAT REPLICATE RAND TURN_R MOVE` | 32% |
| 32 | 60 | 0.002 | exp-3 | 121 | 267 | 7 | 0.87 | 4.17 | 5 | 383 | 59326 | 674 | — | `EAT REPLICATE TURN_R MOVE` | 74% |
| 32 | 60 | 0.002 | exp-4 | 163 | 229 | 12 | 1.70 | 4.88 | 7 | 348 | 47439 | 3499 | — | `EAT REPLICATE EAT TURN_R MOVE` | 38% |
| 32 | 60 | 0.002 | exp-5 | 166 | 271 | 9 | 1.24 | 4.55 | 6 | 468 | 58779 | 574 | — | `EAT REPLICATE TURN_R MOVE` | 51% |
| 32 | 60 | 0.01 | exp-1 | 149 | 208 | 32 | 2.71 | 5.75 | 8 | 448 | 45953 | 1717 | — | `EAT REPLICATE SENSE_ORG IF_GT TURN_R MOVE` | 17% |
| 32 | 60 | 0.01 | exp-2 | 122 | 189 | 35 | 2.61 | 7.52 | 10 | 317 | 46979 | 1298 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_L MOVE` | 30% |
| 32 | 60 | 0.01 | exp-3 | 154 | 238 | 41 | 2.90 | 5.92 | 9 | 304 | 43429 | 5357 | — | `REPLICATE TURN_R EAT MOVE EAT MOVE` | 28% |
| 32 | 60 | 0.01 | exp-4 | 158 | 239 | 32 | 2.41 | 4.39 | 11 | 360 | 43287 | 5990 | — | `EAT REPLICATE` | 39% |
| 32 | 60 | 0.01 | exp-5 | 154 | 238 | 38 | 2.49 | 6.19 | 9 | 302 | 46531 | 2038 | — | `EAT IF_GT REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 34% |
| 32 | 60 | 0.05 | exp-1 | 0 | 168 | 0 | 0.00 | — | 0 | 0 | 2169 | 334 | 4302 | `(none)` | 0% |
| 32 | 60 | 0.05 | exp-2 | 102 | 162 | 68 | 3.90 | 7.80 | 11 | 198 | 22869 | 1758 | — | `REPLICATE STORE EAT SENSE_AHEAD IF_Z TURN_L MOVE` | 11% |
| 32 | 60 | 0.05 | exp-3 | 81 | 185 | 51 | 3.56 | 8.98 | 12 | 249 | 23718 | 2163 | — | `SENSE_AHEAD REPLICATE EAT SENSE_AHEAD IF_GT TURN_L SENSE_HERE TURN_R MOVE` | 15% |
| 32 | 60 | 0.05 | exp-4 | 81 | 194 | 61 | 3.94 | 6.81 | 14 | 277 | 21811 | 6185 | — | `SWAP EAT REPLICATE MOVE` | 7% |
| 32 | 60 | 0.05 | exp-5 | 0 | 172 | 0 | 0.00 | — | 0 | 0 | 11614 | 1088 | 14278 | `(none)` | 0% |
| 32 | 150 | 0 | exp-1 | 421 | 557 | 1 | 0.00 | 6.00 | 6 | 59 | 113039 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-2 | 430 | 575 | 1 | 0.00 | 6.00 | 6 | 50 | 116590 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-3 | 404 | 565 | 1 | 0.00 | 6.00 | 6 | 56 | 104093 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-4 | 283 | 408 | 1 | 0.00 | 6.00 | 6 | 45 | 71312 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-5 | 420 | 553 | 1 | 0.00 | 6.00 | 6 | 53 | 104546 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0.002 | exp-1 | 328 | 555 | 19 | 1.61 | 7.15 | 10 | 345 | 88386 | 19716 | — | `EAT REPLICATE SENSE_ORG IF_NZ SENSE_SELF TURN_R MOVE` | 37% |
| 32 | 150 | 0.002 | exp-2 | 246 | 598 | 24 | 1.81 | 6.16 | 11 | 674 | 75806 | 117976 | — | `EAT ATTACK REPLICATE EAT TURN_L MOVE` | 34% |
| 32 | 150 | 0.002 | exp-3 | 323 | 564 | 26 | 1.89 | 6.75 | 11 | 505 | 87214 | 84151 | — | `SENSE_ORG EAT REPLICATE IF_NZ TURN_R MOVE` | 42% |
| 32 | 150 | 0.002 | exp-4 | 245 | 397 | 13 | 1.80 | 5.51 | 7 | 271 | 57416 | 22996 | — | `EAT REPLICATE RAND TURN_R` | 36% |
| 32 | 150 | 0.002 | exp-5 | 358 | 553 | 19 | 1.85 | 3.28 | 6 | 433 | 82144 | 100174 | — | `EAT REPLICATE TURN_R MOVE` | 28% |
| 32 | 150 | 0.01 | exp-1 | 277 | 517 | 72 | 3.15 | 8.65 | 16 | 363 | 57095 | 63647 | — | `EAT REPLICATE` | 29% |
| 32 | 150 | 0.01 | exp-2 | 278 | 525 | 100 | 3.84 | 8.61 | 17 | 504 | 70434 | 55914 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 19% |
| 32 | 150 | 0.01 | exp-3 | 304 | 557 | 72 | 3.41 | 6.51 | 16 | 380 | 71363 | 65462 | — | `EAT REPLICATE` | 20% |
| 32 | 150 | 0.01 | exp-4 | 265 | 381 | 61 | 3.16 | 6.60 | 16 | 321 | 46171 | 48435 | — | `EAT LOAD REPLICATE INC SWAP` | 20% |
| 32 | 150 | 0.01 | exp-5 | 234 | 531 | 85 | 3.64 | 8.53 | 13 | 465 | 61954 | 67276 | — | `IF_Z REPLICATE EAT EAT TURN_L MOVE ATTACK TURN_R` | 24% |
| 32 | 150 | 0.05 | exp-1 | 289 | 455 | 173 | 4.67 | 6.92 | 17 | 265 | 47131 | 28043 | — | `EAT REPLICATE` | 9% |
| 32 | 150 | 0.05 | exp-2 | 289 | 444 | 208 | 5.18 | 9.61 | 16 | 363 | 48893 | 30610 | — | `TURN_L EAT SENSE_SELF MOVE SENSE_SELF REPLICATE EAT` | 2% |
| 32 | 150 | 0.05 | exp-3 | 186 | 529 | 149 | 4.89 | 11.12 | 17 | 312 | 49307 | 37028 | — | `EAT REPLICATE STORE EAT ADD REPLICATE STORE` | 2% |
| 32 | 150 | 0.05 | exp-4 | 205 | 351 | 160 | 4.95 | 10.10 | 19 | 210 | 33900 | 37759 | — | `EAT STORE EAT REPLICATE REPLICATE INC SENSE_SELF SENSE_SELF` | 3% |
| 32 | 150 | 0.05 | exp-5 | 240 | 488 | 171 | 4.89 | 7.47 | 15 | 290 | 47966 | 36187 | — | `TURN_L MOVE IF_NZ SENSE_SELF EAT REPLICATE` | 5% |
| 32 | 300 | 0 | exp-1 | 553 | 682 | 1 | 0.00 | 6.00 | 6 | 41 | 124810 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-2 | 542 | 682 | 1 | 0.00 | 6.00 | 6 | 39 | 131272 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-3 | 516 | 682 | 1 | 0.00 | 6.00 | 6 | 36 | 110409 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-4 | 371 | 612 | 1 | 0.00 | 6.00 | 6 | 45 | 85838 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-5 | 533 | 682 | 1 | 0.00 | 6.00 | 6 | 38 | 104345 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0.002 | exp-1 | 484 | 676 | 29 | 2.18 | 3.54 | 6 | 467 | 85079 | 232872 | — | `EAT REPLICATE MOVE` | 26% |
| 32 | 300 | 0.002 | exp-2 | 371 | 683 | 50 | 2.63 | 9.13 | 15 | 451 | 84012 | 247410 | — | `EAT REPLICATE EAT ATTACK EAT ATTACK IF_NZ SENSE_ORG MOVE` | 23% |
| 32 | 300 | 0.002 | exp-3 | 447 | 682 | 22 | 1.87 | 6.44 | 9 | 428 | 86052 | 185119 | — | `EAT REPLICATE ATTACK EAT ATTACK IF_NZ TURN_R MOVE` | 32% |
| 32 | 300 | 0.002 | exp-4 | 356 | 614 | 32 | 2.43 | 6.23 | 9 | 456 | 68422 | 41985 | — | `EAT REPLICATE IF_NZ TURN_R` | 21% |
| 32 | 300 | 0.002 | exp-5 | 460 | 683 | 34 | 2.35 | 5.83 | 8 | 536 | 88531 | 211258 | — | `EAT REPLICATE LOAD IF_NZ TURN_R` | 26% |
| 32 | 300 | 0.01 | exp-1 | 425 | 669 | 138 | 4.22 | 9.27 | 17 | 336 | 61780 | 158262 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE EAT ATTACK SENSE_ORG IF_NZ TURN_R MOVE` | 9% |
| 32 | 300 | 0.01 | exp-2 | 451 | 690 | 145 | 4.31 | 9.06 | 21 | 480 | 70406 | 204528 | — | `REPLICATE EAT NOP` | 8% |
| 32 | 300 | 0.01 | exp-3 | 490 | 664 | 116 | 3.99 | 6.36 | 18 | 446 | 69172 | 187593 | — | `REPLICATE EAT NOP` | 8% |
| 32 | 300 | 0.01 | exp-4 | 353 | 585 | 98 | 3.80 | 8.12 | 19 | 343 | 56631 | 81135 | — | `SENSE_ORG IF_NZ REPLICATE IF_NZ TURN_R EAT MOVE` | 16% |
| 32 | 300 | 0.01 | exp-5 | 483 | 674 | 90 | 3.04 | 5.72 | 19 | 394 | 57060 | 206146 | — | `EAT REPLICATE` | 35% |
| 32 | 300 | 0.05 | exp-1 | 447 | 660 | 270 | 5.07 | 6.69 | 15 | 282 | 54497 | 135453 | — | `EAT REPLICATE` | 13% |
| 32 | 300 | 0.05 | exp-2 | 451 | 622 | 301 | 5.47 | 8.83 | 22 | 234 | 55763 | 70058 | — | `SENSE_SIGNAL INC EAT IF_NZ REPLICATE SENSE_AHEAD MOVE ADD SENSE_AHEAD IF_Z TURN_L` | 2% |
| 32 | 300 | 0.05 | exp-3 | 414 | 603 | 306 | 5.61 | 7.98 | 18 | 222 | 52450 | 61994 | — | `REPLICATE EAT ZERO SWAP` | 1% |
| 32 | 300 | 0.05 | exp-4 | 297 | 524 | 209 | 5.19 | 9.65 | 20 | 162 | 38884 | 30179 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_GT TURN_R MOVE SENSE_SIGNAL` | 2% |
| 32 | 300 | 0.05 | exp-5 | 415 | 562 | 288 | 5.48 | 8.62 | 20 | 195 | 52942 | 95600 | — | `REPLICATE SENSE_AHEAD EAT STORE` | 3% |
| 64 | 60 | 0 | exp-1 | 694 | 873 | 1 | 0.00 | 6.00 | 6 | 394 | 245294 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-2 | 682 | 808 | 1 | 0.00 | 6.00 | 6 | 439 | 240471 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-3 | 681 | 815 | 1 | 0.00 | 6.00 | 6 | 366 | 235967 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-4 | 657 | 766 | 1 | 0.00 | 6.00 | 6 | 451 | 247417 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-5 | 689 | 758 | 1 | 0.00 | 6.00 | 6 | 414 | 237264 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0.002 | exp-1 | 672 | 899 | 38 | 2.13 | 5.12 | 8 | 418 | 222030 | 2257 | — | `REPLICATE EAT TURN_R MOVE` | 38% |
| 64 | 60 | 0.002 | exp-2 | 655 | 793 | 39 | 2.25 | 5.16 | 8 | 408 | 218801 | 3259 | — | `EAT REPLICATE TURN_R MOVE` | 38% |
| 64 | 60 | 0.002 | exp-3 | 692 | 787 | 26 | 0.98 | 6.09 | 10 | 295 | 195395 | 6712 | — | `EAT REPLICATE TURN_R SENSE_AHEAD IF_GT MOVE` | 79% |
| 64 | 60 | 0.002 | exp-4 | 674 | 802 | 32 | 2.17 | 5.55 | 8 | 407 | 222216 | 3604 | — | `EAT REPLICATE TURN_R MOVE` | 32% |
| 64 | 60 | 0.002 | exp-5 | 728 | 773 | 31 | 1.88 | 4.37 | 10 | 411 | 225232 | 6442 | — | `EAT REPLICATE TURN_R MOVE` | 36% |
| 64 | 60 | 0.01 | exp-1 | 609 | 865 | 82 | 2.60 | 8.83 | 13 | 290 | 164696 | 10369 | — | `EAT SENSE_HERE IF_GT REPLICATE SENSE_AHEAD TURN_R IF_GT TURN_L MOVE` | 39% |
| 64 | 60 | 0.01 | exp-2 | 604 | 828 | 97 | 3.33 | 6.54 | 16 | 320 | 181228 | 9129 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 23% |
| 64 | 60 | 0.01 | exp-3 | 475 | 763 | 106 | 3.31 | 9.99 | 18 | 357 | 146222 | 32686 | — | `REPLICATE TURN_L EAT SENSE_AHEAD IF_NZ MOVE TURN_L EAT SENSE_AHEAD IF_NZ MOVE` | 27% |
| 64 | 60 | 0.01 | exp-4 | 627 | 753 | 71 | 1.33 | 8.09 | 15 | 332 | 192250 | 8675 | — | `TURN_L EAT IF_NZ REPLICATE IF_NZ TURN_R MOVE SENSE_AHEAD` | 79% |
| 64 | 60 | 0.01 | exp-5 | 604 | 733 | 98 | 2.86 | 7.41 | 14 | 331 | 176280 | 25401 | — | `IF_NZ REPLICATE IF_Z TURN_R MOVE EAT SENSE_AHEAD` | 41% |
| 64 | 60 | 0.05 | exp-1 | 418 | 596 | 243 | 5.08 | 7.73 | 14 | 278 | 95602 | 10467 | — | `EAT SENSE_AHEAD IF_GT REPLICATE IF_Z TURN_R MOVE` | 5% |
| 64 | 60 | 0.05 | exp-2 | 414 | 596 | 276 | 5.33 | 9.97 | 18 | 201 | 95283 | 15111 | — | `MOVE REPLICATE EAT SENSE_AHEAD IF_NZ TURN_L TURN_R` | 4% |
| 64 | 60 | 0.05 | exp-3 | 359 | 576 | 268 | 5.42 | 11.40 | 22 | 265 | 94676 | 15878 | — | `EAT SENSE_HERE IF_NZ EAT SENSE_HERE IF_NZ REPLICATE IF_Z SENSE_AHEAD IF_Z TURN_R MOVE` | 3% |
| 64 | 60 | 0.05 | exp-4 | 408 | 575 | 230 | 4.88 | 8.16 | 18 | 231 | 90002 | 8253 | — | `REPLICATE EAT SENSE_AHEAD IF_Z TURN_R MOVE IF_NZ` | 10% |
| 64 | 60 | 0.05 | exp-5 | 367 | 566 | 244 | 5.25 | 9.72 | 24 | 272 | 70065 | 13753 | — | `IF_Z TURN_L SENSE_ORG MOVE EAT IF_NZ REPLICATE SENSE_AHEAD` | 4% |
| 64 | 150 | 0 | exp-1 | 1519 | 1848 | 1 | 0.00 | 6.00 | 6 | 87 | 403068 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-2 | 1439 | 1854 | 1 | 0.00 | 6.00 | 6 | 129 | 386075 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-3 | 1302 | 1679 | 1 | 0.00 | 6.00 | 6 | 217 | 351133 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-4 | 1604 | 1952 | 1 | 0.00 | 6.00 | 6 | 84 | 418056 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-5 | 1367 | 1736 | 1 | 0.00 | 6.00 | 6 | 199 | 352536 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0.002 | exp-1 | 1334 | 1824 | 73 | 2.30 | 6.13 | 10 | 523 | 321086 | 354679 | — | `EAT IF_Z REPLICATE IF_NZ TURN_R MOVE SENSE_ORG` | 43% |
| 64 | 150 | 0.002 | exp-2 | 1285 | 1844 | 91 | 3.51 | 6.94 | 13 | 589 | 309436 | 294677 | — | `EAT REPLICATE TURN_R LIT 7 MOVE` | 8% |
| 64 | 150 | 0.002 | exp-3 | 1172 | 1755 | 90 | 3.02 | 5.49 | 9 | 672 | 286988 | 362178 | — | `EAT IF_GT REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 23% |
| 64 | 150 | 0.002 | exp-4 | 1047 | 1917 | 76 | 2.26 | 9.28 | 12 | 534 | 232424 | 323950 | — | `EAT ATTACK EAT SENSE_HERE IF_GT REPLICATE SENSE_ORG IF_NZ TURN_L MOVE` | 52% |
| 64 | 150 | 0.002 | exp-5 | 1179 | 1683 | 82 | 2.94 | 5.55 | 11 | 473 | 278339 | 360868 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 21% |
| 64 | 150 | 0.01 | exp-1 | 781 | 1869 | 201 | 3.67 | 11.75 | 19 | 627 | 228459 | 322174 | — | `EAT SENSE_ORG IF_NZ TURN_R SENSE_ORG IF_NZ REPLICATE IF_NZ ATTACK SENSE_HERE IF_Z MOVE` | 26% |
| 64 | 150 | 0.01 | exp-2 | 1203 | 1832 | 255 | 4.47 | 6.36 | 15 | 413 | 248057 | 312380 | — | `EAT REPLICATE` | 11% |
| 64 | 150 | 0.01 | exp-3 | 1165 | 1640 | 227 | 4.31 | 6.85 | 20 | 371 | 209073 | 300466 | — | `EAT REPLICATE` | 12% |
| 64 | 150 | 0.01 | exp-4 | 1111 | 1819 | 313 | 4.88 | 8.78 | 18 | 514 | 220513 | 310683 | — | `EAT REPLICATE` | 5% |
| 64 | 150 | 0.01 | exp-5 | 1207 | 1672 | 192 | 3.66 | 5.79 | 18 | 445 | 208424 | 329926 | — | `EAT REPLICATE` | 21% |
| 64 | 150 | 0.05 | exp-1 | 904 | 1530 | 643 | 6.19 | 9.05 | 25 | 190 | 180463 | 125690 | — | `ATTACK IF_GT REPLICATE SENSE_ORG IF_NZ TURN_L SENSE_SIGNAL EAT MOVE` | 2% |
| 64 | 150 | 0.05 | exp-2 | 704 | 1549 | 521 | 6.10 | 11.95 | 20 | 163 | 157272 | 94621 | — | `REPLICATE EAT SENSE_AHEAD IF_Z TURN_L MOVE` | 1% |
| 64 | 150 | 0.05 | exp-3 | 1023 | 1345 | 659 | 6.10 | 7.84 | 18 | 138 | 165615 | 110492 | — | `EAT REPLICATE` | 6% |
| 64 | 150 | 0.05 | exp-4 | 1001 | 1623 | 624 | 5.98 | 8.13 | 17 | 234 | 185913 | 99182 | — | `EAT REPLICATE` | 5% |
| 64 | 150 | 0.05 | exp-5 | 1077 | 1401 | 695 | 6.19 | 7.47 | 21 | 272 | 172010 | 168769 | — | `EAT REPLICATE` | 5% |
| 64 | 300 | 0 | exp-1 | 1985 | 2702 | 1 | 0.00 | 6.00 | 6 | 49 | 460820 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-2 | 1922 | 2730 | 1 | 0.00 | 6.00 | 6 | 48 | 456045 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-3 | 1766 | 2518 | 1 | 0.00 | 6.00 | 6 | 51 | 413719 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-4 | 2027 | 2726 | 1 | 0.00 | 6.00 | 6 | 60 | 461175 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-5 | 1831 | 2533 | 1 | 0.00 | 6.00 | 6 | 64 | 400590 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0.002 | exp-1 | 1758 | 2714 | 114 | 3.24 | 7.39 | 17 | 447 | 301353 | 725666 | — | `EAT IF_GT REPLICATE SENSE_ORG IF_NZ ATTACK SENSE_ORG IF_NZ ATTACK MOVE` | 20% |
| 64 | 300 | 0.002 | exp-2 | 1663 | 2721 | 106 | 3.56 | 5.94 | 13 | 433 | 281914 | 582672 | — | `EAT IF_GT REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 9% |
| 64 | 300 | 0.002 | exp-3 | 1647 | 2557 | 97 | 2.92 | 5.82 | 14 | 489 | 306898 | 560492 | — | `EAT REPLICATE RAND IF_NZ TURN_R` | 17% |
| 64 | 300 | 0.002 | exp-4 | 1863 | 2670 | 99 | 3.37 | 5.89 | 14 | 526 | 297355 | 899974 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 17% |
| 64 | 300 | 0.002 | exp-5 | 1603 | 2497 | 114 | 3.54 | 7.39 | 14 | 404 | 296063 | 535771 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ ATTACK SENSE_ORG SENSE_ORG IF_NZ ATTACK SENSE_ORG MOVE` | 11% |
| 64 | 300 | 0.01 | exp-1 | 1854 | 2655 | 397 | 4.75 | 7.20 | 17 | 508 | 262627 | 773654 | — | `SENSE_ORG EAT IF_GT REPLICATE IF_NZ TURN_L MOVE` | 13% |
| 64 | 300 | 0.01 | exp-2 | 1241 | 2666 | 329 | 4.37 | 8.42 | 17 | 490 | 245034 | 726947 | — | `EAT SENSE_ORG IF_GT REPLICATE IF_Z MOVE ATTACK SWAP` | 29% |
| 64 | 300 | 0.01 | exp-3 | 1542 | 2459 | 376 | 4.73 | 8.33 | 20 | 412 | 229320 | 507557 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 10% |
| 64 | 300 | 0.01 | exp-4 | 1719 | 2666 | 398 | 4.76 | 7.33 | 18 | 362 | 223797 | 755508 | — | `EAT REPLICATE` | 14% |
| 64 | 300 | 0.01 | exp-5 | 1487 | 2371 | 323 | 4.45 | 6.71 | 20 | 494 | 239999 | 581057 | — | `EAT SENSE_ORG IF_NZ REPLICATE IF_Z MOVE ATTACK` | 19% |
| 64 | 300 | 0.05 | exp-1 | 1597 | 2154 | 1163 | 6.83 | 9.31 | 28 | 341 | 206112 | 453427 | — | `EAT MOVE SENSE_ORG IF_NZ REPLICATE IF_GT TURN_L` | 3% |
| 64 | 300 | 0.05 | exp-2 | 1610 | 2334 | 1054 | 6.63 | 8.59 | 25 | 222 | 195802 | 267700 | — | `MOVE SENSE_SIGNAL IF_GT REPLICATE SENSE_ORG EAT IF_NZ TURN_R` | 3% |
| 64 | 300 | 0.05 | exp-3 | 1444 | 2186 | 983 | 6.59 | 8.96 | 28 | 132 | 181609 | 182472 | — | `EAT IF_GT REPLICATE SENSE_ORG IF_NZ TURN_L MOVE SENSE_SIGNAL` | 5% |
| 64 | 300 | 0.05 | exp-4 | 1554 | 2348 | 996 | 6.55 | 8.77 | 24 | 252 | 208764 | 327246 | — | `EAT REPLICATE` | 2% |
| 64 | 300 | 0.05 | exp-5 | 1404 | 2159 | 994 | 6.67 | 9.63 | 24 | 150 | 169531 | 248985 | — | `IF_GT REPLICATE SENSE_ORG EAT IF_GT TURN_R MOVE SENSE_SIGNAL` | 3% |
