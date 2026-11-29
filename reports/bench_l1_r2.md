# Benchmark report — `bench_l1_r2`

Generated 2026-11-29T10:33:04+00:00 from 70 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

Network `heft_l1`, demand 2.0 veh/s, duration 1200 s + cooldown 900 s, split `validation`, seeds [2000, 2001, 2002, 2003, 2004].

Demand provenance: **synthetic**.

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
| P1 | 10% | 100% | 5 | -1.45% [-2.82, -0.23] ✱ | -1.45% [-2.83, -0.23] ✱ | +0.00% [+0.00, +0.00] | +7.69% [+3.76, +10.87] ✱ | -9.23% [-15.82, -2.66] ✱ | -0.55% [-1.79, +0.67] | -0.77% [-1.36, -0.19] ✱ | ok |
| P1 | 25% | 100% | 5 | -1.24% [-2.61, -0.00] ✱ | -1.24% [-2.62, -0.01] ✱ | +0.00% [+0.00, +0.00] | +4.78% [-1.94, +11.59] | -6.35% [-13.48, +0.55] | +0.78% [-0.64, +2.61] | -0.56% [-1.16, +0.02] | ok |
| P1 | 50% | 100% | 5 | -1.26% [-2.66, +0.04] | -1.25% [-2.68, +0.04] | +0.00% [+0.00, +0.00] | +2.91% [+0.48, +5.14] ✱ | -6.34% [-14.74, +1.79] | +1.15% [-1.24, +4.20] | -0.59% [-1.26, +0.06] | ok |
| P2 | 10% | 100% | 5 | -1.37% [-2.86, +0.02] | -1.37% [-2.87, +0.01] | +0.00% [+0.00, +0.00] | +4.68% [+0.80, +11.36] ✱ | -7.98% [-15.41, -0.69] ✱ | -1.26% [-4.62, +1.95] | -0.79% [-1.58, -0.04] ✱ | ok |
| P2 | 25% | 100% | 5 | -1.08% [-2.60, +0.16] | -1.08% [-2.61, +0.16] | +0.00% [+0.00, +0.00] | +6.49% [+0.06, +13.24] ✱ | -4.63% [-12.95, +3.60] | -0.44% [-2.97, +2.27] | -0.47% [-1.15, +0.20] | ok |
| P2 | 50% | 100% | 5 | -1.28% [-2.68, +0.01] | -1.28% [-2.69, +0.00] | +0.00% [+0.00, +0.00] | +9.13% [+0.81, +17.47] ✱ | -5.41% [-12.67, +1.85] | +0.14% [-2.29, +3.08] | -0.48% [-1.14, +0.05] | ok |
| P3 | 10% | 100% | 5 | -1.45% [-2.64, -0.28] ✱ | -1.45% [-2.64, -0.28] ✱ | +0.00% [+0.00, +0.00] | +3.36% [-1.30, +8.63] | -7.30% [-13.76, -0.86] ✱ | -0.13% [-2.02, +1.78] | -0.65% [-1.36, -0.03] ✱ | ok |
| P3 | 25% | 100% | 5 | -1.36% [-2.85, -0.02] ✱ | -1.36% [-2.86, -0.01] ✱ | +0.00% [+0.00, +0.00] | +1.84% [-3.07, +6.46] | -5.81% [-13.93, +2.31] | +1.53% [+0.04, +3.01] ✱ | -0.58% [-1.28, +0.11] | ok |
| P3 | 50% | 100% | 5 | -1.44% [-2.68, -0.25] ✱ | -1.44% [-2.70, -0.26] ✱ | +0.00% [+0.00, +0.00] | +1.25% [-1.43, +3.49] | -7.20% [-13.14, -1.46] ✱ | +0.96% [-0.50, +2.50] | -0.48% [-1.05, +0.09] | ok |
| P4 | 10% | 100% | 5 | -1.34% [-2.66, -0.17] ✱ | -1.35% [-2.67, -0.17] ✱ | +0.00% [+0.00, +0.00] | +9.44% [+0.26, +23.54] ✱ | -6.04% [-12.58, +0.00] | +0.68% [-1.11, +2.97] | -0.54% [-1.11, -0.03] ✱ | ok |
| P4 | 25% | 100% | 5 | -0.66% [-1.96, +0.27] | -0.67% [-1.98, +0.28] | +0.00% [+0.00, +0.00] | +10.04% [+3.71, +18.16] ✱ | -2.94% [-8.46, +1.74] | +2.54% [+1.29, +3.85] ✱ | -0.25% [-0.68, +0.19] | ok |
| P4 | 50% | 100% | 5 | -1.12% [-2.38, +0.07] | -1.11% [-2.39, +0.06] | +0.00% [+0.00, +0.00] | +4.89% [-0.79, +10.57] | -4.78% [-11.56, +1.89] | +2.67% [-0.34, +5.61] | -0.32% [-1.00, +0.28] | ok |

