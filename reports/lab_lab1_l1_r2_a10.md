# Benchmark report — `lab_lab1_l1_r2_a10`

Generated 2026-11-29T12:14:53+00:00 from 6 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

## Baseline (P0, conventional) means

| metric | value |
|---|---|
| Mean system time per requested trip [s] | 455.12 |
| Total person-hours in system | 389.87 |
| Trips completed | 2347.00 |
| Mean wait to enter [s] | 0.30 |
| 95th percentile system time [s] | 694.81 |
| Hard braking events (≤ -3 m/s²) | 7158.00 |
| Emergency-level braking (≤ -4.5 m/s²) | 24.00 |
| Lane changes | 16162.67 |
| Congestion [km·h] | 0.04 |
| CO₂ estimate [kg] (HBEFA4 via SUMO) | 6672.62 |

## Strategy vs conventional

| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P4 | 10% | 100% | 3 | +0.33% [-0.55, +1.71] | +0.31% [-0.56, +1.69] | +0.00% [+0.00, +0.00] | +2.77% [-0.63, +9.04] | +2.12% [-4.87, +10.49] | +3.08% [+1.69, +4.48] ✱ | +0.26% [-0.24, +1.10] | VETO: emergency braking significantly higher (+106.0%) |

## Equity (identical trips, pooled over seeds)

- **P4 @ 10%**: by profile: aggressive +1.9s, commercial +3.0s, distracted +2.6s, impatient +0.2s, normal +1.9s, prudent +0.4s; worst OD group `in_1237941679→out_982035489` Δ +14.0 s (n=327)

## Safety filter activity

- P4 @ 10%: issued 955, accepted 731, rejected by filter: {'rate_limited': 61, 'lane_change_too_frequent': 98, 'too_close_to_junction': 30, 'below_minimum_speed': 2}
