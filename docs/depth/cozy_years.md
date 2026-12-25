# Cozy and Standard peace years: road visits

Source: Playthru 74 (Standard year 1: no card in 365 days) and Playthru 82 (Cozy, 1,096 days: six neighbor shelter cards, nothing else).

## Why it was silent (found, not a gate bug)
`gateDay` (sim/encounters.ts) returned `null` before the hit unless the lineage was in era 2 or later (`quietBetweenEras`). The comment there says
it was deliberate: "seasonal cards wait for the hit: peacetime stays as quiet as the tests and the owner's pacing expect". The seasonal table
(sim/seasonalEncounters.ts) was built for the collapse and after. So in peace years 1 to 3 only break-ins (law works), kin requests and neighbor
shelter cards could reach the gate. Traders (`whoComes`) are post-hit by design. Two other claims in the playthroughs are not sim gaps:

- Weekly asks: `weeklyDay` raises one every week from day 9 on every difficulty (probe: 52 a year). What the player sees of them is a UI question.
- Idle cash: `idleCash()` already offers crews, a stake and sinks in peace once spare cash passes `IDLE_FLOOR` ($200k) plus the reserve; a passive family
  ends year 3 with about $200k, so the offer is below its own floor. Not changed (a threshold choice for the owner).

## The change (smallest, existing cards only)
`peaceRoadOpen(s)`: not Hardcore, phase `peace` (not warning), law at least 0.5, day 30 or later, not already in the era-2 quiet. While it is
open the seasonal roll runs in peace, restricted to `PEACE_SAFE`: peddler (and his return), seed swap, wandering smith (and his return), harvest
hands (and their return), canning bee, woodcutters, road fiddlers, a truck in the mud, a bee swarm, ice cutters, first frost. Left out: hunters
and poachers, the family on foot, the washout and neighbor calls, the neighbor and stranger chains (folkChains). Gap is `PEACE_GAP_K` = 2.2 times
the post-hit gap (Cozy cadence 1.35 on top), so about three a year on Cozy and four or five on Standard, each with a free "no". No new cards, no
new state, no save bump (it reuses `gate.seasonal`). Hardcore, the raid model, waves and the post-hit table are untouched.

## Probe (scripts/cozyYearsProbe.test.ts, 6 seeds, passive family, 3 peace years, cards by kind)
| | Cozy before | Cozy after | Standard before | Standard after | Hardcore before | after |
|---|---|---|---|---|---|---|
| shelter cards, 3 y | 15 | 15 | 18 | 18 | 20 | 20 |
| seasonal road visits, 3 y | 0 | 58 | 0 | 81 | 0 | 0 |
| road visits in year 1 | 0 | 14 | 0 | 21 | 0 | 0 |
| first card (days, 6 seeds) | 607,-,1068,259,258,240 | 99,93,107,87,96,69 | 607,-,340,259,258,240 | 87,88,87,68,85,59 | same | same |
| avg cash end of year 3 | $202,733 | $202,810 | $191,088 | $192,240 | $191,459 | $191,459 |

(2026-12-25, `docs/depth/quiet_spells.md`: Hardcore peace now has the same visitors at Standard's pace, no gap is over 105 days, and a visit keeps 12 days clear of the last caller.)
