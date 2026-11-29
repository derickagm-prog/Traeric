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

### Engine v2 re-runs (D-018) — supersede the v1 P1–P4 rows above
| date | group | config | outcome | report |
|---|---|---|---|---|
| 2026-11-29 | **bench_l1_r2** (v2) | as above; P1–P4 re-run with actuation-time cancellation; P0 & placebo unchanged | Noise floor −1.34 % [−2.75, +0.07]. Robust: **P3 merge cooperation** −0.79 % [−1.41, −0.17] @10 % and −0.78 % [−1.42, −0.14] @50 % (≈ −3.6 s per trip), no significant safety regression, but lane changes +1.5…+2.6 % ✱ → D-0003 **supported** (validation split; test-split confirmation queued). P1 @10 % −0.79 % ✱ but emergency braking +30 % ✱ @25 % → D-0001 **vetoed**. P2 → D-0002 **null**. P4 emergency braking +79 % ✱ @50 %, +21 % ✱ @25 % → D-0004 **vetoed**. Entry wait +2…+7 % for P1/P2/P4 (≈ +0.1 s absolute). | `reports/bench_l1_r2.md` |
| 2026-11-29 | **bench_l1_r4** (v2) | L1, 4 veh/s (≈ half of the FDOT-calibrated peak), 1200 + 900 s, P1–P4 × {10, 25, 50 %}, 5 validation seeds, placebo | Real congestion: baseline entry wait 84 s, ≈ 350 vehicles queued, 0.96 km·h congestion. **All strategies null** (D-0005…D-0008). Noise floor itself +3.45 % [+0.86, +6.04] ✱ — two conventional realisations of the same traffic differ significantly with n = 5, i.e. chaotic variability under congestion dominates any ≤ 1–2 % effect and 5-seed bootstrap CIs are anti-conservative. Only robust side effect: lane changes +2.5…+4.7 % ✱ at 50 % adoption (P1, P3, P4). | `reports/bench_l1_r4.md` |

### Lessons (METRICS, continued)
4. Under congestion the run-to-run variance of SUMO is large (placebo ≈ ±3.5 %). Detecting ~1 % effects needs
   ≥ 3 conventional realisations per scenario and ≥ 15–20 scenarios (to be sized by a power analysis on stored data).
5. Every heuristic tested raises lane changes at high adoption: advice itself is a disturbance. The design target
   for P5 is therefore *fewer, better-timed* instructions, not more coverage.
| 2026-11-29 | **bench_l1_peak** (v2) | L1 at **FDOT-calibrated v0 peak** (7.73 veh/s, NB×1.07/SB×0.93), 900 + 900 s, P1 & P3 × {10, 25 %}, 5 validation seeds, placebo | Saturated corridor: baseline entry wait 239 s, up to ≈ 1 750 vehicles queued, 2.65 km·h congestion. Noise floor −0.90 % [−2.26, +0.33]. Robust: **P1 @10 % −1.33 % [−2.03, −0.63] ✱** (no safety regression, lane changes +2.7 % ✱) but **P1 @25 % emergency braking +31 % [+19, +43] ✱** → D-0009 vetoed as a policy; **P3 @10 % −1.28 % [−2.50, −0.05] ✱**, @25 % n.s. (lane changes +3.6 % ✱) → D-0010 preliminary. Recurrent pattern across 2 veh/s and peak: **10 % adoption outperforms 25–50 %** (hypothesis H-1 "low-adoption sweet spot"). | `reports/bench_l1_peak.md` |
| 2026-11-29 | **bench_l1_r2_test** (v2) | **Held-out TEST split** (seeds 9000–9009) confirmation of P3 @ {10, 50 %} at 2 veh/s, placebo | **Not replicated**: P3 @10 % +0.09 % [−0.15, +0.41], @50 % +0.13 % [−0.17, +0.42]; emergency braking +43 % ✱ @50 %; lane changes +5.3 % ✱ @50 %. Placebo −0.67 % [−1.16, −0.20] ✱ even with 10 seeds. D-0011 null; D-0003 → **not replicated**. | `reports/bench_l1_r2_test.md` |
| 2026-11-29 | **lab1_l1_r2_a10** (Learning Lab) | Constrained Bayesian optimisation (Optuna TPE, multivariate) of the cooperative policy; L1, 2 veh/s, 10 % adoption; train seeds 1000–1002, validation 2010–2014 | **No policy selected.** 11/12 trials violated C1 (emergency braking +39…+101 %), incl. the hand-designed P4 defaults (+101 %, +1 collision). The single feasible trial (P1+P2+gap, no merge component; train −0.25 %) failed on validation: C1 +33 %, effect −0.31 % [−2.0, +1.1] n.s. Checkpoint `intelligence/checkpoints/lab1_l1_r2_a10/` keeps all trials and discard reasons. | `intelligence/checkpoints/lab1_l1_r2_a10/progress.json` |

### Lessons (continued)
6. Constraint C1 (emergency braking ≤ +5 % relative) is dominated by count noise at off-peak demand (≈ 39 events
   per run → ±15–20 % per run). It rejects almost every candidate. Proposed change, **pending SENTINEL review, not
   applied**: express C1 as emergency events per 1 000 veh-km with a CI-based rule (reject if the lower CI bound of
   the increase is > 0 or the mean exceeds an absolute margin) and ≥ 5 training seeds.
7. Across benchmarks and the Learning Lab, **emergency-braking increase is the dominant failure mode** of advisory
   strategies in this simulator — a mechanism study (which advice kind, where, which follower profile) is the next
   scientific priority before tuning for travel time.
