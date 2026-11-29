# Experiments: do initial conditions matter more than chance?

This document reports one experiment on the GENESIS engine as committed (`src/engine`, unmodified). Every number below was produced by the script named in the command line and is reproducible bit for bit, because a universe is fully determined by its configuration and seed (verified in `tests/determinism.test.ts`). Nothing here was estimated, rounded by hand from memory, or filled in for runs that were not made.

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

1. **Resources set the population, far beyond seed-to-seed variation.** Going from 60 to 150 units per node separated the populations completely in all 8 size × mutation combinations (every richer universe above every poorer one; gaps of 3.4 to 6.9 seed standard deviations, Table 3). Going from 150 to 300 separated them in 6 of 8 and overlapped in the other 2 (size 32, mutation 0 and 0.002, gaps of 1.3 and 1.6 SD). So the claim holds without reservation for the lower step and for the larger grid, and only as a difference of means on the small grid at the upper step.
2. **The response to resources is sublinear.** At mutation 0 on the 64 grid, mean population in the second half of the run was 670, 1455 and 1894 for 60, 150 and 300 (Table 3): 2.5× the energy gave 2.2× the organisms, a further 2× gave 1.3×. Density per node is nearly the same on both grids (0.16 / 0.39 / 0.49 organisms per node at size 32 against 0.16 / 0.36 / 0.46 at size 64), so the large "size" share of population variance in Table 2 (57%) is area, not a different regime.
3. **Chance accounts for about 2% of the variance in population** over the whole design (Table 2), and for 2% (living species) to 7% (Shannon H) of the variance in diversity. For these outcomes the initial conditions, not the seed, decide the result.
4. **Mutation rate sets diversity, and costs population.** Shannon H rose with mutation rate in every size × energy combination (65% of its variance is the mutation main effect), while mean population fell with it almost everywhere (e.g. 64/150: 1455 → 1213 → 1119 → 1013).
5. **Without mutation nothing new ever happens.** In all 30 universes with mutation rate 0 the only species at cycle 20,000 was the primordial one, the only discoveries were replication and generation counts, no attack, share or signal ever occurred and every death was starvation (Tables 4, 5, 6). With mutation, 84 of the 85 surviving universes were dominated by a genome other than the primordial one, the primordial genome had vanished from the population in all but one condition (5.2% remaining at 32/150/0.002), and the 85 universes ended with 64 different dominant genomes; 51 of those dominant genomes contain a sensing instruction and 11 an attack, none of which the primordial genome has.
6. **Predation depends on resources.** With mutation on, killing caused 4–14% of deaths at 60 units per node, 37–54% at 150 and 55–73% at 300 (Table 4); energy and mutation together explain 79% of the variance of that share and chance 6% (Table 2). Sharing was discovered in every mutating universe but never became common: its share of actions stayed below 0.6% in every condition's mean and below 0.7% in every single universe.
7. **Extinction happened, and only in the harshest corner.** 5 of 120 universes died out, all at mutation rate 0.05 with 60 units per node: 4 of 5 on the 32 grid (cycles 3453, 3994, 4287 and 18269) and 1 of 5 on the 64 grid (cycle 9368). No universe at any other condition went extinct within the horizon.

What the data does not support:

- **Anything about genome length as a function of resources.** Chance accounts for 41% of the variance in mean genome length and energy for 3% (Table 2). Mutation rate has a visible effect (genomes stay at 6 without it and average 8–11 at 0.05), but beyond that the replicates disagree too much to say more.
- **Statistical significance.** With 5 seeds per condition, Table 2 is a descriptive split of variance, not a test. "Separated" in Table 3 means exactly what it says for these 5 seeds and no more.
- **Long-run or equilibrium claims.** Everything is measured at, or up to, cycle 20,000. One extinction occurred at cycle 18,269, so more may lie beyond the horizon; the "max generation" and late discoveries (`memory`, `genome-24`) are still moving at the end.
- **Other laws or other starting populations.** Only default laws and 10 primordial organisms were run.
- **An unexplained observation, reported as such:** without mutation, richer universes went through far *fewer* generations (max generation about 370–413 at 60 units per node, 53–143 at 150, 40–54 at 300, Table 1). We have not investigated why and do not offer the obvious guesses as findings.

## Results

Command: `npx tsx scripts/experiment.ts`

120 universes: sizes 32, 64 × energy per node 60, 150, 300 × mutation rate 0, 0.002, 0.01, 0.05 × 5 seeds (exp-1, exp-2, exp-3, exp-4, exp-5); 20000 cycles each; 10 primordial organisms; default laws; no interventions. Total 2,400,000 cycles simulated in 177 s wall time on 4 processes (697 s of CPU). Energy conservation held at every check in 120/120 universes.

### Table 1. Outcome at the horizon, per condition (mean ± standard deviation across seeds)

Population columns include extinct universes as 0; the other columns average the surviving universes only. "mean pop., 2nd half" is the time-average of the universe's own samples over the second half of the run.