## Robust effects (vs mean of P0 and P0-placebo realisations)

Noise floor (placebo vs P0, system time): -1.34% [-2.75, +0.07]

| policy | adoption | system time | person-h | entry wait | emergency braking | lane changes | beyond noise? |
|---|---|---|---|---|---|---|---|
| P1 | 10% | -0.79% [-1.56, -0.12] ✱ | -0.78% [-1.55, -0.09] ✱ | +5.40% [+1.17, +8.05] ✱ | -4.84% [-31.86, +19.52] | +1.05% [+0.52, +1.65] ✱ | yes |
| P1 | 25% | -0.58% [-1.27, +0.12] | -0.56% [-1.26, +0.13] | +2.40% [-2.40, +7.14] | +30.15% [+6.23, +53.78] ✱ | +2.42% [+0.32, +4.99] ✱ | no |
| P1 | 50% | -0.60% [-1.38, +0.20] | -0.58% [-1.37, +0.22] | +0.93% [-5.33, +7.64] | +26.87% [-18.84, +78.50] | +2.75% [+0.96, +4.67] ✱ | no |
| P2 | 10% | -0.71% [-1.59, +0.17] | -0.71% [-1.58, +0.18] | +2.33% [-0.60, +6.10] | +14.64% [-22.57, +65.91] | +0.29% [-2.68, +2.15] | no |
| P2 | 25% | -0.41% [-1.32, +0.37] | -0.40% [-1.32, +0.38] | +4.04% [+0.49, +8.45] ✱ | +32.18% [-30.73, +118.78] | +1.13% [-0.56, +2.82] | no |
| P2 | 50% | -0.62% [-1.39, +0.06] | -0.61% [-1.39, +0.07] | +6.44% [+2.82, +8.90] ✱ | -5.16% [-44.25, +33.94] | +1.72% [+0.53, +3.44] ✱ | no |
| P3 | 10% | -0.79% [-1.41, -0.17] ✱ | -0.78% [-1.40, -0.16] ✱ | +1.51% [-8.43, +8.10] | -18.09% [-50.62, +25.17] | +1.46% [+0.81, +2.10] ✱ | yes |
| P3 | 25% | -0.70% [-1.52, +0.12] | -0.69% [-1.51, +0.13] | +0.19% [-10.45, +8.73] | +15.82% [-19.28, +64.31] | +3.16% [+1.88, +4.45] ✱ | no |
| P3 | 50% | -0.78% [-1.42, -0.14] ✱ | -0.77% [-1.40, -0.13] ✱ | -0.77% [-6.08, +4.55] | +18.51% [-17.48, +53.58] | +2.58% [+1.79, +3.60] ✱ | yes |
| P4 | 10% | -0.68% [-1.35, -0.09] ✱ | -0.68% [-1.35, -0.08] ✱ | +6.53% [+1.29, +12.53] ✱ | +16.17% [-22.44, +53.92] | +2.28% [+1.06, +3.51] ✱ | yes |
| P4 | 25% | +0.01% [-0.81, +0.79] | +0.01% [-0.82, +0.81] | +7.39% [+5.62, +9.16] ✱ | +21.33% [+11.42, +33.49] ✱ | +4.21% [+1.99, +5.94] ✱ | no |
| P4 | 50% | -0.46% [-1.14, +0.13] | -0.44% [-1.13, +0.14] | +2.62% [-2.52, +7.54] | +79.02% [+11.10, +146.95] ✱ | +4.32% [+1.59, +7.78] ✱ | no |

## Equity (identical trips, pooled over seeds)

