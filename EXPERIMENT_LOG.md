# EXPERIMENT LOG

Every experiment group, its purpose, configuration and outcome — including negative and null results.
Raw results: `experiments/results/<group>/` (summaries committed; parquet regenerable from seeds).
Reports: `reports/<group>.md`.

| date | group | purpose | config | outcome | report |
|---|---|---|---|---|---|
| 2026-11-29 | smoke (deleted) | first living highway | L1, P0, 2 veh/s, 900+600 s, seed 1 | 1 798 requested / 1 764 arrived / 0 not inserted. Revealed emergency-braking and collision-counting bugs (D-010) | — |
| 2026-11-29 | cli (deleted) | first A/B at 5 veh/s | L1, P0 vs P4@25 %, seed 1 | 574 "collisions" → root cause `distracted` tau < action step (D-008); after fix 1 vs 0 collisions. P4: completion +4.5 %, system time −1.3 %, emergency braking +65 % (single seed — no conclusion) | — |
| 2026-11-29 | lab smoke (deleted) | Learning Lab code path | L1 300+200 s, 2 trials, 1 seed | Works; exposed false certainty with n=1 → CIs now require ≥ 3 seeds | — |
| 2026-11-29 | ppo smoke (deleted) | PPO code path | L1 300+200 s, 2 episodes | Untrained PPO rejected by SENTINEL C1 (emergency braking +292 %) | — |
| 2026-11-29 | **bench_l1_r2** | Do P1–P4 reduce system time at the base demand (2 veh/s aggregate) on L1? | L1, 1200 + 900 s, P1–P4 × {10, 25, 50 %}, acceptance 100 %, validation seeds 2000–2004, + P0-placebo | **Naive** effects −0.7…−1.45 % looked significant, but the **placebo** (no policy, other SUMO seed) gave −1.34 % [−2.75, +0.07]: seed 2000's baseline realisation contained a chance congestion episode. **Robust** (vs mean of P0 & placebo): P1/P2/P3 @ 10 % −0.5…−0.8 % (CI excludes 0, n=5, preliminary); higher adoption → smaller benefit and more disruption: lane changes +2…+5 % ✱, emergency braking P4@50 % +91 % [+57, +134] → **SENTINEL veto**. Entry wait +2…+8 % (absolute ≈ +0.1 s). No collisions in P0; 3 in P4@50 %. Discoveries D-0001 (P1, vetoed), D-0002 (P2, preliminary), D-0003 (P3, preliminary), D-0004 (P4, null). | `reports/bench_l1_r2.md` |
| 2026-11-29 | l2_perf (cli) | Level-2 performance before scaling | L2 whole HEFT, P0, 2 veh/s, 1800 + 1800 s, seed 2100 | 3 633 requested / 3 599 arrived, 0 not inserted, congestion 0.002 km·h — 2 veh/s spread over 70 entries is light traffic for 76 km. Wall time 123 s (≈29× real time) under load → L2 is feasible on a laptop CPU. | — |

### Methodological lessons (METRICS)
1. A single conventional realisation is a noisy baseline: SUMO trajectories are chaotic, and any perturbation
   (even a placebo) changes whether a stochastic jam forms. Always run P0-placebo and judge effects against
   the mean of ≥ 2 conventional realisations (now built into reports, discoveries and the KB).
2. With n < 3 seeds no CI is reported (a 1-seed validation had produced false certainty).
3. Intervention intensity has a cost: each recommendation is a perturbation. Light demand leaves little
   congestion to remove, so costs (lane changes, braking) can dominate. Test at congested demand next.