| size | energy | mutation | extinct | final population | mean pop., 2nd half | living species | Shannon H | mean genome length | max genome length | max generation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 0/5 | 163 ± 12 | 165 ± 3 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 370 ± 78 |
| 32 | 60 | 0.002 | 0/5 | 153 ± 42 | 152 ± 11 | 7 ± 2 | 0.80 ± 0.45 | 4.42 ± 0.55 | 6 ± 1 | 423 ± 60 |
| 32 | 60 | 0.01 | 0/5 | 148 ± 15 | 142 ± 10 | 32 ± 10 | 2.45 ± 0.83 | 7.47 ± 3.09 | 12 ± 3 | 363 ± 37 |
| 32 | 60 | 0.05 | 4/5 | 20 ± 44 | 30 ± 44 | 61 ± — | 3.49 ± — | 8.53 ± — | 13 ± — | 234 ± — |
| 32 | 150 | 0 | 0/5 | 392 ± 61 | 398 ± 66 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 53 ± 5 |
| 32 | 150 | 0.002 | 0/5 | 333 ± 75 | 347 ± 57 | 23 ± 4 | 2.08 ± 0.35 | 5.94 ± 1.34 | 10 ± 3 | 426 ± 99 |
| 32 | 150 | 0.01 | 0/5 | 286 ± 34 | 297 ± 36 | 75 ± 16 | 3.40 ± 0.47 | 8.27 ± 3.06 | 15 ± 1 | 426 ± 67 |
| 32 | 150 | 0.05 | 0/5 | 198 ± 47 | 222 ± 24 | 141 ± 21 | 4.72 ± 0.09 | 10.56 ± 2.59 | 20 ± 4 | 247 ± 80 |
| 32 | 300 | 0 | 0/5 | 503 ± 75 | 499 ± 77 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 40 ± 3 |
| 32 | 300 | 0.002 | 0/5 | 435 ± 71 | 439 ± 57 | 37 ± 5 | 2.34 ± 0.30 | 6.29 ± 1.13 | 12 ± 2 | 350 ± 125 |
| 32 | 300 | 0.01 | 0/5 | 452 ± 72 | 451 ± 61 | 114 ± 27 | 3.67 ± 0.53 | 7.18 ± 1.62 | 17 ± 6 | 432 ± 121 |
| 32 | 300 | 0.05 | 0/5 | 404 ± 48 | 405 ± 51 | 259 ± 25 | 5.25 ± 0.14 | 8.26 ± 1.02 | 21 ± 3 | 196 ± 67 |
| 64 | 60 | 0 | 0/5 | 681 ± 14 | 670 ± 5 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 413 ± 34 |
| 64 | 60 | 0.002 | 0/5 | 651 ± 53 | 651 ± 32 | 33 ± 5 | 2.13 ± 0.17 | 5.40 ± 0.45 | 9 ± 2 | 433 ± 59 |
| 64 | 60 | 0.01 | 0/5 | 587 ± 57 | 602 ± 40 | 87 ± 5 | 2.42 ± 0.37 | 7.67 ± 1.20 | 14 ± 3 | 302 ± 32 |
| 64 | 60 | 0.05 | 1/5 | 319 ± 183 | 324 ± 182 | 258 ± 7 | 5.19 ± 0.19 | 10.34 ± 1.49 | 18 ± 3 | 229 ± 23 |
| 64 | 150 | 0 | 0/5 | 1446 ± 120 | 1455 ± 122 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 143 ± 62 |
| 64 | 150 | 0.002 | 0/5 | 1157 ± 123 | 1213 ± 82 | 79 ± 7 | 2.72 ± 0.21 | 6.96 ± 0.64 | 13 ± 1 | 532 ± 165 |
| 64 | 150 | 0.01 | 0/5 | 1114 ± 171 | 1119 ± 147 | 260 ± 36 | 4.31 ± 0.24 | 8.37 ± 1.90 | 17 ± 4 | 412 ± 97 |
| 64 | 150 | 0.05 | 0/5 | 999 ± 146 | 1013 ± 122 | 631 ± 112 | 6.02 ± 0.24 | 8.09 ± 1.19 | 20 ± 2 | 237 ± 65 |
| 64 | 300 | 0 | 0/5 | 1906 ± 108 | 1894 ± 130 | 1 ± 0 | 0.00 ± 0.00 | 6.00 ± 0.00 | 6 ± 0 | 54 ± 7 |
| 64 | 300 | 0.002 | 0/5 | 1705 ± 137 | 1701 ± 129 | 108 ± 18 | 3.12 ± 0.27 | 7.27 ± 0.45 | 14 ± 1 | 453 ± 74 |
| 64 | 300 | 0.01 | 0/5 | 1620 ± 93 | 1681 ± 84 | 394 ± 29 | 4.80 ± 0.13 | 7.78 ± 0.48 | 19 ± 2 | 442 ± 42 |
| 64 | 300 | 0.05 | 0/5 | 1513 ± 86 | 1537 ± 72 | 972 ± 61 | 6.50 ± 0.17 | 8.92 ± 0.76 | 26 ± 2 | 197 ± 56 |

### Table 2. How much of the variation between universes each initial condition explains

Share of the total variance (sum of squares over all runs) attributable to each factor on its own, to the factors in combination, and to chance, i.e. to the difference between replicate seeds of the same condition. Each row sums to 100%. Extinct universes enter with their real values (population 0, 0 species, H = 0); mean genome length and max generation use surviving universes only.

| outcome | energy per node | mutation rate | size | interactions | chance (seed) |
| --- | --- | --- | --- | --- | --- |
| final population | 28.0% | 3.0% | 57.3% | 9.6% | 2.1% |
| mean population, 2nd half | 28.2% | 2.7% | 57.7% | 9.7% | 1.7% |
| living species | 11.2% | 38.4% | 14.1% | 34.1% | 2.2% |
| Shannon H | 11.3% | 65.1% | 4.5% | 11.6% | 7.4% |
| mean genome length (n=115) | 3.0% | 45.4% | 1.0% | 10.0% | 40.6% |
| max generation (n=115) | 5.6% | 50.2% | 0.5% | 25.5% | 18.2% |
| share of deaths by killing | 40.1% | 38.5% | 0.1% | 15.6% | 5.7% |
| attack share of actions | 46.2% | 28.4% | 0.1% | 20.0% | 5.3% |

### Table 3. Resource levels against seed-to-seed variation

For each size and mutation rate: mean population over the second half of the run at each energy level (± SD across seeds), and for each step between adjacent levels the gap between the means divided by the larger of the two SDs. "separated" means every seed at the richer level ended above every seed at the poorer level.

| size | mutation | energy 60 | energy 150 | energy 300 | 60 → 150 | 150 → 300 |
| --- | --- | --- | --- | --- | --- | --- |
| 32 | 0 | 165 ± 3 | 398 ± 66 | 499 ± 77 | 3.5× SD, separated | 1.3× SD, overlapping |
| 32 | 0.002 | 152 ± 11 | 347 ± 57 | 439 ± 57 | 3.4× SD, separated | 1.6× SD, overlapping |
| 32 | 0.01 | 142 ± 10 | 297 ± 36 | 451 ± 61 | 4.4× SD, separated | 2.5× SD, separated |
| 32 | 0.05 | 30 ± 44 | 222 ± 24 | 405 ± 51 | 4.4× SD, separated | 3.6× SD, separated |
| 64 | 0 | 670 ± 5 | 1455 ± 122 | 1894 ± 130 | 6.4× SD, separated | 3.4× SD, separated |
| 64 | 0.002 | 651 ± 32 | 1213 ± 82 | 1701 ± 129 | 6.9× SD, separated | 3.8× SD, separated |
| 64 | 0.01 | 602 ± 40 | 1119 ± 147 | 1681 ± 84 | 3.5× SD, separated | 3.8× SD, separated |
| 64 | 0.05 | 324 ± 182 | 1013 ± 122 | 1537 ± 72 | 3.8× SD, separated | 4.3× SD, separated |

### Table 4. What organisms did, and how they died (whole run, mean across seeds)

Share of each physical action among all successful actions, and share of deaths by cause. The primordial genome can only eat, move and replicate.

