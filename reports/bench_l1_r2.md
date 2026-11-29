# Benchmark report — `bench_l1_r2`

Generated 2026-11-29T09:26:58+00:00 from 70 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

## Baseline (P0, conventional) means

| metric | value |
|---|---|
| Mean system time per requested trip [s] | 461.39 |
| Total person-hours in system | 397.70 |
| Trips completed | 2366.60 |
| Mean wait to enter [s] | 1.59 |
| 95th percentile system time [s] | 726.54 |
| Hard braking events (≤ -3 m/s²) | 7674.60 |
| Emergency-level braking (≤ -4.5 m/s²) | 38.80 |
| Lane changes | 16876.60 |
| Congestion [km·h] | 0.12 |
| CO₂ estimate [kg] (HBEFA4 via SUMO) | 6979.01 |

## Strategy vs conventional

| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P0-placebo | 0% | 100% | 5 | -1.34% [-2.75, +0.07] | -1.36% [-2.78, +0.06] | +0.00% [+0.00, +0.00] | +4.92% [-7.17, +18.54] | -7.16% [-15.47, +1.16] | -3.14% [-6.19, -0.09] ✱ | -0.76% [-1.40, -0.13] ✱ | ok |
| P1 | 10% | 100% | 5 | -1.45% [-2.83, -0.23] ✱ | -1.45% [-2.85, -0.23] ✱ | +0.00% [+0.00, +0.00] | +7.10% [+3.59, +10.35] ✱ | -9.16% [-15.68, -2.66] ✱ | -0.20% [-1.53, +0.87] | -0.76% [-1.35, -0.19] ✱ | ok |
| P1 | 25% | 100% | 5 | -1.24% [-2.61, -0.00] ✱ | -1.24% [-2.62, -0.01] ✱ | +0.00% [+0.00, +0.00] | +4.78% [-1.94, +11.59] | -6.35% [-13.48, +0.55] | +0.78% [-0.64, +2.61] | -0.56% [-1.16, +0.02] | ok |
| P1 | 50% | 100% | 5 | -1.27% [-2.66, +0.02] | -1.26% [-2.68, +0.02] | +0.00% [+0.00, +0.00] | +3.31% [+0.60, +6.17] ✱ | -6.20% [-14.60, +1.93] | +1.20% [-1.19, +4.25] | -0.56% [-1.24, +0.09] | ok |
| P2 | 10% | 100% | 5 | -1.16% [-2.21, -0.25] ✱ | -1.17% [-2.23, -0.25] ✱ | +0.00% [+0.00, +0.00] | +4.69% [-0.40, +9.78] | -4.91% [-9.24, -0.90] ✱ | -0.08% [-2.59, +2.43] | -0.55% [-0.95, -0.19] ✱ | ok |
| P2 | 25% | 100% | 5 | -1.24% [-2.64, -0.07] ✱ | -1.24% [-2.66, -0.07] ✱ | +0.00% [+0.00, +0.00] | +4.84% [-0.57, +10.24] | -5.51% [-11.90, +0.58] | +0.11% [-2.07, +2.71] | -0.64% [-1.20, -0.11] ✱ | ok |
| P2 | 50% | 100% | 5 | -1.22% [-2.43, -0.05] ✱ | -1.22% [-2.44, -0.05] ✱ | +0.00% [+0.00, +0.00] | +10.54% [+3.68, +17.87] ✱ | -5.18% [-10.94, +0.51] | -0.83% [-2.48, +0.92] | -0.49% [-1.04, -0.05] ✱ | ok |
| P3 | 10% | 100% | 5 | -1.33% [-2.60, -0.12] ✱ | -1.33% [-2.60, -0.12] ✱ | +0.00% [+0.00, +0.00] | +3.91% [+0.72, +8.41] ✱ | -6.57% [-12.31, -0.94] ✱ | -0.33% [-3.16, +2.50] | -0.61% [-1.31, +0.02] | ok |
| P3 | 25% | 100% | 5 | -1.16% [-2.41, +0.00] | -1.16% [-2.39, -0.00] ✱ | +0.00% [+0.00, +0.00] | +1.62% [-3.66, +7.71] | -5.16% [-11.92, +0.56] | +0.69% [-2.29, +4.30] | -0.44% [-1.18, +0.14] | ok |
| P3 | 50% | 100% | 5 | +0.18% [-2.06, +2.88] | +0.17% [-2.05, +2.85] | +0.00% [+0.00, +0.00] | +5.71% [+0.86, +10.71] ✱ | +1.16% [-9.90, +15.20] | +3.78% [+2.37, +5.75] ✱ | +0.19% [-0.90, +1.56] | ok |
| P4 | 10% | 100% | 5 | -1.21% [-2.62, -0.01] ✱ | -1.22% [-2.63, -0.02] ✱ | +0.00% [+0.00, +0.00] | +6.63% [+2.55, +12.32] ✱ | -5.62% [-13.82, +1.72] | -0.54% [-2.61, +1.08] | -0.45% [-1.11, +0.21] | ok |
| P4 | 25% | 100% | 5 | -1.06% [-2.40, +0.11] | -1.06% [-2.40, +0.12] | +0.00% [+0.00, +0.00] | +8.19% [+1.31, +17.43] ✱ | -4.37% [-11.32, +2.31] | +0.74% [-1.18, +2.22] | -0.46% [-1.05, +0.13] | ok |
| P4 | 50% | 100% | 5 | -0.73% [-1.99, +0.44] | -0.73% [-1.97, +0.43] | +0.00% [+0.00, +0.00] | +7.41% [+2.28, +13.07] ✱ | -1.38% [-6.96, +4.04] | +3.41% [+1.73, +5.22] ✱ | -0.06% [-0.70, +0.46] | VETO: emergency braking significantly higher (+51.0%); collisions 3 vs 0 conventional |

