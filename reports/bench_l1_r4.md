# Benchmark report — `bench_l1_r4`

Generated 2026-11-29T16:29:09+00:00 from 70 stored SUMO runs.

> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are **synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.

Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; ✱ = CI excludes zero. With few seeds, treat results as preliminary.
`P0-placebo` (when present) re-runs conventional traffic with only SUMO's random seed changed: its spread is the **noise floor** — effects of similar size are indistinguishable from chaotic run-to-run variation.

Network `heft_l1`, demand 4.0 veh/s, duration 1200 s + cooldown 900 s, split `validation`, seeds [2000, 2001, 2002, 2003, 2004].

Demand provenance: **synthetic**.

## Baseline (P0, conventional) means

| metric | value |
|---|---|
| Mean system time per requested trip [s] | 637.82 |
| Total person-hours in system | 1112.58 |
| Trips completed | 4137.00 |
| Mean wait to enter [s] | 84.49 |
| 95th percentile system time [s] | 1224.01 |
| Hard braking events (≤ -3 m/s²) | 30242.00 |
| Emergency-level braking (≤ -4.5 m/s²) | 346.60 |
| Lane changes | 30888.00 |
| Congestion [km·h] | 0.96 |
| CO₂ estimate [kg] (HBEFA4 via SUMO) | 14938.83 |

## Strategy vs conventional

| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P0-placebo | 0% | 100% | 5 | +3.45% [+0.86, +6.04] ✱ | +3.44% [+0.87, +6.01] ✱ | -1.07% [-4.61, +2.47] | -0.89% [-1.21, -0.46] ✱ | +3.86% [-1.62, +8.38] | +3.56% [+1.00, +6.11] ✱ | +1.00% [+0.19, +1.93] ✱ | VETO: emergency braking significantly higher (+113.8%) |
| P1 | 10% | 100% | 5 | +2.06% [+0.52, +3.61] ✱ | +2.09% [+0.53, +3.64] ✱ | -0.70% [-3.20, +1.72] | -0.37% [-1.35, +0.99] | +2.28% [-1.22, +5.77] | +0.35% [-0.31, +1.01] | +0.54% [-0.31, +1.18] | ok |
| P1 | 25% | 100% | 5 | +1.89% [+0.48, +3.87] ✱ | +1.91% [+0.52, +3.87] ✱ | -0.19% [-1.86, +1.48] | -0.08% [-0.62, +0.45] | +3.85% [+1.11, +6.58] ✱ | +2.19% [+0.24, +4.13] ✱ | +0.79% [+0.47, +1.10] ✱ | VETO: emergency braking significantly higher (+33.4%) |
| P1 | 50% | 100% | 5 | +1.31% [-1.21, +3.91] | +1.32% [-1.18, +3.89] | +1.35% [-1.43, +4.13] | -0.70% [-1.33, -0.11] ✱ | +6.38% [+3.88, +8.89] ✱ | +4.33% [+2.57, +6.10] ✱ | +1.28% [+0.61, +1.97] ✱ | ok |
| P2 | 10% | 100% | 5 | +2.80% [+1.47, +3.92] ✱ | +2.81% [+1.47, +3.92] ✱ | -1.13% [-2.74, +0.47] | -0.77% [-1.27, -0.26] ✱ | +4.02% [+1.30, +6.63] ✱ | +2.53% [+0.17, +5.30] ✱ | +0.95% [+0.43, +1.46] ✱ | VETO: collisions 2 vs 0 conventional |
| P2 | 25% | 100% | 5 | +1.21% [-0.17, +2.84] | +1.24% [-0.14, +2.86] | -0.88% [-2.84, +0.64] | -0.74% [-1.43, -0.16] ✱ | +1.72% [-0.83, +4.34] | +0.84% [-0.96, +2.65] | +0.14% [-0.18, +0.44] | VETO: collisions 3 vs 0 conventional |
| P2 | 50% | 100% | 5 | +1.87% [+0.07, +3.66] ✱ | +1.89% [+0.11, +3.67] ✱ | -0.36% [-1.81, +1.08] | -0.73% [-1.28, -0.05] ✱ | +5.23% [+1.31, +9.37] ✱ | +3.22% [+1.66, +5.56] ✱ | +0.79% [+0.59, +0.99] ✱ | ok |
| P3 | 10% | 100% | 5 | +2.03% [+0.64, +4.20] ✱ | +2.05% [+0.67, +4.23] ✱ | -0.71% [-3.54, +1.25] | -0.26% [-0.94, +0.38] | +2.13% [-0.15, +5.18] | +1.15% [-0.61, +3.38] | +0.73% [+0.32, +1.14] ✱ | ok |
| P3 | 25% | 100% | 5 | +2.66% [+0.05, +5.02] ✱ | +2.69% [+0.08, +5.07] ✱ | -1.31% [-3.52, +0.90] | -0.78% [-1.46, -0.11] ✱ | +2.98% [+0.43, +5.79] ✱ | +4.25% [+0.03, +8.45] ✱ | +0.71% [+0.27, +1.11] ✱ | ok |
| P3 | 50% | 100% | 5 | +1.69% [+0.25, +3.12] ✱ | +1.71% [+0.28, +3.14] ✱ | -0.15% [-2.60, +2.61] | -0.58% [-1.42, +0.32] | +9.21% [+5.95, +12.00] ✱ | +6.47% [+3.53, +9.70] ✱ | +1.05% [+0.43, +1.67] ✱ | VETO: collisions 2 vs 0 conventional |
| P4 | 10% | 100% | 5 | +1.46% [+0.11, +3.24] ✱ | +1.45% [+0.11, +3.24] ✱ | -1.19% [-3.07, +0.19] | -0.58% [-1.42, +0.38] | -0.20% [-3.05, +2.76] | +0.90% [-1.58, +3.51] | -0.03% [-0.26, +0.18] | ok |
| P4 | 25% | 100% | 5 | +1.23% [+0.24, +2.27] ✱ | +1.23% [+0.25, +2.26] ✱ | -0.11% [-1.38, +1.42] | +0.40% [-0.24, +1.02] | +3.62% [-0.10, +7.35] | +3.96% [+0.68, +6.97] ✱ | +0.67% [-0.26, +1.60] | ok |
| P4 | 50% | 100% | 5 | +3.09% [+0.21, +5.97] ✱ | +3.12% [+0.27, +5.97] ✱ | -1.20% [-4.52, +2.07] | -0.26% [-1.19, +0.61] | +4.60% [-1.52, +10.73] | +6.24% [+4.23, +8.25] ✱ | +1.09% [+0.21, +2.02] ✱ | VETO: collisions 2 vs 0 conventional |

## Robust effects (vs mean of P0 and P0-placebo realisations)

Noise floor (placebo vs P0, system time): +3.45% [+0.86, +6.04] ✱

