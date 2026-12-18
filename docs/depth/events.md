# Neighbor and stranger event chains (design note)

Status: built on `sim/seasonalEncounters.ts` (the county-road card table) and its chain queue; nothing here is a new system.

## What is new

Twelve chains, 27 cards, written as data in `src/sim/folkChains.ts`. Each chain opens with a rolled card (season window, region weight, a neighbor at home where it needs one) and queues 1 to 2 later beats through the existing `SeasonalState.chains` queue (`due`, `nid`, `who`, `mood`). Every card has 2 to 4 answers; the last always declines. The cost of each answer is built from the same data that applies it, so the button text and the effect cannot drift apart.

| Chain | Beats | Season | Needs |
|---|---|---|---|
| Drifters asking to work for food | ask, end of the week (or the shed lock), winter over | spring to fall | |
| A family camped at the lane | ask, they leave (or the neighbor complains) | spring, fall | |
| A sick traveler | ask, she walks back (or is found) | fall to winter | |
| The county fair | notice, a standing order, what got said | late summer | |
| The church supper | invite, the wood pantry | winter | neighbor home |
| A neighbor's barn fire | smoke, the raising (or the grudge), the thank-you | summer to fall | neighbor home |
| A line and water dispute | claim, easement (or the county letter) | summer | neighbor home |
| A lost child | the boy at the lane, the pie | spring to fall | |
| A custom harvest crew | the offer, back next year | late summer | |
| A lay preacher | the Sunday meeting, a wedding | spring to fall | |
| An itinerant doctor | the visit, a clinic day | most of the year | |
| An estate auction | the sale, the leftover stove | fall | neighbor home |

## Consequences

Answers move only things that already exist: stock and cash, `gate.humanity`, a neighbor's disposition and the ledger (`recordFavor`), every home neighbor's disposition (gossip), morale of the living, labor (person-hours on the next buildable structure, else garden food), a rumor in the radio list (`leaveRumor`), a flu case through `medical.startCase`, a strain, treatment of existing wounds, and theft (Standard only, stopped by a powered dome). Nothing is added to the save beyond optional queue fields.

## Rules kept

- Seeded: every roll is `mulberry32` of (seed, card day, card id, answer).
- Standard only: the new kinds join the roll table and the chain queue only when difficulty is Standard. Cozy and Hardcore draw exactly the same random numbers as before (tested against the old table).
- A kind rolled within 300 days is weighted at 15 percent (existing rule), and no chain is queued twice for the same kind.
- Each answer is applied once, at the resolve call; a card that cannot be paid for says so and applies nothing.
- Save: `optional` fields only; version bump with a pass-through step.

## Writing

Plain and specific, per `docs/dialogue/STYLE.md`: a number, a thing in hand, a name. Strong swearing sparingly and only in a neighbor's mouth.
