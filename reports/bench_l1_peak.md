# Benchmark report — `bench_l1_peak`

Generated 2026-11-29T12:02:20+00:00 from 30 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

Network `heft_l1`, demand 7.73 veh/s, duration 900 s + cooldown 900 s, split `validation`, seeds [2000, 2001, 2002, 2003, 2004].

Demand provenance: **calibrated v0 (aggregate level + NB/SB split fitted to FDOT 2025 AADT*K*D); OD structure synthetic**.

## Baseline (P0, conventional) means

| metric | value |
|---|---|
| Mean system time per requested trip [s] | 879.50 |
| Total person-hours in system | 2227.34 |
| Trips completed | 3871.60 |
| Mean wait to enter [s] | 238.63 |
| 95th percentile system time [s] | 1501.43 |
| Hard braking events (≤ -3 m/s²) | 40214.60 |
| Emergency-level braking (≤ -4.5 m/s²) | 322.00 |
| Lane changes | 33697.40 |
| Congestion [km·h] | 2.65 |
| CO₂ estimate [kg] (HBEFA4 via SUMO) | 18830.85 |

## Strategy vs conventional

| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P0-placebo | 0% | 100% | 5 | -0.90% [-2.26, +0.33] | -0.91% [-2.28, +0.32] | +4.07% [-0.22, +8.76] | +0.44% [-0.75, +1.24] | +5.16% [+1.60, +10.47] ✱ | +3.52% [+0.64, +7.78] ✱ | +0.66% [+0.08, +1.23] ✱ | ok |
| P1 | 10% | 100% | 5 | -1.77% [-3.19, -0.59] ✱ | -1.79% [-3.21, -0.62] ✱ | +6.46% [+3.74, +9.86] ✱ | +0.40% [-0.42, +1.67] | +5.23% [+1.01, +9.63] ✱ | +4.46% [+2.74, +6.21] ✱ | +1.12% [+0.68, +1.57] ✱ | ok |
| P1 | 25% | 100% | 5 | -0.44% [-1.58, +1.08] | -0.44% [-1.60, +1.09] | +1.07% [-4.34, +4.88] | -0.34% [-1.46, +0.88] | +1.15% [-3.55, +5.11] | +1.83% [-2.43, +5.19] | +0.61% [+0.09, +1.31] ✱ | VETO: emergency braking significantly higher (+44.6%) |
| P3 | 10% | 100% | 5 | -1.72% [-3.30, -0.14] ✱ | -1.72% [-3.31, -0.14] ✱ | +6.70% [+1.16, +12.24] ✱ | +0.28% [-0.72, +1.10] | +4.88% [+1.00, +8.75] ✱ | +4.69% [-0.03, +9.40] | +1.04% [+0.12, +1.96] ✱ | ok |
| P3 | 25% | 100% | 5 | -0.89% [-2.09, +0.32] | -0.89% [-2.09, +0.31] | +3.19% [+0.14, +6.24] ✱ | +0.90% [+0.06, +1.74] ✱ | +4.76% [+2.42, +6.62] ✱ | +5.36% [+3.42, +7.37] ✱ | +0.92% [+0.13, +1.95] ✱ | ok |

## Robust effects (vs mean of P0 and P0-placebo realisations)

Noise floor (placebo vs P0, system time): -0.90% [-2.26, +0.33]

| policy | adoption | system time | person-h | entry wait | emergency braking | lane changes | beyond noise? |
|---|---|---|---|---|---|---|---|
| P1 | 10% | -1.33% [-2.03, -0.63] ✱ | -1.35% [-2.04, -0.65] ✱ | +0.20% [-0.91, +2.05] | +3.83% [-18.93, +23.48] | +2.67% [+1.82, +3.84] ✱ | yes |
| P1 | 25% | +0.02% [-1.53, +1.34] | +0.01% [-1.55, +1.36] | -0.56% [-1.38, +0.41] | +31.42% [+18.88, +42.69] ✱ | +0.12% [-4.42, +4.33] | no |
| P3 | 10% | -1.28% [-2.50, -0.05] ✱ | -1.28% [-2.51, -0.04] ✱ | +0.07% [-1.18, +1.40] | +2.15% [-31.24, +32.79] | +2.87% [-1.18, +7.51] | yes |
| P3 | 25% | -0.44% [-1.38, +0.74] | -0.44% [-1.39, +0.74] | +0.69% [-0.44, +1.81] | +0.72% [-25.77, +27.21] | +3.59% [+0.56, +6.33] ✱ | no |

## Equity (identical trips, pooled over seeds)

- **P0-placebo @ 0%**: by profile: aggressive -10.3s, commercial -5.3s, distracted -7.7s, impatient -8.4s, normal -8.9s, prudent -6.0s; worst OD group `in_1021566955→out_982035489` Δ +63.9 s (n=553)
- **P1 @ 10%**: by profile: aggressive -18.2s, commercial -11.3s, distracted -14.2s, impatient -17.4s, normal -17.1s, prudent -13.1s; worst OD group `in_1021566955→out_982035489` Δ +96.4 s (n=553)
- **P1 @ 25%**: by profile: aggressive -5.5s, commercial -3.5s, distracted -7.4s, impatient -6.3s, normal -3.7s, prudent +0.2s; worst OD group `in_712339104→out_1020626418#0` Δ +62.7 s (n=172)
- **P3 @ 10%**: by profile: aggressive -14.6s, commercial -13.7s, distracted -14.9s, impatient -14.6s, normal -16.7s, prudent -13.7s; worst OD group `in_1021566955→out_982035489` Δ +149.9 s (n=553)
- **P3 @ 25%**: by profile: aggressive -10.0s, commercial -5.9s, distracted -7.0s, impatient -7.4s, normal -9.3s, prudent -5.1s; worst OD group `in_455078409→out_1237803431` Δ +74.4 s (n=110)

## Safety filter activity

- P0-placebo @ 0%: issued 0, accepted 0, rejected by filter: none
- P1 @ 10%: issued 5649, accepted 4429, rejected by filter: none
- P1 @ 25%: issued 12646, accepted 9913, rejected by filter: none
- P3 @ 10%: issued 2448, accepted 1995, rejected by filter: {'below_minimum_speed': 38, 'too_close_to_junction': 2114, 'rate_limited': 88, 'lane_change_too_frequent': 86}
- P3 @ 25%: issued 5948, accepted 4775, rejected by filter: {'below_minimum_speed': 120, 'too_close_to_junction': 4599, 'rate_limited': 164, 'lane_change_too_frequent': 144}