## Robust effects (vs mean of P0 and P0-placebo realisations)

Noise floor (placebo vs P0, system time): -1.34% [-2.75, +0.07]

| policy | adoption | system time | person-h | entry wait | emergency braking | lane changes | beyond noise? |
|---|---|---|---|---|---|---|---|
| P1 | 10% | -0.79% [-1.57, -0.12] ✱ | -0.78% [-1.56, -0.09] ✱ | +4.82% [+0.76, +7.90] ✱ | -4.34% [-31.35, +19.52] | +1.41% [+0.54, +2.33] ✱ | yes |
| P1 | 25% | -0.58% [-1.27, +0.12] | -0.56% [-1.26, +0.13] | +2.40% [-2.40, +7.14] | +30.15% [+6.23, +53.78] ✱ | +2.42% [+0.32, +4.99] ✱ | no |
| P1 | 50% | -0.61% [-1.38, +0.20] | -0.59% [-1.37, +0.22] | +1.32% [-4.94, +7.70] | +24.64% [-21.06, +78.47] | +2.80% [+1.07, +4.67] ✱ | no |
| P2 | 10% | -0.50% [-0.94, -0.08] ✱ | -0.49% [-0.93, -0.06] ✱ | +2.51% [-3.38, +7.55] | +6.31% [-22.51, +33.83] | +1.51% [-0.25, +3.27] | yes |
| P2 | 25% | -0.58% [-1.37, -0.02] ✱ | -0.57% [-1.37, -0.01] ✱ | +2.87% [-6.69, +9.86] | +6.20% [-5.11, +17.05] | +1.69% [+0.09, +3.33] ✱ | yes |
| P2 | 50% | -0.56% [-1.19, +0.02] | -0.55% [-1.18, +0.03] | +8.04% [+3.13, +13.33] ✱ | +23.45% [-29.44, +76.34] | +0.76% [-0.52, +2.21] | no |
| P3 | 10% | -0.67% [-1.33, -0.01] ✱ | -0.66% [-1.31, -0.00] ✱ | +1.97% [-6.36, +8.32] | -7.16% [-28.80, +14.49] | +1.24% [-0.70, +2.91] | yes |
| P3 | 25% | -0.50% [-1.15, +0.11] | -0.49% [-1.13, +0.11] | -0.20% [-9.82, +7.11] | +6.40% [-16.01, +28.48] | +2.28% [+0.26, +4.62] ✱ | no |
| P3 | 50% | +0.84% [-0.84, +3.26] | +0.85% [-0.82, +3.24] | +3.39% [-0.58, +7.36] | +50.01% [-1.09, +101.10] | +5.45% [+3.62, +6.89] ✱ | no |
| P4 | 10% | -0.55% [-1.34, +0.09] | -0.55% [-1.34, +0.10] | +4.54% [-2.54, +10.92] | +20.39% [-20.96, +61.91] | +1.06% [-0.63, +2.72] | no |
| P4 | 25% | -0.40% [-1.11, +0.28] | -0.39% [-1.10, +0.29] | +5.62% [+0.92, +9.60] ✱ | +59.55% [-2.86, +128.49] | +2.36% [+1.25, +3.71] ✱ | no |
| P4 | 50% | -0.07% [-0.72, +0.62] | -0.05% [-0.70, +0.65] | +5.13% [-0.35, +10.61] | +90.69% [+57.13, +133.60] ✱ | +5.08% [+3.35, +6.70] ✱ | no |

## Equity (identical trips, pooled over seeds)

