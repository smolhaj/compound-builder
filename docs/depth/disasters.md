# Disaster gameplay depth (wildfire and drought first pass)

## What exists
Thirty collapse kinds with a service-curve clock (`sim/disaster.ts`), per-kind teeth (`sim/disasters/*`), weather storms on top (`sim/weatherThreats.ts`), physical shocks with warning cards for quake and flood (`sim/physicalFelt.ts`) and a decision-card layer for every kind (`sim/felt/`).

## What reading the code found (measure, part 1)
- The wildfire fire front was one dice roll on the first morning (`effects.ts`). The felt card "Go, or stay and defend" came after it and changed stock and morale only: staying, paying a crew and leaving all burned the same buildings. The firebreak card (day 1 to 6) was also after the roll. The warning (2 to 6 days) offered nothing to do.
- Drought: the cards "Pay a rig to go deeper" and "Lower the pump" gave jugs and morale; `wellYield` never changed. The 90 to 200 day warning offered no choice.
- Felt cards are not answered by the bots in the harness (they take the fallback), so the harness could not see either problem.

## What changed (Standard only; Cozy and Hardcore unchanged)
1. **Wildfire front answers the stand taken** (`sim/fireResponse.ts`). The front resolves when the family answers (or on day 6 as "go"). The burn chance (the same number the Fire overlay shows) is multiplied: wet-down x0.85; hand firebreak x0.85, dozer x0.65; stay x0.45 for the house with two grown-ups (x0.7 alone, x0.3 with a pump), x0.9 for outbuildings; paid crew x0.3 house, x0.5 outbuildings. Staying and still losing the house burns an adult. Go keeps the old odds.
2. **Warning preparation with costs** (`physicalFelt.ts` cards `w_ready`, `w_break`): $120 wet-down, $650 pump and hose, $900 dozer or 14 hours by hand. A gauge states the house's burn odds in tenths for each stand, so the numbers are learnable before the fire.
3. **Drought well work is real** (`sim/droughtWell.ts`, card `d_well`): an early rig (about $3,000, before the queue) holds the drilled well at 90 percent; the later card's rig does too, at $4,200 and up; a shared rig holds 70 percent; lowering the pump by hand delays the decline 30 days. A gauge shows well yield.

## Numbers and not done
See the PR. Not done: flood, quake, ice and grid-down warning honesty and aftermath pass; neighbor and insurance aftermath for fire; the felt-card answers are only taken by the expert bot for these two kinds.

## Measurement (expert bot, Standard, 12 seeds per kind, 500 days, same seeds and regions; `scripts/disasterMeasure.test.ts`)
| Kind | Arm | Deaths / people | Wipes | Unfinished structures (burned or not yet built) | Mean end cash |
|---|---|---|---|---|---|
| wildfire | main | 22 / 81 | 0 | 26 | $35,310 |
| wildfire | branch | 23 / 87 | 0 | 12 | $27,464 |
| drought | main | 35 / 85 | 3 | 33 | $4,318 |
| drought | branch | 34 / 90 | 2 | 47 | $2,716 |

Reading it honestly: wildfire is in the intended direction (the bot answers crew or stay and prepares; unfinished structures fall from 26 to 12, for about $8,000 less cash per game across the preparation, crews and rigs; deaths are unchanged because a fire front mostly costs buildings, not lives). Drought is noise: deaths and wipes are within one or two games, and the "structures" column is not a fire count there. The household sizes differ between arms (81 vs 87), so the worlds are not identical in people: with 12 seeds nothing here is significant. Not measured: adults burned, well yield, stock lost (the harness does not record them); the unit tests cover the direction (go is the old odds, stay lower, prepared stay lower still, rig holds the well). Cozy and Hardcore: code paths are guarded by `fireDepthOn` and `frontDue` (unit-tested to keep the day-0 roll); no replay run.

## Part 2: flood warning days (Standard only; stacks on #621)
- **Before:** the dam-flood warning had one card, "move everything", that changed the cellar food loss and the swept odds. Damage by depth was fixed by the creek and the ground: nothing the player did changed it. No animals were ever lost.
- **After** (`sim/floodResponse.ts`, cards `f_prep`, `f_line`, `f_family` in `physicalFelt.ts`): a **sandbag line** ($250 and 20 hours for the house and yard buildings, $90 and 8 hours for the house) cuts 2 ft off still water, 1.4 ft off moving water and 0.4 ft off a torrent before the damage level is read (`levelAt`). **Herd:** $300 and 5 hours also drives the animals up; otherwise 3 in 10 of every kind drown in a breach or cascade, 1 in 10 in a slow levee flood. **Family:** bench ($60) x0.1 and sleeping dressed with a radio x0.4 on the swept chance (ruined house 0.3, major 0.08); moved stock x0.8. A gauge states the forecast depth over the house floor and the damage level, with and without sandbags.
- No new state: the answers are read from the physical card records. Cozy and Hardcore keep the old card and the old numbers (tested).
