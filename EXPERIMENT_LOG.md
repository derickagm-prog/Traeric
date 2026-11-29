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
