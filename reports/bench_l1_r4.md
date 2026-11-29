# Benchmark report — `bench_l1_r4`

Generated 2026-11-29T09:28:36+00:00 from 3 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

## Baseline (P0, conventional) means

| metric | value |
|---|---|
| Mean system time per requested trip [s] | 649.82 |
| Total person-hours in system | 1144.70 |
| Trips completed | 4029.00 |
| Mean wait to enter [s] | 84.05 |
| 95th percentile system time [s] | 1241.76 |
| Hard braking events (≤ -3 m/s²) | 29778.00 |
| Emergency-level braking (≤ -4.5 m/s²) | 189.00 |
| Lane changes | 31834.00 |
| Congestion [km·h] | 1.14 |
| CO₂ estimate [kg] (HBEFA4 via SUMO) | 15045.68 |

## Strategy vs conventional

| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 | 10% | 100% | 1 | -0.60% [+nan, +nan] | -0.59% [+nan, +nan] | +3.00% [+nan, +nan] | +0.02% [+nan, +nan] | +6.80% [+nan, +nan] | +1.12% [+nan, +nan] | +1.31% [+nan, +nan] | ok |
| P1 | 25% | 100% | 1 | +0.69% [+nan, +nan] | +0.71% [+nan, +nan] | +2.51% [+nan, +nan] | +0.92% [+nan, +nan] | +5.82% [+nan, +nan] | +2.00% [+nan, +nan] | +1.35% [+nan, +nan] | ok |

## Equity (identical trips, pooled over seeds)

- **P1 @ 10%**: by profile: aggressive +2.9s, commercial -2.2s, distracted -0.5s, impatient -18.3s, normal -4.5s, prudent +2.3s; worst OD group `in_1021566955→out_982035489` Δ +118.7 s (n=83)
- **P1 @ 25%**: by profile: aggressive +10.0s, commercial +7.1s, distracted -3.8s, impatient -6.7s, normal +4.1s, prudent +14.5s; worst OD group `in_1021566955→out_982035489` Δ +180.7 s (n=83)

## Safety filter activity

- P1 @ 10%: issued 572, accepted 450, rejected by filter: none
- P1 @ 25%: issued 1495, accepted 1175, rejected by filter: none