- **P0-placebo @ 0%**: by profile: aggressive -6.7s, commercial -6.0s, distracted -6.2s, impatient -7.0s, normal -5.4s, prudent -7.6s; worst OD group `in_712339104→out_1237965580` Δ +13.3 s (n=136)
- **P1 @ 10%**: by profile: aggressive -5.3s, commercial -8.8s, distracted -6.9s, impatient -7.1s, normal -6.1s, prudent -7.4s; worst OD group `in_712339104→out_1237965580` Δ +1.9 s (n=136)
- **P1 @ 25%**: by profile: aggressive -4.0s, commercial -7.7s, distracted -6.3s, impatient -6.0s, normal -5.2s, prudent -6.3s; worst OD group `in_1022513190→out_1020626418#0` Δ +2.6 s (n=177)
- **P1 @ 50%**: by profile: aggressive -4.5s, commercial -8.1s, distracted -6.2s, impatient -5.9s, normal -5.3s, prudent -6.5s; worst OD group `in_1022513190→out_1020626418#0` Δ +3.2 s (n=177)
- **P2 @ 10%**: by profile: aggressive -4.0s, commercial -6.8s, distracted -5.7s, impatient -5.8s, normal -4.9s, prudent -5.9s; worst OD group `in_1022513190→out_1549523810` Δ +8.5 s (n=188)
- **P2 @ 25%**: by profile: aggressive -5.1s, commercial -7.2s, distracted -5.8s, impatient -6.3s, normal -5.2s, prudent -6.1s; worst OD group `in_38549758→out_1549523810` Δ +11.0 s (n=179)
- **P2 @ 50%**: by profile: aggressive -3.9s, commercial -7.2s, distracted -6.1s, impatient -6.6s, normal -5.2s, prudent -5.9s; worst OD group `in_1021566955→out_982035489` Δ +4.3 s (n=212)
- **P3 @ 10%**: by profile: aggressive -4.1s, commercial -8.6s, distracted -6.6s, impatient -6.4s, normal -5.7s, prudent -6.5s; worst OD group `in_107384208→out_1237965576` Δ +1.4 s (n=44)
- **P3 @ 25%**: by profile: aggressive -2.5s, commercial -7.3s, distracted -6.0s, impatient -5.4s, normal -4.9s, prudent -6.3s; worst OD group `in_712339104→out_1237965580` Δ +3.1 s (n=136)
- **P3 @ 50%**: by profile: aggressive +1.1s, commercial +1.2s, distracted +0.6s, impatient +0.0s, normal +0.6s, prudent +0.3s; worst OD group `in_38549758→out_1549523810` Δ +15.3 s (n=179)
- **P4 @ 10%**: by profile: aggressive -4.3s, commercial -6.7s, distracted -5.8s, impatient -6.2s, normal -5.3s, prudent -6.2s; worst OD group `in_38549758→out_1549523810` Δ +12.0 s (n=179)
- **P4 @ 25%**: by profile: aggressive -3.0s, commercial -7.5s, distracted -5.6s, impatient -4.8s, normal -4.4s, prudent -5.3s; worst OD group `in_712339104→out_1237965580` Δ +6.0 s (n=136)
- **P4 @ 50%**: by profile: aggressive -1.6s, commercial -5.4s, distracted -4.3s, impatient -3.3s, normal -2.8s, prudent -4.0s; worst OD group `in_38549758→out_1549523810` Δ +14.9 s (n=179)

## Safety filter activity

- P0-placebo @ 0%: issued 0, accepted 0, rejected by filter: none
- P1 @ 10%: issued 345, accepted 277, rejected by filter: none
- P1 @ 25%: issued 1017, accepted 824, rejected by filter: none
- P1 @ 50%: issued 2041, accepted 1593, rejected by filter: none
- P2 @ 10%: issued 420, accepted 322, rejected by filter: {'too_close_to_junction': 30}
- P2 @ 25%: issued 1091, accepted 812, rejected by filter: {'too_close_to_junction': 90}
- P2 @ 50%: issued 2247, accepted 1678, rejected by filter: {'too_close_to_junction': 177}
- P3 @ 10%: issued 650, accepted 530, rejected by filter: {'too_close_to_junction': 21, 'below_minimum_speed': 17}
- P3 @ 25%: issued 1628, accepted 1322, rejected by filter: {'too_close_to_junction': 44, 'below_minimum_speed': 41}
- P3 @ 50%: issued 3042, accepted 2480, rejected by filter: {'below_minimum_speed': 77, 'too_close_to_junction': 98}
- P4 @ 10%: issued 1473, accepted 1176, rejected by filter: {'too_close_to_junction': 79, 'rate_limited': 18, 'below_minimum_speed': 19}
- P4 @ 25%: issued 3784, accepted 2984, rejected by filter: {'too_close_to_junction': 166, 'rate_limited': 48, 'below_minimum_speed': 58}
- P4 @ 50%: issued 8066, accepted 6278, rejected by filter: {'too_close_to_junction': 295, 'rate_limited': 102, 'below_minimum_speed': 91}
