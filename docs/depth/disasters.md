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
