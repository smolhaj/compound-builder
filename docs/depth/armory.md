# Armory depth: fouling, cleaning and damp ammunition (Standard only)

Owner direction (2026-12-07): mechanical depth, hard but learnable. Area: defense and armory.

## What exists
- `sim/armory.ts`: guns tracked one by one (`condition`, `fired`), ammo by caliber, classes and range practice, a monthly kit cleaning that adds condition, `firepower` (condition under 0.5 = 0.6x).
- `sim/battle.ts`: a jam roll per shot `0.002 + (1 - wear) * 0.015` (`wear` = gun condition), clearing time by veteran status; accuracy x0.7 under condition 0.5.
- `sim/courses.ts`: the drill duty (hours, live rounds, readiness fades 1% a day).
- `sim/guards.ts`, `watch.ts`, `gateSecurity.ts`, `ringFallback.ts`: staff, watch, gates, fallback. All already deep; not touched.

## What is missing
A gun's condition only moves by a slow monthly kit and a small wear per fight; nothing in the game says "this rifle has fired 400 rounds since anyone cleaned it", and ammunition is immortal. Both are things a careful person knows and a careless one learns the hard way.

## Added (Standard only; Cozy and Hardcore never read it, no state is written for them)
1. **Fouling.** Each gun counts rounds fired since it was cleaned (`Gun.dirty`: range, drills, hunting, fights). Past 100 rounds a gun's reliability falls: `loss = tolerance x (dirty - 100) / 800`, capped at 50%. The loss multiplies the gun's `wear` in a fight (the existing jam roll and the firepower read use it). Tolerance depends on the design, which the player can learn from the blurbs and the fights: revolvers .4, bolt .5, pump .6, AK-pattern .6, lever .7, SKS .8, pistol and PCC 1.0, auto 1.2, AR-pattern 1.3, .22 rimfire 1.4.
2. **Cleaning by a person.** Each day a household adult with the kit (`gun_cleaning`) cleans the dirtiest guns (60+ rounds); one gun a day per two adults at home. How much dirt comes out is the cleaner's shooting skill: `50% + 5% x skill` (up to 95%), and a kit use of 0.008. Without a kit nothing is cleaned and the Defense tab says so. The hours are charged where the household already spends them: in Standard a live drill hour gives 80% of its practice (the last fifth is cleaning the guns).
3. **Damp ammunition.** Stock slowly goes bad (`Armory.damp`, share of each caliber): each month 0.2% in the gun safe, 1.2% on a shelf, 3% on a shelf in the wet months, to 60%. A bad share multiplies the wear of every gun of that caliber in a fight (`x (1 - 0.6 x share)`). The player is told by a log line when green corrosion shows (10%, then 25%), and **Cull** (Defense tab) throws out the bad share and leaves clean ammunition. The safe is a real reason to buy the safe, and rotating stock a real reason to shoot it.

## How the player learns
Log lines name the cause when it first bites (`dirty guns jammed`, `corrosion on the brass`); the Defense tab shows "Guns clean" and "Ammo condition" rows with the fix; the manual (Field Guide, Armory) explains the numbers.

## Fails gently
The loss is capped, a kit is cheap ($60 for about a year), cleaning is automatic while a kit lasts, and nothing kills anyone directly: it is a handful of extra jams a fight.

## Not built (stated honestly)
Eyesight and nerves for who can shoot (nerves exist in `mind.ts`), a per-night ammo carry and resupply model, sleeping watch rotations and their fatigue, alarm discipline, wall and gate upkeep: no clean hook for hours in the planner, and the sim already has `ringFallback`, `watch` and drills; each would be its own pass.

## Measuring
reviewSim (expert and passive bots, Standard, same 30 worlds, 5 years) and `scripts/raidBalance.test.ts` against a `git archive` of origin/main; Cozy and Hardcore replay compared byte for byte.