| policy | adoption | system time | person-h | entry wait | emergency braking | lane changes | beyond noise? |
|---|---|---|---|---|---|---|---|
| P1 | 10% | +0.34% [-1.21, +1.70] | +0.37% [-1.19, +1.74] | +0.08% [-0.75, +1.38] | +85.75% [-62.24, +329.55] | -1.38% [-3.18, +0.44] | no |
| P1 | 25% | +0.16% [-1.12, +1.22] | +0.18% [-1.10, +1.22] | +0.36% [-0.08, +0.74] | +6.55% [-36.34, +45.96] | +0.40% [-0.52, +1.57] | no |
| P1 | 50% | -0.39% [-3.02, +2.06] | -0.38% [-2.99, +2.05] | -0.26% [-0.92, +0.39] | +77.44% [-52.65, +270.46] | +2.53% [+0.10, +4.70] ✱ | no |
| P2 | 10% | +1.08% [-0.48, +2.46] | +1.09% [-0.46, +2.47] | -0.32% [-0.99, +0.34] | +43.10% [-30.83, +149.40] | +0.73% [-0.90, +2.75] | no |
| P2 | 25% | -0.48% [-2.63, +0.90] | -0.45% [-2.59, +0.93] | -0.30% [-0.98, +0.35] | -11.93% [-61.81, +37.95] | -0.90% [-2.97, +1.57] | no |
| P2 | 50% | +0.15% [-1.45, +1.86] | +0.17% [-1.41, +1.86] | -0.29% [-0.72, +0.32] | -24.55% [-64.46, +15.35] | +1.42% [-0.19, +3.16] | no |
| P3 | 10% | +0.32% [-1.71, +2.74] | +0.35% [-1.67, +2.76] | +0.18% [-0.61, +0.96] | -39.20% [-68.92, -9.24] ✱ | -0.60% [-3.08, +1.55] | no |
| P3 | 25% | +0.92% [-1.36, +3.07] | +0.96% [-1.33, +3.11] | -0.33% [-1.06, +0.41] | +336.48% [-54.93, +1068.74] | +2.46% [-2.12, +7.04] | no |
| P3 | 50% | -0.01% [-2.44, +1.63] | +0.02% [-2.39, +1.65] | -0.13% [-1.08, +0.82] | +90.81% [-58.74, +342.21] | +4.65% [+1.11, +8.74] ✱ | no |
| P4 | 10% | -0.24% [-2.26, +1.46] | -0.24% [-2.25, +1.46] | -0.13% [-1.13, +0.93] | -22.68% [-61.97, +14.35] | -0.85% [-3.27, +1.31] | no |
| P4 | 25% | -0.47% [-1.86, +0.65] | -0.47% [-1.84, +0.65] | +0.85% [+0.21, +1.59] ✱ | -23.14% [-59.24, +12.75] | +2.18% [-2.00, +5.18] | no |
| P4 | 50% | +1.32% [-0.22, +3.14] | +1.35% [-0.16, +3.15] | +0.19% [-0.93, +1.20] | -13.05% [-54.60, +27.64] | +4.40% [+2.23, +6.95] ✱ | no |

## Equity (identical trips, pooled over seeds)

- **P0-placebo @ 0%**: by profile: aggressive +25.6s, commercial +25.3s, distracted +24.7s, impatient +14.3s, normal +21.6s, prudent +22.2s; worst OD group `in_107384203→out_1015333319` Δ +119.7 s (n=121)
- **P1 @ 10%**: by profile: aggressive +23.3s, commercial +10.8s, distracted +15.1s, impatient +12.3s, normal +12.2s, prudent +10.4s; worst OD group `in_107384203→out_1015333319` Δ +82.7 s (n=121)
- **P1 @ 25%**: by profile: aggressive +20.3s, commercial +8.7s, distracted +13.3s, impatient +11.9s, normal +12.6s, prudent +9.9s; worst OD group `in_107384203→out_982035489` Δ +64.9 s (n=399)
- **P1 @ 50%**: by profile: aggressive +16.9s, commercial +6.7s, distracted +10.5s, impatient +7.5s, normal +8.9s, prudent +3.7s; worst OD group `in_1038993429→out_1015333319` Δ +77.2 s (n=101)
- **P2 @ 10%**: by profile: aggressive +21.6s, commercial +19.2s, distracted +16.8s, impatient +15.2s, normal +17.4s, prudent +19.3s; worst OD group `in_107384203→out_982035489` Δ +77.8 s (n=399)
- **P2 @ 25%**: by profile: aggressive +14.6s, commercial +4.4s, distracted +5.6s, impatient +6.5s, normal +8.7s, prudent +5.3s; worst OD group `in_107384203→out_982035489` Δ +37.3 s (n=399)
- **P2 @ 50%**: by profile: aggressive +12.5s, commercial +8.6s, distracted +14.5s, impatient +9.8s, normal +13.2s, prudent +10.3s; worst OD group `in_912711061→out_982035489` Δ +42.2 s (n=1102)
- **P3 @ 10%**: by profile: aggressive +12.8s, commercial +12.5s, distracted +13.7s, impatient +10.3s, normal +13.0s, prudent +16.6s; worst OD group `in_107384203→out_1015333319` Δ +103.3 s (n=121)
- **P3 @ 25%**: by profile: aggressive +19.8s, commercial +13.3s, distracted +19.7s, impatient +13.5s, normal +17.4s, prudent +18.3s; worst OD group `in_107384203→out_982035489` Δ +110.8 s (n=399)
- **P3 @ 50%**: by profile: aggressive +12.8s, commercial +9.0s, distracted +13.3s, impatient +6.4s, normal +10.5s, prudent +12.5s; worst OD group `in_107384203→out_1015333319` Δ +91.4 s (n=121)
- **P4 @ 10%**: by profile: aggressive +13.8s, commercial +10.8s, distracted +11.5s, impatient +8.8s, normal +8.6s, prudent +5.0s; worst OD group `in_912711061→out_365613258` Δ +47.5 s (n=304)
- **P4 @ 25%**: by profile: aggressive +10.7s, commercial +7.1s, distracted +5.4s, impatient +7.3s, normal +9.2s, prudent +7.2s; worst OD group `in_455078409→out_1237803431` Δ +50.4 s (n=99)
- **P4 @ 50%**: by profile: aggressive +30.2s, commercial +12.5s, distracted +19.6s, impatient +21.3s, normal +19.8s, prudent +15.4s; worst OD group `in_539465268#0→out_1015333319` Δ +73.7 s (n=83)