| size | energy | mutation | eat | move | share | attack | replicate | emit | deaths | starved | killed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 46.5% | 49.0% | 0.00% | 0.0% | 4.5% | 0.00% | 60521 | 100.0% | 0.0% |
| 32 | 60 | 0.002 | 44.3% | 50.6% | 0.01% | 0.5% | 4.5% | 0.04% | 59881 | 94.5% | 5.5% |
| 32 | 60 | 0.01 | 45.0% | 50.2% | 0.05% | 0.5% | 3.9% | 0.23% | 49122 | 92.1% | 7.9% |
| 32 | 60 | 0.05 | 40.6% | 53.9% | 0.26% | 0.8% | 2.9% | 1.60% | 10499 | 86.5% | 13.5% |
| 32 | 150 | 0 | 64.4% | 31.4% | 0.00% | 0.0% | 4.2% | 0.00% | 101916 | 100.0% | 0.0% |
| 32 | 150 | 0.002 | 60.8% | 29.6% | 0.02% | 4.0% | 5.4% | 0.14% | 140793 | 62.1% | 37.9% |
| 32 | 150 | 0.01 | 58.0% | 31.4% | 0.09% | 5.0% | 4.7% | 0.72% | 117766 | 54.7% | 45.3% |
| 32 | 150 | 0.05 | 55.5% | 33.9% | 0.45% | 3.7% | 3.6% | 2.91% | 71882 | 60.8% | 39.2% |
| 32 | 300 | 0 | 71.2% | 25.0% | 0.00% | 0.0% | 3.8% | 0.00% | 111335 | 100.0% | 0.0% |
| 32 | 300 | 0.002 | 61.2% | 19.0% | 0.02% | 12.9% | 6.7% | 0.09% | 255232 | 33.2% | 66.8% |
| 32 | 300 | 0.01 | 61.3% | 19.6% | 0.14% | 12.2% | 5.8% | 1.00% | 238058 | 31.5% | 68.5% |
| 32 | 300 | 0.05 | 63.3% | 19.5% | 0.58% | 7.9% | 3.8% | 4.96% | 127867 | 40.9% | 59.1% |
| 64 | 60 | 0 | 47.2% | 48.3% | 0.00% | 0.0% | 4.5% | 0.00% | 241283 | 100.0% | 0.0% |
| 64 | 60 | 0.002 | 46.0% | 49.5% | 0.01% | 0.3% | 4.1% | 0.06% | 224146 | 95.8% | 4.2% |
| 64 | 60 | 0.01 | 45.7% | 50.5% | 0.04% | 0.5% | 3.1% | 0.18% | 183494 | 90.8% | 9.2% |
| 64 | 60 | 0.05 | 41.2% | 54.1% | 0.24% | 0.7% | 2.5% | 1.25% | 90969 | 88.2% | 11.8% |
| 64 | 150 | 0 | 62.9% | 32.9% | 0.00% | 0.0% | 4.2% | 0.00% | 382174 | 100.0% | 0.0% |
| 64 | 150 | 0.002 | 56.2% | 31.5% | 0.02% | 6.3% | 5.8% | 0.17% | 614978 | 48.7% | 51.3% |
| 64 | 150 | 0.01 | 55.9% | 32.6% | 0.09% | 6.3% | 4.6% | 0.51% | 484444 | 46.3% | 53.7% |
| 64 | 150 | 0.05 | 56.8% | 34.0% | 0.39% | 3.1% | 3.2% | 2.42% | 272453 | 63.2% | 36.8% |
| 64 | 300 | 0 | 69.9% | 26.2% | 0.00% | 0.0% | 3.9% | 0.00% | 438470 | 100.0% | 0.0% |
| 64 | 300 | 0.002 | 57.1% | 23.2% | 0.03% | 13.5% | 6.0% | 0.14% | 990323 | 27.4% | 72.6% |
| 64 | 300 | 0.01 | 58.7% | 22.0% | 0.12% | 12.9% | 5.6% | 0.66% | 887660 | 28.5% | 71.5% |
| 64 | 300 | 0.05 | 63.8% | 21.5% | 0.59% | 7.4% | 3.4% | 3.33% | 438349 | 44.6% | 55.4% |

### Table 5. Discoveries: in how many seeds each occurred, and the median cycle at which it did

Each cell is "seeds in which it happened / 5, median cycle of first occurrence". A dash means it never happened in that condition within 20000 cycles.