- **P0-placebo @ 0%**: by profile: aggressive -6.7s, commercial -6.0s, distracted -6.2s, impatient -7.0s, normal -5.4s, prudent -7.6s; worst OD group `in_712339104→out_1237965580` Δ +13.3 s (n=136)
- **P1 @ 10%**: by profile: aggressive -5.1s, commercial -8.8s, distracted -7.1s, impatient -7.1s, normal -6.0s, prudent -7.3s; worst OD group `in_712339104→out_1237965580` Δ +1.8 s (n=136)
- **P1 @ 25%**: by profile: aggressive -4.0s, commercial -7.7s, distracted -6.3s, impatient -6.0s, normal -5.2s, prudent -6.3s; worst OD group `in_1022513190→out_1020626418#0` Δ +2.6 s (n=177)
- **P1 @ 50%**: by profile: aggressive -4.3s, commercial -8.2s, distracted -6.3s, impatient -5.9s, normal -5.2s, prudent -6.4s; worst OD group `in_107384208→out_1237965576` Δ +3.6 s (n=44)
- **P2 @ 10%**: by profile: aggressive -4.9s, commercial -7.8s, distracted -6.4s, impatient -7.3s, normal -6.0s, prudent -6.7s; worst OD group `in_1022513190→out_1549523810` Δ +6.4 s (n=188)
- **P2 @ 25%**: by profile: aggressive -3.8s, commercial -6.6s, distracted -4.6s, impatient -6.1s, normal -4.5s, prudent -5.3s; worst OD group `in_38549758→out_1549523810` Δ +8.1 s (n=179)
- **P2 @ 50%**: by profile: aggressive -3.9s, commercial -7.7s, distracted -6.3s, impatient -6.6s, normal -5.3s, prudent -6.7s; worst OD group `in_1022513190→out_1020626418#0` Δ +4.4 s (n=177)
- **P3 @ 10%**: by profile: aggressive -4.3s, commercial -8.8s, distracted -6.9s, impatient -6.9s, normal -6.3s, prudent -7.3s; worst OD group `in_107384208→out_1237965576` Δ +3.1 s (n=44)
- **P3 @ 25%**: by profile: aggressive -3.8s, commercial -8.2s, distracted -6.5s, impatient -6.5s, normal -5.8s, prudent -7.5s; worst OD group `in_712339104→out_1237965580` Δ +2.6 s (n=136)
- **P3 @ 50%**: by profile: aggressive -4.5s, commercial -8.3s, distracted -7.2s, impatient -6.9s, normal -6.3s, prudent -7.2s; worst OD group `in_712339104→out_1237965580` Δ +2.4 s (n=136)
- **P4 @ 10%**: by profile: aggressive -5.1s, commercial -7.4s, distracted -6.8s, impatient -6.9s, normal -5.6s, prudent -6.7s; worst OD group `in_1022513190→out_1020626418#0` Δ +3.7 s (n=177)
- **P4 @ 25%**: by profile: aggressive -3.0s, commercial -4.3s, distracted -3.6s, impatient -2.8s, normal -2.5s, prudent -3.9s; worst OD group `in_38549758→out_1549523810` Δ +13.1 s (n=179)
- **P4 @ 50%**: by profile: aggressive -3.4s, commercial -7.5s, distracted -5.8s, impatient -5.4s, normal -4.6s, prudent -5.5s; worst OD group `in_1022513190→out_1020626418#0` Δ +4.6 s (n=177)

## Safety filter activity

- P0-placebo @ 0%: issued 0, accepted 0, rejected by filter: none
- P1 @ 10%: issued 375, accepted 309, rejected by filter: none
- P1 @ 25%: issued 1017, accepted 824, rejected by filter: none
- P1 @ 50%: issued 2026, accepted 1580, rejected by filter: none
- P2 @ 10%: issued 429, accepted 329, rejected by filter: {'rate_limited': 78, 'lane_change_too_frequent': 171, 'too_close_to_junction': 39}
- P2 @ 25%: issued 1129, accepted 859, rejected by filter: {'rate_limited': 138, 'lane_change_too_frequent': 364, 'too_close_to_junction': 92}
- P2 @ 50%: issued 2375, accepted 1760, rejected by filter: {'rate_limited': 337, 'lane_change_too_frequent': 750, 'too_close_to_junction': 221}
- P3 @ 10%: issued 640, accepted 526, rejected by filter: {'too_close_to_junction': 18, 'below_minimum_speed': 20, 'rate_limited': 7}
- P3 @ 25%: issued 1621, accepted 1332, rejected by filter: {'too_close_to_junction': 51, 'rate_limited': 13, 'lane_change_too_frequent': 1, 'below_minimum_speed': 50}
- P3 @ 50%: issued 3120, accepted 2512, rejected by filter: {'below_minimum_speed': 79, 'too_close_to_junction': 97, 'rate_limited': 9, 'lane_change_too_frequent': 1}
- P4 @ 10%: issued 1521, accepted 1206, rejected by filter: {'rate_limited': 83, 'lane_change_too_frequent': 126, 'too_close_to_junction': 68, 'below_minimum_speed': 14}
- P4 @ 25%: issued 4002, accepted 3138, rejected by filter: {'rate_limited': 224, 'lane_change_too_frequent': 378, 'too_close_to_junction': 126, 'below_minimum_speed': 53}
- P4 @ 50%: issued 7694, accepted 6011, rejected by filter: {'rate_limited': 468, 'lane_change_too_frequent': 779, 'below_minimum_speed': 84, 'too_close_to_junction': 302}
