# Benchmark report — `cli`

Generated 2026-11-29T09:23:49+00:00 from 1 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

## Baseline (P0, conventional) means

| metric | value |
|---|---|
| Mean system time per requested trip [s] | 711.80 |
| Total person-hours in system | 943.52 |
| Trips completed | 3599.00 |
| Mean wait to enter [s] | 0.25 |
| 95th percentile system time [s] | 1755.15 |
| Hard braking events (≤ -3 m/s²) | 8314.00 |
| Emergency-level braking (≤ -4.5 m/s²) | 55.00 |
| Lane changes | 34482.00 |
| Congestion [km·h] | 0.00 |
| CO₂ estimate [kg] (HBEFA4 via SUMO) | 17865.59 |

## Strategy vs conventional

| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |
|---|---|---|---|---|---|---|---|---|---|---|---|

## Equity (identical trips, pooled over seeds)


## Safety filter activity

