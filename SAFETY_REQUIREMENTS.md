# SAFETY REQUIREMENTS (owner: SENTINEL — veto authority)

FLOW is a simulation research platform. It never controls steering, throttle or brakes.
These requirements apply to every recommendation the simulated system issues, and they are
**hard constraints**: they are checked before delivery and cannot be traded for travel-time gains.

## Recommendation filter (`flow/safety/filter.py`)
| id | rule |
|---|---|
| S-1 | Never recommend a speed above the legal limit of the current lane. |
| S-2 | Never recommend a speed below 40 % of the limit (no "rolling roadblocks"), unless traffic ahead is actually slower (then never slower than that traffic). |
| S-3 | Never recommend a speed more than 10 % below the measured speed of traffic ahead. |
| S-4 | Advised following headway between 1.0 s and 2.5 s; never advise a *shorter* headway than 1.0 s. |
| S-5 | At most one lane-change advice per vehicle per 15 s, one lane at a time, only into an existing lane that allows the vehicle class and is not closed. |
| S-6 | No lane advice within 60 m of the end of the current lane (junction/diverge area). No lane advice on ramps. |
| S-7 | Lane-level advice requires lane-level localisation: withheld if GPS error > 5 m or the camera is unavailable (GPS alone cannot tell the lane). |
| S-8 | Abstain when the vehicle state is older than 3 s. |
| S-9 | Anti-distraction: at most one new instruction per vehicle every 8 s; one active instruction at a time; advice in force or ignored is not repeated. |
| S-10 | Wording is advisory ("when safe", "if the left lane is clear"); never imperative manoeuvres. |
| S-11 | Haptics: soft or short pulses only on a *new* instruction; never continuous vibration; never punitive feedback. |
| S-12 | Ignoring a recommendation is never penalised (FLOW Score) — drivers may have safety reasons the system cannot see. |

## Actuation in simulation (D-012)
Accepted advice is executed through SUMO's safe mechanisms: speed caps ramped at ≤ 1 m/s²,
`changeLane` (performed only when SUMO's gap acceptance allows), headway `tau`. Car-following
safety always applies.

## Run audit (`flow/safety/audit.py`) — reward-hacking checks
H-1 every requested trip accounted for · H-2 collisions reported · H-3 teleports flagged ·
H-4 recommendation accounting consistent (nothing executed that was not issued) · H-5 entry backlog
included in the objective. A run failing H-1 or H-4 is **rejected**.

## Strategy veto (benchmarks, Learning Lab constraints)
A strategy is rejected if, on the same scenarios as conventional traffic: emergency braking rises
> 5 % (Learning Lab C1) or significantly (report), collisions exceed the baseline (C2), entry wait
rises > 10 % (C3), any driver-profile group is > 5 % worse off (C4), or a run audit is rejected (C5).

## Real-world use
Any use on public roads requires independent validation, human-factors evaluation, legal review and
transport-engineering specialists. None of this has happened. No public-road tests are performed.
