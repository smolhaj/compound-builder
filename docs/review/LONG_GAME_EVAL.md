# Long-game evaluation: Standard to 20 years, Hardcore to 10, governance soak (2026-12-04)

Measurement only. No game rule or bot changed. Follow-up to `LATE_GAME.md` (#548), which ran Standard to 10 years only. Measured on `origin/main` at ec36534d with the **expert bot** (`src/sim/fuzz/expertBot.ts`) through `scripts/reviewSim.test.ts` (harness change: none). Raw rows (one JSON line per game): `docs/review/late_game_data/long_standard_y20.jsonl`, `long_hardcore_y10.jsonl`, `soak_gov_expert.jsonl`, `soak_gov_expert2.jsonl`. Tables from `scripts/longGameAnalyze.py` and `scripts/longGameStall.py` (both new, read the raw rows). Tags: (bot) a property of the scripted player, (game) a property of the rules, (harness) a measurement issue.

## 1. Read this first

- **Standard, expert bot, 30 games, 20 years after the first hit: 17 percent of households are still alive at year 20 (5 of 30), and 43 percent at year 10.** Walled village was reached in **0 of 30** and no game ever had more than 22 people alive at once (it needs 30 heads and a closed ring). Hamlet was reached by 6 of 30 (20 ± 7 percent) (hamlet days after the hit 24 to 2,671). (bot, with a game reading in section 5)
- **Established (12 years from game start) is reachable by this bot: 13 of 30 games (43 ± 9 percent) counted it by year 15 after the hit; 5 of the 5 horizon survivors have it.** The hit comes 1.5 or 3 years in for every world the harness makes, so Established lands 9 to 11 years after the hit.
- **Founded (20 years from start, two generations, self-fed over the year) is reachable but rare: 2 of 30 (7 ± 5 percent)**, both survivors of a 20-year run, counted 17.0 and 18.4 years after the hit. Founded is structurally 0 in any run shorter than about 18.5 years after the hit, so a 15-year horizon cannot show it.
- **Hardcore, expert bot, 30 games, 10 years: alive at year 1 / 3 / 5 / 10 is 23 / 17 / 7 / 7 percent.** 23 of 28 wipes come in the first year. One game (j77) reached Hamlet and 2 of 30 are alive at year 10.
- **Governance soak with `GOV_STRESS=1` (expert bot, 36 games, 218 game years, 79,478 daily invariant checks, 443 save round trips): zero invariant failures** (no NaN, negative stock, roster, governance or card failure). No new bug found; nothing in the sim was changed.
- **Surprises.** (a) The stall is not a ceiling at the stage line but a plateau: the median household sits at 8 to 10 people from year 5 to year 15 and the largest ever is 22. (b) Survivors shrink in the last years: all five 20-year survivors end with 4 to 7 adults except one (17), and four of five are back at the Homestead stage on the stage rule. (c) Late wipes (after year 5) are 11 of the 25 wipes, and most of those 11 are fights (the four Hamlet-size wipes had 41, 38, 37 and 17 fight deaths), not hunger or cold (one cold wipe, j1).

## 2. Standard, 20 years (n = 30; the 30 worlds are game indices 1, 4, ... 88, the first 30 of the 40 worlds of `LATE_GAME.md`)

Alive means an adult alive N years after the first hit. Reach is "stage first seen by year N after the hit" and counts games that wiped later. Standard error is binomial, sqrt(p(1-p)/n), in percent. The y15 column is the same runs read at day 5475: a run of 20 years is a prefix-identical game to a 15-year run (the horizon does not enter the sim).

| measure | y1 | y3 | y5 | y10 | y15 | y20 |
|---|---|---|---|---|---|---|
| alive (adult) | 73 ± 8 | 60 ± 9 | 53 ± 9 | 43 ± 9 | 30 ± 8 | 17 ± 7 |
| reached Compound | 30 ± 8 | 37 ± 9 | 47 ± 9 | 50 ± 9 | 53 ± 9 | 53 ± 9 |
| reached Hamlet | 3 ± 3 | 7 ± 5 | 7 ± 5 | 10 ± 5 | 20 ± 7 | 20 ± 7 |
| reached Walled village | 0 | 0 | 0 | 0 | 0 | 0 |
| reached Small town | 0 | 0 | 0 | 0 | 0 | 0 |
| Established counted | 0 | 0 | 0 | 13 ± 6 | 43 ± 9 | 43 ± 9 |
| Founded counted | 0 | 0 | 0 | 0 | 0 | 7 ± 5 |

Consistency with `LATE_GAME.md` (n = 40, 10 years, same bot, a superset of these worlds): y1 / y3 / y5 / y10 was 80 / 65 / 62 / 42, Compound 55, Hamlet 10; here 73 / 60 / 53 / 43, Compound 50, Hamlet 10. All within one standard error.

How the 30 games ended: 25 wiped (median wipe day 1,276 after the hit), 5 alive at day 7,300. Wipes by year after the hit: y1 8, y2 4, y4 1, y5 1, y7 1, y8 1, y9 1, y11 1, y12 1, y13 2, y16 2, y19 2. Deaths in wiped games: 232 killed in a fight, 50 wounds, 26 other, 11 cold, 6 old age, 2 taken. The hazard does not fall to zero: after year 5 the games that are still alive lose about 8 percent a year.

Game-years spent at each stage after the hit (all 30 games): Homestead 142, Compound 99, Hamlet 16. Raids by stage (`wallAtRaid`):

| stage | raids | mean crew | mean home dead | overrun+breached % |
|---|---|---|---|---|
| Homestead | 174 | 8.1 | 0.67 | 32 |
| Compound | 208 | 7.0 | 0.82 | 21 |
| Hamlet | 37 | 9.7 | 1.65 | 19 |

## 3. Where Standard games stall (bot, with game readings)

1. **Growth plateaus at 8 to 16 people, far below the 30 a Walled village needs.** Median people alive among games still going: year 1 4, year 3 4, year 5 8, year 10 10, year 15 10. The maximum at any checkpoint is 16; the highest ever peak is 22 (j25, a desert cyberattack world, which sat at Hamlet for 7.3 game years and was wiped at year 18.6 by a 41-death fight). Arrivals are not the limit: 674 arrival cards offered 1,664 people over 30 games and the bot took 235 cards (606 people), 43 parties offered and 29 taken. The bot takes in only with a bed for each (`LATE_GAME.md`), and its cash sits at $6k to $34k (median at year 5, 10, 15: $34k, $27k, $6k), so the second cabin and the ring both wait. (bot; the arrival volume is a game number)
2. **Hamlet is reached late and mostly not survived.** Six games reached it, first at game year 2.2, 5.3, 8.8, 12.9, 14.0 and 15.4, with 2,671, 1,975, 360, 871, 24 and 42 days at Hamlet (j25, j49, j85, j79, j76, j88). Four of the six were wiped (j49 at year 12.6 after the hit, j85 15.6, j25 18.6, j76 18.8); two are among the five survivors (j88 fell back to Homestead, j79 still at Hamlet with 17 people). (bot)
3. **Hamlet raids hurt more per fight.** Mean home dead 1.65 per battle at Hamlet against 0.67 at Homestead and 0.82 at Compound, with a larger crew (9.7). Crew scaling from `stageAttention` is applied (the log shows raids of 4 to 30 at Hamlet in `LATE_GAME.md`; here the mean is 9.7). The four wipes of Hamlet-reaching games each had 17 to 41 fight deaths over the game, so for this bot reaching Hamlet did not make the household safer. (game, one policy)
4. **Survivors shrink at the end.** The five households alive at year 20 end with 4, 6, 6, 7 and 17 adults (stage on the sim's rule: four Homestead, one Hamlet) against peaks of 11, 11, 12, 19 and 19. They are rich in food (1,531 to 8,703 days), poor in cash ($0 to $62k) and lose people to age and fights, with arrivals no longer making up the loss (gate cards drop to 2 to 3 a year in years 3 to 10 apart from raids). Ageing of the founding adults is a probable cause but the rows do not separate it (6 old-age deaths are counted in wiped games only). (bot or game, not separated)
5. **Cash, not food, is what the bot lacks** at every stage. Median food at the yearly checkpoints is 1,100 to 2,900 days. (bot)

## 4. Hardcore, 10 years (n = 30; indices 2, 5, ... 89)

| measure | y1 | y3 | y5 | y10 |
|---|---|---|---|---|
| alive (adult) | 23 ± 8 | 17 ± 7 | 7 ± 5 | 7 ± 5 |
| reached Compound | 17 ± 7 | 23 ± 8 | 23 ± 8 | 23 ± 8 |
| reached Hamlet | 0 | 0 | 3 ± 3 | 3 ± 3 |
| reached Walled village | 0 | 0 | 0 | 0 |
| Established counted | 0 | 0 | 0 | 7 ± 5 |
| Founded counted | 0 | 0 | 0 | 0 |

28 of 30 wiped; 23 of those in the first year; the median wipe day is 127 after the hit. Deaths in wiped games: 91 killed in a fight, 4 taken, 3 other, 3 wounds, 2 old age, 1 cold. Raids: 65 at Homestead (mean crew 17.3, 1.29 home dead, 65 percent overrun or breached), 7 at Compound (crew 11.9, 29 percent), 1 at Hamlet. The two survivors: j59 (Plains dam flood, 5 people, Homestead all ten years, Established at year 9.8) and j77 (Upper Midwest reactor meltdown, 17 people peak, Hamlet for 82 days, Established 9.0, 13 alive and $0 cash at the end). Same pattern as `EXPERT_BOT.md` (expert Hardcore 18 / 10 / 8 / 8, n = 40, a slightly older bot): the first year decides Hardcore for this bot. Hardcore tells nothing about the late game beyond "almost nobody gets there".

## 5. Governance soak (`GOV_STRESS=1 SOAK=1 SOAK_STRATS=expert SOAK_DET=0`)

36 games (6 disaster kinds x 6 seed indices, Cozy, Standard and Hardcore, 8 or 10 years), 218 game years, 79,478 daily invariant checks, 443 save export/import round trips. `GOV_STRESS` (`stressHamlet` in `scripts/playtest.test.ts`) puts a hamlet-size household with the factions and tension on day 30, so every game is at Hamlet size or above when it starts; 19 of the 36 games wiped before the horizon. **No invariant failure, no NaN or Infinity, no negative stock, no roster, card or governance mismatch, no error.** Determinism was not double-run (SOAK_DET=0); the one-year baseline replay in `SIM_REEVAL.md` covers it indirectly.

Governance in the real (not stressed) long runs: 7 of the 60 games reached Hamlet or above (6 Standard, 1 Hardcore) and all 7 ran the governance clock. Forms were set in all 7, tension peaked at 33 (j25) and 27 (j79), and **j25 had 198 table talks and 5 departures** in 2,671 Hamlet days (a restless entry that left): no split, no NaN, no failure flag. No game aired a table meeting, because the bot never calls one. Departure and tension behaviour is therefore exercised in live play in one game, plus the stressed soak.

## 6. Caveats

- **One bot policy.** The expert bot is a cautious, cash-poor policy: it keeps a bed for each newcomer, builds guards and walls first and never plays the weekly asks or trade deliberately. A human may grow faster. Stalls here are lower bounds on what a human can reach, not what the rules allow.
- **Samples.** n = 30 per cell; standard errors are 5 to 9 points; the Founded and Hamlet counts are 2 and 6 games. The Standard worlds are 30 of the 40 used by `LATE_GAME.md`; 10 worlds were left out for time.
- **Horizon.** Years are counted from the first hit. The hit lands at game year 1.5 or 3 for every world, so Established (12 years from start) lands 9 to 10.5 years after the hit and Founded (20 years from start) needs 17 to 18.5. The 15-year result is read from the 20-year runs (identical prefix). A Hardcore 15-year run was not made. "Established counted" includes games that were wiped afterwards (the flag stays); "alive" does not.
- **Wipe means no adult alive**; a household of one old adult still counts as alive.
- **Stage reach and the raid table use the sim's stage rule at that day**, so a household that lost people drops back to Homestead and is reported at Homestead in the survivor end state.
- **Soak** runs expert-bot games on randomly chosen disasters and seeds with the governance stress; it covers invariants, not balance, and was not run for 15 or 20 years.
- The machine was shared and slow (load 7 to 15 on 4 cores); runs were sequential per cell with two cells in parallel.

## 7. Reproduce

```
npm ci
# Standard, 20 years after the hit, one game per run so a restart loses at most one (j = 1, 4, ... 88)
for j in $(seq 1 3 88); do LONGREV=1 LONGREV_FROM=$j LONGREV_YEARS=20 LONGREV_STYLES=expert LONGREV_DIFFS=standard LONGREV_OUT=docs/review/late_game_data/long_standard_y20.jsonl npx vitest run scripts/reviewSim.test.ts; done
# Hardcore, 10 years (j = 2, 5, ... 89)
for j in $(seq 2 3 89); do LONGREV=1 LONGREV_FROM=$j LONGREV_YEARS=10 LONGREV_STYLES=expert LONGREV_DIFFS=hardcore LONGREV_OUT=docs/review/late_game_data/long_hardcore_y10.jsonl npx vitest run scripts/reviewSim.test.ts; done
python3 scripts/longGameAnalyze.py docs/review/late_game_data/long_standard_y20.jsonl
python3 scripts/longGameStall.py docs/review/late_game_data/long_standard_y20.jsonl
SOAK=1 GOV_STRESS=1 SOAK_STRATS=expert SOAK_SEEDS=2 SOAK_YEARS=8 SOAK_DET=0 SOAK_KINDS=grid_down,lawless,pandemic,nuclear,water_war,crop_blight SOAK_OUT=soak_gov_expert.jsonl npx vitest run scripts/soak.test.ts
SOAK=1 GOV_STRESS=1 SOAK_STRATS=expert SOAK_SEEDS=4 SOAK_FROM=2 SOAK_YEARS=10 SOAK_DET=0 SOAK_KINDS=<same> SOAK_OUT=soak_gov_expert2.jsonl npx vitest run scripts/soak.test.ts
```

## 8. Recommendation

Nothing to fix from this data alone; no real bug found. The open questions are design ones for the owner:

1. Is a bot that tops out at 22 people at year 20 a fair proxy for a person? Walled village (30 heads) was never near; if it should be reachable by a typical player in 15 years, the growth levers (bed cost, arrival volume after year 3, cash for the second cabin) need a human-play measurement, not another bot run.
2. The late hazard (about 8 percent a year of surviving households wiped by fights at Hamlet size) is higher than the stage-threat design suggests; worth a look at the Hamlet raid crew and the Hamlet defense expectation (`stageAttention`).
3. Established and Founded are counted from game start: with the hit at year 1.5 to 3, Founded needs 17 to 18.5 years after the hit, and only 7 percent of 20-year bot games get there.
