# Standard year-one lethality: arm log

Goal: bring the Standard one-year household wipe (about 26 percent at n=103 in #547) toward 10 to 15 percent without touching Cozy or Hardcore.
Method: the same 103 Standard games (`BALANCE_IDS`, the games that reach the hit, indices from `docs/review/sim_reeval_data/raw_bal.jsonl.gz`),
default style cycle (the games that reach the hit are average, careful and walled bots), one arm at a time, each arm an env-switched lever
(`SL_*`, `src/sim/standardAid.ts`, `src/sim/difficulty.ts`; temporary). `scripts/balance.test.ts` now also records every death (age, kid, day, cause).
Data: `docs/review/standard_lethality_data/<arm>.jsonl.gz`. Outcomes diverge after the first changed draw, so a paired count that swaps both ways is noise;
the standard error of one arm at n=103 is about 4 points.

## Baseline (main at ec36534d, n=103)

Wipe 24 of 103 = 23.3 percent (SE 4.2; #547 read 26.2 on an earlier main). By style: careful 4 of 31, average 9 of 37, walled 11 of 35.
By wall standing at wave 1: no wall 20 of 77, woven wire 3 of 9, chain link 0 of 3, wrought iron 0 of 3, barbed iron 0 of 5 (a wall at wave 1 stood in only 20 games).
Deaths in the 24 wiped games: adults 17 starvation, 9 illness, 3 wound, 2 thirst, 21 raid (fight), 1 unknown; kids 2 starvation, 2 thirst, 3 illness, 5 wound.
Wipes land late: 22 of 24 end after day 188.

## Arms

### r1: neighbor pull-through, adults, once each (`SL_RESCUE=1`)

When an adult's health would reach 0 (hunger, thirst, cold, an untreated wound or illness; not a fight death, which is decided in `applyCasualties`), a neighbor
brings water, a meal and medicine once per person: health to 30, hunger to 9,000, thirst and chill eased, wound severity capped at 40, the starving-days count reset.
Standard only (`difficulty === 'standard'`; Cozy and Hardcore read other rows and never reach it). Wipe 24 of 103 = 23.3 percent to 19 of 103 = 18.4 percent;
paired on the same indices, 6 games saved and 1 lost. Adult starvation deaths in wiped games fell 17 to 6 and illness 9 to 3, but kids' starvation rose 2 to 6
(the pantry was still empty after the rescue) and adult fight deaths did not move (21 to 21).

### r2: pull-through for everyone plus a food parcel (`SL_RESCUE=2 SL_FOOD=2`)

r1, but children are pulled through too, and the neighbor leaves two units of staples (about 20 days of the household's food at 7,600 kcal a day; 80,000 kcal a unit).
Wipe 24 of 103 = 23.3 percent to 17 of 103 = 16.5 percent (SE 3.7); paired 9 saved, 2 lost. Starvation is gone from the wiped games' death list (adults 17 to 0, kids 2 to 0);
what is left is the fight (adult raid deaths 21 to 26: the people kept alive meet the next raid), illness 4, wound 4, thirst 2 adults and 2 kids, cold 1.