| size | energy | mutation | replication | mutation | cooperation | signal | predation | kin-cooperation | kill | altruism | generation-10 | genome-12 | communication | memory | genome-24 | generation-100 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 56 | — | — | — | — | 5/5, 4424 |
| 32 | 60 | 0.002 | 5/5, 2 | 5/5, 4 | 5/5, 1729 | 5/5, 711 | 5/5, 407 | 5/5, 1729 | 5/5, 407 | 5/5, 1859 | 5/5, 56 | 4/5, 3402 | 3/5, 13105 | — | — | 5/5, 4202 |
| 32 | 60 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 27 | 5/5, 43 | 5/5, 139 | 5/5, 73 | 5/5, 166 | 5/5, 27 | 5/5, 56 | 5/5, 805 | 5/5, 2739 | 3/5, 3520 | — | 5/5, 4406 |
| 32 | 60 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 8 | 5/5, 12 | 5/5, 5 | 5/5, 8 | 5/5, 5 | 5/5, 36 | 5/5, 101 | 5/5, 17 | 5/5, 158 | 4/5, 301 | 3/5, 6002 | 2/5, 6330 |
| 32 | 150 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 47 | — | — | — | — | — |
| 32 | 150 | 0.002 | 5/5, 2 | 5/5, 13 | 5/5, 162 | 5/5, 156 | 5/5, 148 | 5/5, 732 | 5/5, 154 | 5/5, 265 | 5/5, 47 | 5/5, 1519 | 4/5, 4882 | 4/5, 11353 | 1/5, 18017 | 5/5, 5407 |
| 32 | 150 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 51 | 5/5, 36 | 5/5, 25 | 5/5, 58 | 5/5, 29 | 5/5, 51 | 5/5, 47 | 5/5, 46 | 5/5, 573 | 5/5, 4653 | — | 5/5, 4157 |
| 32 | 150 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 14 | 5/5, 10 | 5/5, 15 | 5/5, 14 | 5/5, 20 | 5/5, 29 | 5/5, 53 | 5/5, 5 | 5/5, 70 | 5/5, 55 | 5/5, 3798 | 5/5, 5523 |
| 32 | 300 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 44 | — | — | — | — | — |
| 32 | 300 | 0.002 | 5/5, 2 | 5/5, 4 | 5/5, 241 | 5/5, 160 | 5/5, 57 | 5/5, 474 | 5/5, 57 | 5/5, 241 | 5/5, 62 | 5/5, 2273 | 5/5, 4936 | 2/5, 15550 | — | 5/5, 8041 |
| 32 | 300 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 14 | 5/5, 23 | 5/5, 32 | 5/5, 16 | 5/5, 36 | 5/5, 35 | 5/5, 43 | 5/5, 264 | 5/5, 822 | 5/5, 3589 | 3/5, 15878 | 5/5, 4328 |
| 32 | 300 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 13 | 5/5, 7 | 5/5, 12 | 5/5, 15 | 5/5, 14 | 5/5, 19 | 5/5, 42 | 5/5, 2 | 5/5, 55 | 5/5, 92 | 5/5, 1697 | 5/5, 7617 |
| 64 | 60 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 47 | — | — | — | — | 5/5, 3923 |
| 64 | 60 | 0.002 | 5/5, 2 | 5/5, 4 | 5/5, 194 | 5/5, 132 | 5/5, 73 | 5/5, 343 | 5/5, 84 | 5/5, 194 | 5/5, 47 | 5/5, 150 | 4/5, 1731 | 2/5, 5271 | — | 5/5, 3665 |
| 64 | 60 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 29 | 5/5, 63 | 5/5, 44 | 5/5, 38 | 5/5, 48 | 5/5, 29 | 5/5, 56 | 5/5, 47 | 5/5, 126 | 5/5, 1095 | — | 5/5, 4934 |
| 64 | 60 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 16 | 5/5, 22 | 5/5, 10 | 5/5, 28 | 5/5, 11 | 5/5, 24 | 5/5, 46 | 5/5, 28 | 5/5, 88 | 5/5, 65 | 4/5, 4157 | 5/5, 4345 |
| 64 | 150 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 41 | — | — | — | — | 3/5, 8696 |
| 64 | 150 | 0.002 | 5/5, 2 | 5/5, 5 | 5/5, 75 | 5/5, 42 | 5/5, 65 | 5/5, 86 | 5/5, 77 | 5/5, 75 | 5/5, 41 | 5/5, 364 | 5/5, 1669 | 5/5, 9569 | — | 5/5, 4601 |
| 64 | 150 | 0.01 | 5/5, 2 | 5/5, 4 | 5/5, 26 | 5/5, 26 | 5/5, 28 | 5/5, 37 | 5/5, 34 | 5/5, 29 | 5/5, 41 | 5/5, 46 | 5/5, 345 | 5/5, 606 | 4/5, 15410 | 5/5, 3833 |
| 64 | 150 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 12 | 5/5, 10 | 5/5, 16 | 5/5, 12 | 5/5, 23 | 5/5, 19 | 5/5, 46 | 5/5, 21 | 5/5, 61 | 5/5, 46 | 5/5, 1013 | 5/5, 5077 |
| 64 | 300 | 0 | 5/5, 2 | — | — | — | — | — | — | — | 5/5, 41 | — | — | — | — | 1/5, 9872 |
| 64 | 300 | 0.002 | 5/5, 2 | 5/5, 5 | 5/5, 77 | 5/5, 62 | 5/5, 38 | 5/5, 81 | 5/5, 38 | 5/5, 77 | 5/5, 41 | 5/5, 381 | 5/5, 306 | 5/5, 5992 | 1/5, 16163 | 5/5, 3500 |
| 64 | 300 | 0.01 | 5/5, 2 | 5/5, 2 | 5/5, 24 | 5/5, 26 | 5/5, 27 | 5/5, 27 | 5/5, 30 | 5/5, 24 | 5/5, 40 | 5/5, 118 | 5/5, 115 | 5/5, 998 | 5/5, 7811 | 5/5, 3778 |
| 64 | 300 | 0.05 | 5/5, 2 | 5/5, 2 | 5/5, 18 | 5/5, 11 | 5/5, 19 | 5/5, 18 | 5/5, 22 | 5/5, 24 | 5/5, 40 | 5/5, 25 | 5/5, 69 | 5/5, 50 | 5/5, 1410 | 5/5, 6249 |

### Table 6. Did the dominant species change?

Per condition: universes (of the surviving ones) whose most numerous species at the horizon is no longer the primordial genome, the mean share of the population still carrying the primordial genome, and how many different dominant genomes the seeds ended with.

| size | energy | mutation | dominant ≠ primordial | population still primordial | distinct dominant genomes |
| --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | 0/5 | 100.0% | 1 |
| 32 | 60 | 0.002 | 5/5 | 0.0% | 2 |
| 32 | 60 | 0.01 | 5/5 | 0.0% | 5 |
| 32 | 60 | 0.05 | 1/1 | 0.0% | 1 |
| 32 | 150 | 0 | 0/5 | 100.0% | 1 |
| 32 | 150 | 0.002 | 4/5 | 5.2% | 5 |
| 32 | 150 | 0.01 | 5/5 | 0.0% | 5 |
| 32 | 150 | 0.05 | 5/5 | 0.0% | 5 |
| 32 | 300 | 0 | 0/5 | 100.0% | 1 |
| 32 | 300 | 0.002 | 5/5 | 0.0% | 5 |
| 32 | 300 | 0.01 | 5/5 | 0.0% | 4 |
| 32 | 300 | 0.05 | 5/5 | 0.0% | 4 |
| 64 | 60 | 0 | 0/5 | 100.0% | 1 |
| 64 | 60 | 0.002 | 5/5 | 0.0% | 3 |
| 64 | 60 | 0.01 | 5/5 | 0.0% | 5 |
| 64 | 60 | 0.05 | 4/4 | 0.0% | 4 |
| 64 | 150 | 0 | 0/5 | 100.0% | 1 |
| 64 | 150 | 0.002 | 5/5 | 0.0% | 5 |
| 64 | 150 | 0.01 | 5/5 | 0.0% | 5 |
| 64 | 150 | 0.05 | 5/5 | 0.0% | 4 |
| 64 | 300 | 0 | 0/5 | 100.0% | 1 |
| 64 | 300 | 0.002 | 5/5 | 0.0% | 4 |
| 64 | 300 | 0.01 | 5/5 | 0.0% | 4 |
| 64 | 300 | 0.05 | 5/5 | 0.0% | 4 |

### Table 7. Every universe

Primordial genome: `EAT REPLICATE RAND IF_NZ TURN_R MOVE`. "dominant" is the most numerous living species at cycle 20000, with its share of the population.

