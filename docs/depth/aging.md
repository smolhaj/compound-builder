# Aging: things wear out, and the people who carry the place get old (years 5 to 20)

Design note, 2026-12-08. Standard difficulty only (Cozy and Hardcore: no wear failures, readout only on request is off). Logic: `src/sim/aging.ts`. Draft #611 (elder years, peace projects) is a different layer (goals and points); this one is upkeep and succession and shares no file with it.

## Problem
After year 4 the place is built and nothing in it gets old. `moneySinks.ts` bills a flat 3 percent a year of building cost as "parts", so there is cost but no choice and no cause: a roof never leaks because it is 27 years old. Tools already wear (`tools.ts`), so they are left to that module.

## Rules
Every finished item has a life, a seeded personal factor of 0.8 to 1.2 on it, and a wear from 0 (new) to 1 (end of life), plain linear in years:

| Item | Life (years) | Fails as | Patch | Replace |
|---|---|---|---|---|
| Roof (home, barn, shop) | 25 (20 to 30) | a leak: the roof repair job on the building | $700, 1 hardware kit | $3,500 to $9,000, roofing and lumber |
| Well pump | 12.5 (10 to 15) | pump fails (the existing broken-pump path) | $180 service | $850 (hand pump $320) |
| Generator | 15 (12 to 18) | will not start until fixed | $650 overhaul | $4,200 |
| Fence and wall runs of wood or wire | 15 to 25 by kind | a rotted section: a gap, a repair job | $3 a ft | $9 a ft |
| Vehicle | 10 (8 to 12) | breaks down (the existing breakdown path) | $450 service | $3,200 rebuild |

Pre-owned things start old (what came with the land, a used truck is three years in).

Wear bands: under 0.6 sound; 0.6 to 0.85 worn (listed in the readout, yearly walk-around); 0.85 and up tired (a warning line once at 0.7 and once at 0.85, then risk). Nothing can fail below 0.85, so a failure is always after two warnings.

Risk: from 0.85 the daily chance is 0.0012 x ((wear - 0.85) / 0.15), capped at 0.01, times (1 + 0.5 x years deferred). At wear 1 with no deferral that is about 35 percent a year. The readout prints the chance for the coming year, so the choice is on the page.

Yearly choice: each spring (day 75) the walk-around lists everything at 0.6 or more, with Patch (takes 0.25 of a life off, less each time: x0.7 per earlier patch), Replace (wear 0, deferrals 0) and Defer (the default: costs nothing now, adds 0.5 to the risk multiplier). Parts come from the shop for money; after the shops close, from the stockpile (hardware, roofing, lumber, vehicle parts). Nothing happens before day 730 (the first two years are untouched) and a family with no money is never forced: failures are repair jobs they can do by hand with the existing machinery.

## Succession
`carryLine` answers "who carries this place in 10 years": for six tasks (building, garden, medicine, engines, animals, running things) it names the best hand now and the best hand who will still be working in ten years (alive today and 62 or younger, or a child who will be grown), and flags a task nobody under that age knows at level 3. The heir (the youngest grown or nearly grown kin; the player may pick another) apprentices to the best old hand for the skill where the gap is widest: 20 minutes a day of the existing `teach` path, about 120 hours a year, so a founder's trade passes before the founder dies. When a founder dies the existing `inheritSkills` still runs.

## State and save
`GameState.aging` (optional, lazy): base days, patches, deferrals, warned levels, down ids, last review year, chosen heir. Save v139 is a pass-through step.

## Measured and not done
See the PR for the sweep numbers. Not done: tool wear tied in, solar and battery fade, bunker and dome wear (domes have their own systems), heir-specific chore assignment.
