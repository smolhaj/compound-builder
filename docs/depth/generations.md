# Depth: children, elders and the old dog

Hard but learnable, Standard only (Cozy and Hardcore never run it). Nothing here kills: it spends hours and rest, and the log says what to do about it. One pure module, `sim/generations.ts`, one optional state field `GameState.generations` (made lazily, save v157, pass-through migration), run once a day after the lineage pass.

## What exists
Per-person strain, trauma and grief (`mind.ts`, `grief.ts`), bonds, mentoring, schooling (PR #615), habits and household stories (PR #602, `hearth.ts`: sitting up, anniversaries, table talk, who knows what). Dogs are full pets with care duties, bonds, aging and grief (`pets.ts`). Elders exist as a flag (`elder`, from 67) with a retirement, an old-age death chance (`lineage.ts`) and a funeral. There are no cats.

## Missing
Children have no daily life beyond learning and absorbing stress: no chores fitted to their age, no named fears, nothing they pick up and play back. Elders have no decline short of dying: no failing eyesight, no falls, nobody whose job is to be near them, no mark left when the one who knew a trade dies. An old dog's death is one log line.

## Added (do not overlap #602 or #615)
| Mechanic | Skill / time / stock | How the player learns it | Gentle failure | Numbers |
|---|---|---|---|---|
| Little hands (kids 5 to 15): a chore fitted to the age (kindling and hens, bed watering, split kindling and dog walks) and a game that echoes what they saw | A child spends about an hour; gains husbandry or gardener practice (0.25 h a day, 8 and up), nothing for the little ones | Log line about once a month per child; manual | A hurt or shaken child skips it; nothing is lost | 5-7 light, 8-11 steady, 12-15 real work; games echo a fight, a death or a storm in the last 30 days |
| Night fears: a child under 13 shaken by a raid, a death seen or a disaster gets a named fear | An adult or elder spends the evening (fatigue +1.5, not when strained 60+ or tired 65+); an elder comforts better | First log line names the fear and says what helps; manual | Fear never lowers a stat except a little extra strain while uncomforted | 40 days left; comforted -2.5 a day (an elder 3.2), alone -0.7; strain +1 a day alone |
| Elders' decline: failing eyes from 68 to 77 (seeded), falls | One person near them (partner, child, grandchild 14+) costs fatigue +1.5; none nearby is the risk | Log line when the eyes start and once a month when nobody is near | A fall is a small hurt (a bad one at high frailty) through the usual medical path; a carer cuts the odds to a quarter | fall odds/day 0.004 x frailty/100, frailty = 5 per year past 66 (+15 if hurt or on a medicine) |
| Passing it down and a good ending: an elder teaches a grandchild what they know best; when an elder dies the household is told what went with them | Grandchild practice 0.4 h of the elder's best skill a day when both are free | Log line when a grandchild takes up a skill; a line at death if that was the only hand | None | bond-weighted strain on a child: 8; unattended death adds 3 to the household |
| The old dog's last year: a senior dog is kept in, a child sleeps beside it, and its death is a small story | None (no new care duty) | Log line; chronicle at death | None | children bonded 40+ get strain +6 |

## Not built
Cats (the sim has none; adding one is a pet-sized change), a "put the old dog down" choice (no vet cost model for it), reading glasses and canes as goods (would need shop entries and icons), a Family drawer table (one italic line per person carries it).

## Part 2 (#633)
Reading glasses and a cane (Household shelf, stock-counted, one per elder, given to whoever needs it most; nothing wears out) and the *Let (name) go* card for an old, failing dog (always skippable). The folded Family line shows an elder's missing aid. Barn cats were dropped to leave cats to #655.

Lone elders (2026-12-18): an elder with nobody else at home who falls may be found by a warm neighbor (see DECISIONS); no neighbor means the wound stands.
