# Benchmark report — `bench_l1_r2_test`

Generated 2026-11-29T12:12:58+00:00 from 40 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

Network `heft_l1`, demand 2.0 veh/s, duration 1200 s + cooldown 900 s, split `test`, seeds [9000, 9001, 9002, 9003, 9004, 9005, 9006, 9007, 9008, 9009].

Demand provenance: **synthetic**.

## Baseline (P0, conventional) means

| metric | value |
|---|---|
| Mean system time per requested trip [s] | 454.49 |
| Total person-hours in system | 398.21 |
| Trips completed | 2404.20 |
| Mean wait to enter [s] | 0.43 |
| 95th percentile system time [s] | 702.44 |
| Hard braking events (≤ -3 m/s²) | 7468.90 |
| Emergency-level braking (≤ -4.5 m/s²) | 33.40 |
| Lane changes | 16871.50 |
| Congestion [km·h] | 0.06 |
| CO₂ estimate [kg] (HBEFA4 via SUMO) | 6958.13 |

## Strategy vs conventional

| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P0-placebo | 0% | 100% | 10 | -0.67% [-1.16, -0.20] ✱ | -0.66% [-1.15, -0.19] ✱ | +0.00% [+0.00, +0.01] | +7.01% [-0.31, +15.96] | -4.75% [-7.67, -1.24] ✱ | -2.80% [-4.59, -0.94] ✱ | -0.28% [-0.55, -0.01] ✱ | ok |
| P3 | 10% | 100% | 10 | -0.25% [-0.53, +0.01] | -0.26% [-0.53, +0.00] | +0.00% [+0.00, +0.00] | -1.70% [-6.68, +2.19] | -1.50% [-3.67, +0.66] | +0.11% [-1.12, +1.44] | -0.08% [-0.21, +0.06] | ok |
| P3 | 50% | 100% | 10 | -0.20% [-0.67, +0.21] | -0.20% [-0.67, +0.21] | +0.00% [+0.00, +0.00] | -3.25% [-7.29, +0.39] | -0.07% [-2.77, +2.68] | +3.81% [+2.63, +4.95] ✱ | +0.06% [-0.20, +0.29] | VETO: emergency braking significantly higher (+27.9%) |

## Robust effects (vs mean of P0 and P0-placebo realisations)

Noise floor (placebo vs P0, system time): -0.67% [-1.16, -0.20] ✱

| policy | adoption | system time | person-h | entry wait | emergency braking | lane changes | beyond noise? |
|---|---|---|---|---|---|---|---|
| P3 | 10% | +0.09% [-0.15, +0.41] | +0.08% [-0.15, +0.40] | -4.40% [-12.28, +1.29] | +15.12% [-16.72, +51.46] | +1.55% [-0.02, +3.24] | no |
| P3 | 50% | +0.13% [-0.17, +0.42] | +0.13% [-0.17, +0.41] | -5.92% [-12.94, +0.11] | +42.95% [+17.37, +76.58] ✱ | +5.29% [+4.20, +6.43] ✱ | no |

## Equity (identical trips, pooled over seeds)

- **P0-placebo @ 0%**: by profile: aggressive -1.3s, commercial -4.3s, distracted -4.6s, impatient -2.2s, normal -3.1s, prudent -3.0s; worst OD group `in_455078409→out_1015333319` Δ +4.3 s (n=67)
- **P3 @ 10%**: by profile: aggressive -0.7s, commercial -1.2s, distracted -0.7s, impatient -1.1s, normal -1.2s, prudent -1.6s; worst OD group `in_1021566955→out_982035489` Δ +4.4 s (n=392)
- **P3 @ 50%**: by profile: aggressive +0.5s, commercial -1.2s, distracted -1.4s, impatient -0.8s, normal -0.9s, prudent -1.5s; worst OD group `in_1021566955→out_982035489` Δ +8.2 s (n=392)

## Safety filter activity

- P0-placebo @ 0%: issued 0, accepted 0, rejected by filter: none
- P3 @ 10%: issued 1249, accepted 1024, rejected by filter: {'too_close_to_junction': 48, 'rate_limited': 4, 'below_minimum_speed': 34, 'lane_change_too_frequent': 3}
- P3 @ 50%: issued 6315, accepted 5152, rejected by filter: {'below_minimum_speed': 190, 'too_close_to_junction': 237, 'rate_limited': 26, 'lane_change_too_frequent': 8}
