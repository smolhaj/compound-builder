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

### r3: r2 plus a year's mercy for the last adult (`SL_RESCUE=2 SL_FOOD=2 SL_RECOVER=365`)

`SMALL.RECOVER_DAYS` (sim/smallFamily.ts: after a raid kills or carries off an adult of a small family, the one left is spared the next raid) 120 to 365 on Standard.
Wipe 15 of 103 = 14.6 percent (SE 3.5); paired 9 saved, **0 lost**. Adult fight deaths 26 to 19 in the wiped games.

### fin: the shipped code (no env switches), same 103 games

15 of 103 = 14.6 percent, the same games as r3. Deaths are still common: 111 people buried in the 103 games (131 at baseline), 60 games lose someone (65), mean share alive at the end 0.715 (0.634).

## Table

| Arm | Lever | Wipe | Paired vs baseline (saved / lost) | Deaths in 103 games | Games with a death |
|---|---|---|---|---|---|
| base | none (main ec36534d) | 24 / 103 = 23.3% (SE 4.2) | | 131 | 65 |
| r1 | adults pulled back once, no food | 19 / 103 = 18.4% | 6 / 1 | 131 | 63 |
| r2 | everyone pulled back once, two units of staples | 17 / 103 = 16.5% | 9 / 2 | 112 | 60 |
| r3 | r2 + last-adult mercy 365 days | 15 / 103 = 14.6% | 9 / 0 | 111 | 60 |
| fin | shipped code | 15 / 103 = 14.6% | 9 / 0 | 111 | 60 |

## Cozy and Hardcore replay

40 games (indices 0 to 59 that are not Standard: 20 Cozy, 20 Hardcore) played on the new code and on an untouched `git archive` of origin/main:
every record identical (ending, day, alive, causes, cash, waves) in 40 of 40. The rule reads `difficulty === 'standard'` and the 365-day change is behind the same test.

## Not done

- (a) disaster lethality knobs (`events`, `wound`, `hunger` on Standard): not run as separate arms. The death list says the loss is the second step (nothing to eat after a raid stripped the pantry, an infection nobody can treat), which the aid answers directly.
- (b) shipped, as above.
- (c) free starter yard line: needs a `battle.ts` change to honor a run that costs no labor; a wall stood at wave 1 in only 20 of 103 games. Not tried.
- (d) bot build order: walled bots wipe 11 of 35, average 9 of 37, careful 4 of 31, and a wall at wave 1 (20 games) wiped 3 against 20 of 77 with none; a bot cell measures the bot's order as much as the rule. Left as a harness note.
- Thirst: 2 adults and 2 children still die of thirst in the wiped games (a drought with no water source; the visit gives a drink, not a well).