## Safety filter activity

- P0-placebo @ 0%: issued 0, accepted 0, rejected by filter: none
- P1 @ 10%: issued 2816, accepted 2184, rejected by filter: none
- P1 @ 25%: issued 7401, accepted 5773, rejected by filter: none
- P1 @ 50%: issued 13764, accepted 10800, rejected by filter: none
- P2 @ 10%: issued 1415, accepted 1077, rejected by filter: {'rate_limited': 130, 'lane_change_too_frequent': 273, 'too_close_to_junction': 1203}
- P2 @ 25%: issued 3480, accepted 2685, rejected by filter: {'rate_limited': 339, 'lane_change_too_frequent': 780, 'too_close_to_junction': 2105}
- P2 @ 50%: issued 7074, accepted 5503, rejected by filter: {'rate_limited': 678, 'lane_change_too_frequent': 1572, 'too_close_to_junction': 3389}
- P3 @ 10%: issued 1414, accepted 1167, rejected by filter: {'too_close_to_junction': 142, 'lane_change_too_frequent': 6, 'below_minimum_speed': 32, 'rate_limited': 15}
- P3 @ 25%: issued 3778, accepted 3084, rejected by filter: {'too_close_to_junction': 379, 'below_minimum_speed': 134, 'rate_limited': 31, 'lane_change_too_frequent': 19}
- P3 @ 50%: issued 7457, accepted 6098, rejected by filter: {'too_close_to_junction': 581, 'below_minimum_speed': 268, 'rate_limited': 49, 'lane_change_too_frequent': 35}
- P4 @ 10%: issued 9034, accepted 7018, rejected by filter: {'rate_limited': 504, 'lane_change_too_frequent': 252, 'too_close_to_junction': 1170, 'below_minimum_speed': 31}
- P4 @ 25%: issued 23082, accepted 18175, rejected by filter: {'rate_limited': 1160, 'lane_change_too_frequent': 841, 'too_close_to_junction': 3175, 'below_minimum_speed': 105}
- P4 @ 50%: issued 46179, accepted 36417, rejected by filter: {'rate_limited': 2462, 'lane_change_too_frequent': 1758, 'too_close_to_junction': 2664, 'below_minimum_speed': 314}