| size | energy | mutation | seed | population | peak | species | H | mean len | max len | max gen | starved | killed | extinct at | dominant genome | share |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 60 | 0 | exp-1 | 151 | 224 | 1 | 0.00 | 6.00 | 6 | 413 | 62126 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-2 | 174 | 238 | 1 | 0.00 | 6.00 | 6 | 409 | 62693 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-3 | 168 | 262 | 1 | 0.00 | 6.00 | 6 | 379 | 61379 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-4 | 173 | 236 | 1 | 0.00 | 6.00 | 6 | 234 | 54959 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0 | exp-5 | 150 | 259 | 1 | 0.00 | 6.00 | 6 | 417 | 61447 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 60 | 0.002 | exp-1 | 193 | 230 | 5 | 0.55 | 4.13 | 5 | 375 | 61125 | 260 | — | `EAT REPLICATE TURN_R MOVE` | 83% |
| 32 | 60 | 0.002 | exp-2 | 173 | 248 | 7 | 1.31 | 4.31 | 6 | 380 | 59667 | 101 | — | `EAT REPLICATE TURN_R MOVE` | 50% |
| 32 | 60 | 0.002 | exp-3 | 161 | 256 | 8 | 0.72 | 4.22 | 6 | 450 | 59261 | 302 | — | `EAT REPLICATE TURN_R MOVE` | 82% |
| 32 | 60 | 0.002 | exp-4 | 82 | 228 | 10 | 1.20 | 5.39 | 7 | 516 | 44221 | 14644 | — | `EAT ATTACK REPLICATE TURN_L MOVE` | 54% |
| 32 | 60 | 0.002 | exp-5 | 157 | 265 | 4 | 0.22 | 4.04 | 5 | 394 | 58842 | 982 | — | `EAT REPLICATE TURN_R MOVE` | 96% |
| 32 | 60 | 0.01 | exp-1 | 134 | 203 | 42 | 3.14 | 12.58 | 15 | 371 | 44174 | 2250 | — | `REPLICATE SENSE_ORG IF_NZ TURN_R EAT SENSE_ORG MOVE IF_NZ TURN_R EAT MOVE` | 18% |
| 32 | 60 | 0.01 | exp-2 | 130 | 219 | 30 | 2.74 | 5.20 | 8 | 398 | 48819 | 2500 | — | `EAT REPLICATE TURN_L MOVE` | 18% |
| 32 | 60 | 0.01 | exp-3 | 151 | 252 | 16 | 1.17 | 6.24 | 10 | 302 | 45083 | 1039 | — | `EAT REPLICATE IF_NZ MOVE TURN_R SENSE_AHEAD` | 72% |
| 32 | 60 | 0.01 | exp-4 | 164 | 253 | 39 | 3.09 | 8.09 | 14 | 382 | 38713 | 11858 | — | `EAT LOAD EAT REPLICATE EAT TURN_R MOVE STORE` | 16% |
| 32 | 60 | 0.01 | exp-5 | 161 | 230 | 33 | 2.12 | 5.25 | 14 | 360 | 48983 | 2189 | — | `EAT REPLICATE TURN_R MOVE` | 48% |
| 32 | 60 | 0.05 | exp-1 | 0 | 181 | 0 | 0.00 | — | 0 | 0 | 1482 | 295 | 4287 | `(none)` | 0% |
| 32 | 60 | 0.05 | exp-2 | 0 | 171 | 0 | 0.00 | — | 0 | 0 | 1963 | 204 | 3994 | `(none)` | 0% |
| 32 | 60 | 0.05 | exp-3 | 99 | 191 | 61 | 3.49 | 8.53 | 13 | 234 | 23775 | 3133 | — | `LOAD MOVE REPLICATE EAT SENSE_AHEAD IF_Z TURN_R` | 25% |
| 32 | 60 | 0.05 | exp-4 | 0 | 204 | 0 | 0.00 | — | 0 | 0 | 2385 | 634 | 3453 | `(none)` | 0% |
| 32 | 60 | 0.05 | exp-5 | 0 | 166 | 0 | 0.00 | — | 0 | 0 | 16992 | 1634 | 18269 | `(none)` | 0% |
| 32 | 150 | 0 | exp-1 | 421 | 557 | 1 | 0.00 | 6.00 | 6 | 59 | 113039 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-2 | 430 | 575 | 1 | 0.00 | 6.00 | 6 | 50 | 116590 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-3 | 404 | 565 | 1 | 0.00 | 6.00 | 6 | 56 | 104093 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-4 | 283 | 408 | 1 | 0.00 | 6.00 | 6 | 45 | 71312 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0 | exp-5 | 420 | 553 | 1 | 0.00 | 6.00 | 6 | 53 | 104546 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 150 | 0.002 | exp-1 | 243 | 538 | 23 | 2.31 | 7.22 | 13 | 513 | 83407 | 75651 | — | `IF_GT REPLICATE EAT SENSE_ORG TURN_L MOVE ATTACK` | 28% |
| 32 | 150 | 0.002 | exp-2 | 417 | 581 | 18 | 1.70 | 6.05 | 9 | 355 | 89247 | 52855 | — | `EAT REPLICATE TURN_R SENSE_AHEAD IF_NZ MOVE` | 51% |
| 32 | 150 | 0.002 | exp-3 | 375 | 565 | 20 | 1.70 | 4.86 | 8 | 506 | 83224 | 71563 | — | `EAT REPLICATE SENSE_AHEAD TURN_L IF_NZ TURN_R MOVE` | 34% |
| 32 | 150 | 0.002 | exp-4 | 265 | 399 | 26 | 2.37 | 7.25 | 12 | 289 | 63579 | 1981 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 26% |
| 32 | 150 | 0.002 | exp-5 | 363 | 554 | 27 | 2.33 | 4.31 | 7 | 465 | 80867 | 101591 | — | `EAT REPLICATE TURN_R` | 23% |
| 32 | 150 | 0.01 | exp-1 | 291 | 535 | 56 | 2.68 | 6.96 | 14 | 412 | 68824 | 73761 | — | `SENSE_ORG IF_GT REPLICATE EAT IF_NZ TURN_L MOVE` | 31% |
| 32 | 150 | 0.01 | exp-2 | 236 | 534 | 87 | 3.80 | 13.63 | 17 | 456 | 63278 | 53285 | — | `EAT SENSE_ORG IF_NZ TURN_R MOVE EAT ATTACK IF_GT REPLICATE IF_Z IF_NZ TURN_R MOVE` | 9% |
| 32 | 150 | 0.01 | exp-3 | 305 | 566 | 86 | 3.63 | 7.68 | 16 | 403 | 69851 | 46605 | — | `EAT IF_GT REPLICATE SENSE_AHEAD TURN_R MOVE` | 13% |
| 32 | 150 | 0.01 | exp-4 | 271 | 388 | 59 | 3.19 | 7.21 | 14 | 339 | 50884 | 24792 | — | `SENSE_AHEAD EAT IF_GT REPLICATE TURN_L IF_NZ TURN_R MOVE` | 22% |
| 32 | 150 | 0.01 | exp-5 | 326 | 514 | 88 | 3.72 | 5.89 | 15 | 519 | 59942 | 77610 | — | `EAT REPLICATE` | 11% |
| 32 | 150 | 0.05 | exp-1 | 127 | 480 | 106 | 4.59 | 14.57 | 25 | 256 | 40940 | 36715 | — | `RAND RAND RAND EAT DEC IF_NZ REPLICATE INC SWAP NOP MOVE STORE EAT STORE SENSE_SIGNAL TURN_L SENSE_ORG SENSE_ORG` | 4% |
| 32 | 150 | 0.05 | exp-2 | 238 | 480 | 157 | 4.72 | 7.77 | 14 | 114 | 43889 | 17502 | — | `EAT IF_NZ REPLICATE SENSE_AHEAD IF_NZ MOVE TURN_R` | 10% |
| 32 | 150 | 0.05 | exp-3 | 178 | 502 | 139 | 4.81 | 9.28 | 19 | 329 | 48634 | 40222 | — | `TURN_L EAT EAT MOVE TURN_L LIT 4 SENSE_ORG SWAP REPLICATE SENSE_AHEAD SENSE_AHEAD SENSE_AHEAD SENSE_AHEAD IF_Z` | 3% |
| 32 | 150 | 0.05 | exp-4 | 236 | 370 | 158 | 4.81 | 9.77 | 22 | 276 | 35140 | 19299 | — | `EAT REPLICATE SENSE_AHEAD REPLICATE SENSE_AHEAD` | 5% |
| 32 | 150 | 0.05 | exp-5 | 211 | 490 | 144 | 4.69 | 11.40 | 20 | 261 | 46452 | 30617 | — | `EAT SENSE_AHEAD IF_Z TURN_L ADD NOP MOVE EAT SENSE_AHEAD RAND EAT IF_GT REPLICATE` | 5% |
| 32 | 300 | 0 | exp-1 | 553 | 682 | 1 | 0.00 | 6.00 | 6 | 41 | 124810 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-2 | 542 | 682 | 1 | 0.00 | 6.00 | 6 | 39 | 131272 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-3 | 516 | 682 | 1 | 0.00 | 6.00 | 6 | 36 | 110409 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-4 | 371 | 612 | 1 | 0.00 | 6.00 | 6 | 45 | 85838 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0 | exp-5 | 533 | 682 | 1 | 0.00 | 6.00 | 6 | 38 | 104345 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 32 | 300 | 0.002 | exp-1 | 394 | 682 | 34 | 1.88 | 5.60 | 14 | 558 | 79132 | 269857 | — | `REPLICATE EAT ATTACK EAT ATTACK MOVE` | 38% |
| 32 | 300 | 0.002 | exp-2 | 491 | 685 | 42 | 2.53 | 5.10 | 10 | 324 | 93946 | 181014 | — | `EAT REPLICATE MOVE` | 27% |
| 32 | 300 | 0.002 | exp-3 | 490 | 679 | 42 | 2.53 | 5.93 | 10 | 267 | 90442 | 109784 | — | `EAT REPLICATE ATTACK IF_NZ TURN_R MOVE` | 20% |
| 32 | 300 | 0.002 | exp-4 | 329 | 612 | 32 | 2.55 | 6.86 | 11 | 243 | 65067 | 111341 | — | `EAT REPLICATE RAND IF_NZ MOVE` | 14% |
| 32 | 300 | 0.002 | exp-5 | 471 | 683 | 33 | 2.20 | 7.95 | 13 | 358 | 74693 | 200883 | — | `EAT REPLICATE RAND SENSE_AHEAD RESTART SWAP MOVE` | 39% |
| 32 | 300 | 0.01 | exp-1 | 443 | 675 | 128 | 3.99 | 8.54 | 23 | 391 | 65702 | 210336 | — | `EAT REPLICATE` | 15% |
| 32 | 300 | 0.01 | exp-2 | 470 | 677 | 114 | 3.98 | 8.55 | 17 | 439 | 69103 | 214658 | — | `EAT REPLICATE INC` | 8% |
| 32 | 300 | 0.01 | exp-3 | 518 | 660 | 151 | 4.09 | 7.90 | 22 | 522 | 69540 | 155584 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 16% |
| 32 | 300 | 0.01 | exp-4 | 333 | 610 | 81 | 3.42 | 5.76 | 9 | 249 | 55656 | 39478 | — | `EAT IF_Z REPLICATE SENSE_AHEAD TURN_L IF_NZ TURN_R MOVE` | 17% |
| 32 | 300 | 0.01 | exp-5 | 496 | 684 | 95 | 2.84 | 5.13 | 13 | 557 | 61880 | 248352 | — | `EAT REPLICATE` | 43% |
| 32 | 300 | 0.05 | exp-1 | 441 | 617 | 281 | 5.31 | 7.80 | 19 | 192 | 58019 | 103462 | — | `EAT REPLICATE` | 7% |
| 32 | 300 | 0.05 | exp-2 | 402 | 645 | 282 | 5.45 | 8.12 | 20 | 309 | 57223 | 82170 | — | `REPLICATE EAT SWAP ADD` | 2% |
| 32 | 300 | 0.05 | exp-3 | 423 | 616 | 261 | 5.23 | 8.82 | 18 | 134 | 51345 | 61835 | — | `REPLICATE SENSE_ORG IF_GT TURN_R MOVE EAT SENSE_SIGNAL IF_NZ` | 6% |
| 32 | 300 | 0.05 | exp-4 | 321 | 511 | 222 | 5.20 | 9.63 | 26 | 168 | 40136 | 45182 | — | `EAT MOVE DEC IF_Z REPLICATE SENSE_ORG IF_GT TURN_R SENSE_ORG IF_GT TURN_R` | 5% |
| 32 | 300 | 0.05 | exp-5 | 431 | 617 | 248 | 5.06 | 6.95 | 24 | 179 | 49168 | 90795 | — | `EAT REPLICATE` | 10% |
| 64 | 60 | 0 | exp-1 | 694 | 873 | 1 | 0.00 | 6.00 | 6 | 394 | 245294 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-2 | 682 | 808 | 1 | 0.00 | 6.00 | 6 | 439 | 240471 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-3 | 681 | 815 | 1 | 0.00 | 6.00 | 6 | 366 | 235967 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-4 | 657 | 766 | 1 | 0.00 | 6.00 | 6 | 451 | 247417 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0 | exp-5 | 689 | 758 | 1 | 0.00 | 6.00 | 6 | 414 | 237264 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 60 | 0.002 | exp-1 | 629 | 753 | 36 | 2.17 | 5.90 | 9 | 388 | 204184 | 11016 | — | `EAT IF_Z REPLICATE SENSE_ORG IF_NZ TURN_R MOVE DEC` | 30% |
| 64 | 60 | 0.002 | exp-2 | 674 | 833 | 28 | 2.07 | 4.71 | 9 | 489 | 227597 | 3125 | — | `EAT REPLICATE TURN_R MOVE` | 42% |
| 64 | 60 | 0.002 | exp-3 | 710 | 766 | 29 | 2.17 | 5.26 | 8 | 398 | 212764 | 9123 | — | `EAT REPLICATE TURN_R MOVE` | 27% |
| 64 | 60 | 0.002 | exp-4 | 572 | 764 | 34 | 1.88 | 5.62 | 12 | 505 | 219890 | 14483 | — | `EAT REPLICATE TURN_R MOVE` | 54% |
| 64 | 60 | 0.002 | exp-5 | 672 | 760 | 39 | 2.34 | 5.53 | 8 | 384 | 209075 | 9473 | — | `EAT IF_GT REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 26% |
| 64 | 60 | 0.01 | exp-1 | 645 | 832 | 83 | 2.00 | 6.96 | 10 | 340 | 176030 | 11149 | — | `EAT IF_NZ REPLICATE IF_Z TURN_R MOVE SENSE_AHEAD` | 59% |
| 64 | 60 | 0.01 | exp-2 | 532 | 705 | 88 | 2.32 | 9.48 | 18 | 260 | 154405 | 8012 | — | `REPLICATE EAT SENSE_AHEAD TURN_R TURN_R IF_NZ TURN_R TURN_R MOVE IF_GT` | 57% |
| 64 | 60 | 0.01 | exp-3 | 641 | 786 | 81 | 2.22 | 7.46 | 14 | 297 | 166923 | 14842 | — | `EAT SENSE_AHEAD IF_NZ REPLICATE TURN_L IF_NZ TURN_R MOVE` | 52% |
| 64 | 60 | 0.01 | exp-4 | 527 | 784 | 92 | 2.62 | 8.10 | 13 | 326 | 153342 | 35413 | — | `EAT IF_NZ REPLICATE SENSE_AHEAD IF_Z TURN_R SENSE_HERE MOVE` | 34% |
| 64 | 60 | 0.01 | exp-5 | 592 | 729 | 91 | 2.96 | 6.33 | 14 | 289 | 180894 | 16459 | — | `REPLICATE EAT SENSE_AHEAD IF_Z TURN_R MOVE` | 24% |
| 64 | 60 | 0.05 | exp-1 | 387 | 614 | 267 | 5.35 | 11.40 | 17 | 260 | 88721 | 9504 | — | `EAT SENSE_HERE IF_NZ REPLICATE SENSE_AHEAD IF_NZ TURN_R TURN_L MOVE NOP` | 4% |
| 64 | 60 | 0.05 | exp-2 | 0 | 663 | 0 | 0.00 | — | 0 | 0 | 24046 | 2117 | 9368 | `(none)` | 0% |
| 64 | 60 | 0.05 | exp-3 | 381 | 646 | 249 | 5.08 | 11.69 | 20 | 214 | 86835 | 18294 | — | `EAT SENSE_HERE IF_GT EAT SENSE_HERE IF_GT REPLICATE SENSE_AHEAD IF_Z TURN_L MOVE` | 10% |
| 64 | 60 | 0.05 | exp-4 | 464 | 674 | 257 | 4.97 | 8.48 | 15 | 232 | 98953 | 8815 | — | `EAT SENSE_AHEAD IF_Z TURN_R MOVE IF_GT REPLICATE` | 10% |
| 64 | 60 | 0.05 | exp-5 | 364 | 623 | 260 | 5.35 | 9.81 | 21 | 209 | 99004 | 18554 | — | `SENSE_ORG IF_NZ REPLICATE EAT IF_NZ TURN_L MOVE` | 4% |
| 64 | 150 | 0 | exp-1 | 1519 | 1848 | 1 | 0.00 | 6.00 | 6 | 87 | 403068 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-2 | 1439 | 1854 | 1 | 0.00 | 6.00 | 6 | 129 | 386075 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-3 | 1302 | 1679 | 1 | 0.00 | 6.00 | 6 | 217 | 351133 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-4 | 1604 | 1952 | 1 | 0.00 | 6.00 | 6 | 84 | 418056 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0 | exp-5 | 1367 | 1736 | 1 | 0.00 | 6.00 | 6 | 199 | 352536 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 150 | 0.002 | exp-1 | 1199 | 1954 | 80 | 2.78 | 6.92 | 12 | 520 | 314966 | 351013 | — | `EAT SENSE_ORG IF_GT REPLICATE IF_NZ ATTACK MOVE ATTACK SENSE_ORG` | 22% |
| 64 | 150 | 0.002 | exp-2 | 1177 | 1762 | 78 | 2.93 | 7.15 | 13 | 449 | 289611 | 246194 | — | `EAT IF_GT REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 19% |
| 64 | 150 | 0.002 | exp-3 | 1161 | 1722 | 67 | 2.76 | 6.34 | 14 | 352 | 263006 | 166352 | — | `SENSE_AHEAD TURN_L IF_GT REPLICATE EAT IF_NZ TURN_R MOVE` | 20% |
| 64 | 150 | 0.002 | exp-4 | 957 | 1910 | 81 | 2.37 | 7.94 | 13 | 796 | 300094 | 494915 | — | `EAT REPLICATE TURN_L EAT ATTACK MOVE ATTACK TURN_R` | 43% |
| 64 | 150 | 0.002 | exp-5 | 1291 | 1807 | 87 | 2.74 | 6.44 | 14 | 544 | 280049 | 368691 | — | `EAT REPLICATE IF_Z TURN_R MOVE SENSE_AHEAD` | 45% |
| 64 | 150 | 0.01 | exp-1 | 1007 | 1835 | 307 | 4.73 | 8.63 | 18 | 411 | 227981 | 277524 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_L MOVE` | 10% |
| 64 | 150 | 0.01 | exp-2 | 908 | 1821 | 213 | 4.24 | 11.04 | 23 | 249 | 177763 | 150936 | — | `EAT REPLICATE IF_NZ MOVE` | 9% |
| 64 | 150 | 0.01 | exp-3 | 1080 | 1638 | 270 | 4.20 | 9.12 | 18 | 501 | 229399 | 248088 | — | `EAT SENSE_HERE IF_NZ EAT SENSE_HERE IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 23% |
| 64 | 150 | 0.01 | exp-4 | 1302 | 1886 | 237 | 4.13 | 6.46 | 15 | 449 | 237604 | 302982 | — | `EAT REPLICATE` | 14% |
| 64 | 150 | 0.01 | exp-5 | 1275 | 1728 | 273 | 4.25 | 6.61 | 13 | 452 | 228744 | 341200 | — | `EAT IF_NZ REPLICATE SENSE_AHEAD IF_NZ TURN_L TURN_R MOVE` | 19% |
| 64 | 150 | 0.05 | exp-1 | 1080 | 1582 | 735 | 6.28 | 8.82 | 19 | 296 | 176994 | 87312 | — | `IF_NZ REPLICATE EAT SENSE_AHEAD IF_Z TURN_L MOVE` | 4% |
| 64 | 150 | 0.05 | exp-2 | 996 | 1436 | 618 | 6.00 | 7.14 | 22 | 269 | 187610 | 100936 | — | `EAT REPLICATE` | 5% |
| 64 | 150 | 0.05 | exp-3 | 885 | 1464 | 569 | 5.93 | 9.79 | 22 | 129 | 136182 | 84880 | — | `IF_GT REPLICATE SENSE_AHEAD TURN_L IF_NZ TURN_R MOVE SENSE_SIGNAL EAT` | 8% |
| 64 | 150 | 0.05 | exp-4 | 1196 | 1640 | 749 | 6.20 | 7.63 | 18 | 225 | 206174 | 121583 | — | `REPLICATE EAT` | 4% |
| 64 | 150 | 0.05 | exp-5 | 836 | 1463 | 486 | 5.67 | 7.05 | 19 | 266 | 154893 | 105703 | — | `EAT REPLICATE` | 6% |
| 64 | 300 | 0 | exp-1 | 1985 | 2702 | 1 | 0.00 | 6.00 | 6 | 49 | 460820 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-2 | 1922 | 2730 | 1 | 0.00 | 6.00 | 6 | 48 | 456045 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-3 | 1766 | 2518 | 1 | 0.00 | 6.00 | 6 | 51 | 413719 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-4 | 2027 | 2726 | 1 | 0.00 | 6.00 | 6 | 60 | 461175 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0 | exp-5 | 1831 | 2533 | 1 | 0.00 | 6.00 | 6 | 64 | 400590 | 0 | — | `EAT REPLICATE RAND IF_NZ TURN_R MOVE` | 100% |
| 64 | 300 | 0.002 | exp-1 | 1875 | 2707 | 109 | 3.08 | 6.67 | 13 | 491 | 278788 | 791217 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 19% |
| 64 | 300 | 0.002 | exp-2 | 1647 | 2699 | 119 | 3.43 | 7.66 | 14 | 485 | 273849 | 689670 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 13% |
| 64 | 300 | 0.002 | exp-3 | 1571 | 2554 | 80 | 2.91 | 7.31 | 15 | 323 | 216954 | 593331 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ ATTACK IF_NZ ATTACK SENSE_ORG MOVE` | 23% |
| 64 | 300 | 0.002 | exp-4 | 1827 | 2702 | 127 | 3.35 | 6.97 | 15 | 505 | 299061 | 894171 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE EAT ATTACK` | 18% |
| 64 | 300 | 0.002 | exp-5 | 1605 | 2509 | 103 | 2.82 | 7.74 | 15 | 460 | 278790 | 635786 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ ATTACK SENSE_ORG IF_NZ ATTACK SENSE_ORG MOVE` | 22% |
| 64 | 300 | 0.01 | exp-1 | 1699 | 2565 | 390 | 4.66 | 7.59 | 21 | 467 | 252182 | 686219 | — | `EAT REPLICATE` | 18% |
| 64 | 300 | 0.01 | exp-2 | 1718 | 2651 | 443 | 4.98 | 7.81 | 19 | 456 | 268228 | 543028 | — | `EAT IF_GT REPLICATE SENSE_AHEAD TURN_L IF_NZ TURN_R SENSE_HERE MOVE` | 14% |
| 64 | 300 | 0.01 | exp-3 | 1555 | 2404 | 368 | 4.86 | 8.44 | 19 | 367 | 223984 | 528476 | — | `EAT IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_L SENSE_ORG IF_NZ ATTACK MOVE` | 9% |
| 64 | 300 | 0.01 | exp-4 | 1499 | 2635 | 379 | 4.80 | 7.92 | 19 | 468 | 259908 | 799626 | — | `EAT REPLICATE` | 8% |
| 64 | 300 | 0.01 | exp-5 | 1628 | 2369 | 391 | 4.69 | 7.12 | 16 | 452 | 248282 | 628368 | — | `IF_GT REPLICATE SENSE_ORG EAT IF_NZ TURN_R IF_GT SENSE_HERE MOVE` | 15% |
| 64 | 300 | 0.05 | exp-1 | 1649 | 2105 | 1032 | 6.59 | 8.80 | 23 | 244 | 216610 | 278445 | — | `REPLICATE SENSE_AHEAD TURN_L IF_NZ TURN_R MOVE SENSE_SIGNAL EAT IF_NZ` | 5% |
| 64 | 300 | 0.05 | exp-2 | 1544 | 2329 | 943 | 6.37 | 8.12 | 26 | 121 | 191178 | 231410 | — | `EAT SENSE_SIGNAL IF_NZ REPLICATE SENSE_ORG IF_NZ TURN_R MOVE` | 5% |
| 64 | 300 | 0.05 | exp-3 | 1468 | 2145 | 986 | 6.60 | 9.39 | 27 | 154 | 183860 | 217600 | — | `EAT SENSE_SIGNAL IF_GT REPLICATE SENSE_ORG IF_NZ TURN_L MOVE` | 4% |
| 64 | 300 | 0.05 | exp-4 | 1441 | 2292 | 881 | 6.28 | 8.32 | 28 | 226 | 184395 | 268362 | — | `EAT REPLICATE` | 8% |
| 64 | 300 | 0.05 | exp-5 | 1461 | 2172 | 1019 | 6.68 | 9.95 | 24 | 238 | 199169 | 220717 | — | `EAT REPLICATE` | 2% |
