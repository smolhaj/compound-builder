# Long-run balance review on main (measurement only; no rule or number changed)

Measured 2026-12-23 on `origin/main` at 280d0b66 (save v160). Scripted bots, headless sim. Every recommendation in section 11 is a **proposal for the owner**; none is implemented. Tags: **(game)** a property of the rules, **(bot)** a property of the scripted player, **(harness)** a measurement issue. "±" is one binomial standard error in percentage points.

## 1. Read this first

1. **Hardcore is close to unwinnable for these bots.** Competent bots lose 54 percent of households in year 1 (68 of 127). Over 10 years the expert bot keeps 1 of 35 alive, the careful bot 0 of 11. The first wave comes around day 18 with about 15 raiders against a family of four; by wave 6 it is 25.
2. **Standard is where the earlier passes aimed it in year 1, but years 2 and 3 are the real killer.** Year-1 wipe is 14 to 18 percent. The expert bot then goes 88 percent alive at year 1, 53 at year 3, 50 at year 5, 29 at year 10.
3. **Cozy kills people, and says it does not.** 0 of 111 competent households wipe in year 1, but 6 of 33 expert games and 2 of 11 careful games are wiped by year 10, all with an empty pantry. The New Game screen says "nobody dies for good".
4. **Earlier one-year wipe rates were overstated by about a quarter** (section 2): the reports dropped games whose first era closed inside the year as "never hit". They were survivors.
5. **There is no runaway money.** Every game that passed $1M started rich (16 of 16 expert games are the Independent lifestyle) and spent down. The usual long-run state is the opposite: cash near $0.
6. **Food is the runaway resource.** More than half of living household-years hold over two years of food and a quarter to a third over five, yet Cozy households still starve in year 4 and later.
7. **Power is close to optional.** The expert bot built no generation in 103 games and no death was tagged to power.

## 2. A correction to the earlier one-year numbers (harness)

`scripts/balance.test.ts` took the end day from the *current* disaster's hit day. When a first era closes inside the year the next disaster replaces it, the difference turns negative, and the row was written with `endDay: 0`. The analyses then dropped `endDay 0` as "the disaster never came". In the stored raw data for the earlier review all 85 such games have post-hit cash readings and none is a wipe. Restoring them:

| data set, competent bots | as published | corrected |
|---|---|---|
| Standard, v127 and v129 (`SIM_REEVAL.md`) | 27/103 = 26.2% | 27/136 = 19.9% |
| Hardcore, v127 and v129 | 77/118 = 65.3% | 77/136 = 56.6% |

The harness now keeps the largest day seen. `STANDARD_LETHALITY.md` used the same 103 games, so its 14.6 percent (15 of 103) is also on the hard subset; over all 136 it would be about 11 percent if, as here, the dropped games do not wipe.

## 3. Method

| run | games | what |
|---|---|---|
| One year after the hit (`BALANCE`, indices 0 to 199, plus the rest of the earlier 323) | 432 | five bots, three difficulties, 11 regions, 31 disasters |
| Ten years, expert bot (`LONGREV`) | 103 | all regions x difficulties, 2 to 5 games a cell, with a 90-day money/food/power curve |
| Ten years, careful bot, same worlds | 33 | one game per region x difficulty |
| Raid matrix (`RAID_BALANCE=100`, layers on; and 30 with the best rehearsed order) | 198 cells x 100 and x 30 | farmhouse holdout |
| Soak, 5 years, invariants checked daily | 44 | 27 disaster kinds |
| `PLAYTEST=long`, Standard, 20 years instead of 40 | 8 seeds of 24 | homestead and prepper bots |

"Competent" is the average, careful and walled bots together. The expert bot fights or parleys; the careful bot hides from about 90 percent or more of waves.

**Limits.** The one-year set over-samples hard games (indices from 200 up exclude games whose era closed early), so the Standard figure is given both raw and reweighted. Region and disaster cells are small. Bots do not read warnings and do not buy oral rehydration salts, so sickness deaths are partly theirs. Not run: 20-year expert games, the full 24-seed 40-year playtest, 18 of 62 soak games, and the soak double-run determinism check.

## 4. Survival

### One year

| difficulty | bot | n | wiped | people lost | median wipe day |
|---|---|---|---|---|---|
| Cozy | competent | 111 | 0 | 1% | - |
| Cozy | passive / careless | 14 / 14 | 0 / 7% | 0 / 8% | 331 |
| Standard | average | 39 | 15 ± 6% | 20% | 310 |
| Standard | careful | 36 | 14 ± 6% | 16% | 169 |
| Standard | walled | 36 | 22 ± 7% | 20% | 314 |
| **Standard** | **competent** | **111** | **17 ± 4%** (reweighted 14 ± 3%) | 19% | 305 |
| Standard | passive / careless | 14 / 14 | 64% / 29% | 60% / 24% | 211 / 227 |
| Hardcore | average | 42 | 62 ± 7% | 57% | 158 |
| Hardcore | careful | 41 | 46 ± 8% | 52% | 188 |
| Hardcore | walled | 44 | 52 ± 8% | 50% | 198 |
| **Hardcore** | **competent** | **127** | **54 ± 4%** (reweighted 51 ± 4%) | 53% | 178 |
| Hardcore | passive / careless | 14 / 13 | 79% / 69% | 71% / 67% | 92 / 125 |

On the same game indices the v127 build wiped 27 of 111 Standard and 77 of 127 Hardcore. Paired: Standard 17 saved and 9 lost (1.6 standard errors, not firm); Hardcore 13 saved and 4 lost (2.2). Standard wipes land late: 0 by day 90, 4 by 180, 9 by 270, 19 by 365. Hardcore: 11, 35, 59, 68.

### Ten years (percent of households with an adult alive)

| difficulty | bot | n | y1 | y3 | y5 | y10 | Hamlet | Established | Founded |
|---|---|---|---|---|---|---|---|---|---|
| Cozy | expert | 33 | 100 | 100 | 91 ± 5 | 82 ± 7 | 8 | 11 | 0 |
| Cozy | careful | 11 | 100 | 100 | 91 ± 9 | 82 ± 12 | 0 | 1 | 0 |
| Standard | expert | 34 | 88 ± 6 | 53 ± 9 | 50 ± 9 | 29 ± 8 | 2 | 5 | 0 |
| Standard | careful | 11 | 91 ± 9 | 73 ± 13 | 73 ± 13 | 55 ± 15 | 0 | 3 | 0 |
| Hardcore | expert | 35 | 29 ± 8 | 14 ± 6 | 6 ± 4 | 3 ± 3 | 2 | 0 | 0 |
| Hardcore | careful | 11 | 18 ± 12 | 18 ± 12 | 18 ± 12 | 0 | 0 | 0 | 0 |

- Standard expert wipes by year: 4, 7, 5, 0, 1, 2, 2, 0, 1, 2. Twelve of 24 fall in years 2 and 3.
- No game reached Walled village. Founded needs 20 years, so 0 here is expected.
- On the 11 shared Standard worlds, hiding beat fighting at every checkpoint: 8 against 5 alive at year 3, 6 against 3 at year 10. That is only 11 pairs, but `EXPERT_BOT.md` found the same direction.
- 14 of 24 Standard wipes never passed six people; 9 of 10 survivors did. This is association, not proof: places that live longer also have longer to grow.
- `PLAYTEST=long`, Standard: 7 of 8 households were wiped inside 20 years; 3 reached Established first.

## 5. What kills them

| difficulty | deaths in wiped one-year competent games | deaths in wiped 10-year expert games |
|---|---|---|
| Cozy | none | 23 hunger, 4 taken |
| Standard | 29 illness, 16 raid, 7 wound, 2 cold, 1 unknown | 51 fight, 36 wounds, 26 sickness, 7 other, 6 hunger, 2 old age |
| Hardcore | 137 raid, 24 illness, 11 wild animal, 11 starvation, 9 wound, 1 unknown | 138 fight, 6 wounds, 3 thirst, 3 taken, 3 other, 1 old age, 1 sickness |

- **Standard, year 1: illness first, not raids.** Later it is the fight and its untreated wounds. Several two-person households end on "2 wounds" with $29k in the bank and over a year of food.
- **Hardcore: the fight, almost alone.** 11 wild-animal deaths in one year is also high for a side hazard.
- **Cozy: hunger only, year 4 on.** All 6 expert wipes had 0 days of food at the last reading, one of them with $75k in cash.

## 6. Raids

### In live games

| difficulty | wave | day (median) | crew | fought | held when fought | home casualties per fight |
|---|---|---|---|---|---|---|
| Cozy | 1 / 3 / 5 | 28 / 202 / 345 | 4.9 / 5.4 / 5.3 | 44 / 30 / 31% | 95 / 91 / 79% | 0.07 / 0.36 / 0.50 |
| Standard | 1 / 3 / 5 | 33 / 174 / 313 | 4.6 / 5.2 / 5.4 | 30 / 22 / 20% | 95 / 75 / 62% | 0.24 / 0.58 / 1.00 |
| Hardcore | 1 / 3 / 6 | 18 / 104 / 227 | 14.8 / 18.9 / 25.0 | 7 / 5 / 3% | 60 / 20 / 0% | 1.3 / 2.4 / 2.0 |

Casualties are death events in the battle. On Cozy and Standard the mercy rules turn many of them into grave wounds.

Per living household-year, expert bot:

| year after the hit | Cozy raids / held | Standard raids / held | Hardcore raids / held |
|---|---|---|---|
| 1 | 4.1 / 85% | 3.9 / 88% | 4.2 / 39% |
| 2 | 1.4 / 72% | 2.8 / 66% | 1.1 / 0% |
| 3 | 0.8 / 52% | 0.6 / 46% (crew 10) | 0.2 / 0% |
| 4 | 0.5 / 69% | 0.0 | 0.0 |
| 6 | 1.6 / 71% | 2.5 / 54% | few households |
| 9 | **3.1 / 49%** | 0.6 / 86% | none left |
| 10 | **2.9 / 46%** | 0.4 / 50% | none left |

- **Cozy crews are as big as Standard's or bigger in year 1.** The crew ceiling (`sim/crewCeiling.ts`) reads Standard only, so Cozy waves 1 to 4 average 5.5 heads against Standard's 5.1.
- **Cozy raids climb late.** Cozy has no yearly thinning (`thinOf` is 0) and carries the full wave count into the next era, while Standard thins and halves it. By years 9 and 10 Cozy sees five to eight times Standard's raids.

### Raid matrix (percent held / home casualties per fight, hold order, n = 100; standard error up to 5 points)

| site | Standard gang of 8 | Standard savage 10 | Standard late savage 18 | Hardcore gang of 8 | Hardcore late militia 14 | Hardcore late savage 18 |
|---|---|---|---|---|---|---|
| armed only | 32 / 1.5 | 0 / 2.5 | 0 / 2.6 | 15 / 2.1 | 0 / 1.9 | 0 / 2.5 |
| + chain link | 28 / 1.2 | 7 / 1.6 | 1 / 1.9 | 13 / 1.6 | 1 / 2.0 | 1 / 2.0 |
| + container wall | 57 / 0.9 | 23 / 1.4 | 4 / 1.9 | 40 / 1.3 | 9 / 1.9 | 7 / 1.9 |
| + container + tower (base) | 79 / 0.8 | 33 / 1.4 | 10 / 1.9 | 47 / 1.4 | 20 / 1.9 | 8 / 1.9 |
| base + 3 guards | 90 / 0.7 | 73 / 1.6 | 6 / 4.0 | 71 / 1.9 | **7 / 4.5** | **1 / 4.6** |
| base + second ring | 93 / 0.7 | 53 / 1.1 | 24 / 1.6 | 80 / 1.2 | 49 / 1.7 | 40 / 1.8 |
| all layers | 99 / 0.6 | 99 / 0.9 | 46 / 2.8 | 98 / 1.2 | 64 / 3.9 | 23 / 3.9 |

(Crew names are the Standard head count; Hardcore brings 1.3 times as many.)

- **Chain link does not change the hold rate** against an organized crew. It does cut casualties.
- **Three guards make the place *lose more* against late Hardcore crews**: 20 to 7 percent against the militia (2.7 standard errors), 8 to 1 against the savage crew. The same direction shows on Cozy (47 to 39, 17 to 9). "Every defensive element is monotone" does not hold here. The casualty count may include the guards themselves.
- **A second ring is the best single addition late**, beating guards, dogs and a second tower against crews of 14 and 18 on Standard and Hardcore.
- Giving the best rehearsed order instead of "hold" moves most Standard and Hardcore cells by less than the noise at n = 30.

## 7. Money, food and power curves

### Cash and food at the hit and after (one-year set, competent bots, medians)

| difficulty | cash after the land | day 90 | at the hit | hit +90 | hit +180 | food days at the hit / +180 |
|---|---|---|---|---|---|---|
| Cozy | $375k | $169k | $200k | $190k | $182k | 933 / 780 |
| Standard | $314k | $124k | $157k | $132k | $134k | 880 / 391 |
| Hardcore | $160k | $25k | $74k | $45k | $35k | 943 / 399 |

### Ten-year curve (expert bot, living households, 10th percentile / median / 90th)

| when | Cozy cash | Cozy food days | Standard cash | Standard food days |
|---|---|---|---|---|
| first 90 days | $4k / $27k / $350k | 362 / 928 / 1,780 | $0 / $33k / $330k | 255 / 710 / 1,607 |
| months 10 to 12 | $0 / $11k / $211k | 155 / 765 / 1,780 | $0 / $23k / $213k | 139 / 594 / 2,252 |
| year 3 | $0 / $7k / $172k | **8** / 883 / 1,926 | $0 / $25k / $143k | 126 / 1,195 / 4,516 |
| year 5 | $0 / **$2k** / $190k | 46 / 940 / 3,005 | $0 / $27k / $86k | 625 / 1,610 / 4,581 |
| year 7 | $0 / $8k / $423k | 80 / 540 / 3,261 | $1k / $43k / $118k | 540 / 2,344 / 5,225 |

- **The zero-cash trap (game and bot).** Expert Cozy households read $0 at 80 of 279 yearly checkpoints; 15 of 34 games sat there two years or more and 8 for five or more. Standard: 28 of 161. The bot spends to its reserve, but nothing after the collapse lifts it back.
- **Food is feast or famine.** 54 percent of Cozy and 65 percent of Standard household-years hold over two years of food; 24 and 35 percent hold over five. At the same time 11 percent of Cozy household-years hold under 30 days, against 1 percent on Standard.

### Power

| bot | own generation (median kWh a day) | draw | what happens when the grid is down |
|---|---|---|---|
| expert (103 games) | 0, no game built any | 6 to 11 | house goes dark: 46% of Cozy and 20% of Standard and Hardcore post-hit quarters read zero draw |
| careful, Cozy (11) | 5.5 to 7.9 | 6.4 | 15 to 29% of demand unmet |
| careful, Standard (11) | 0 to 10.8 | 6.2 to 6.4 | 1 to 15% unmet |

A house on no network is dark without being counted as short, so the sim's "shortage" figure reads 0 percent for the expert. No death was tagged to power, though the tally has no such tag and would not show an indirect link such as a dead well pump.

Water: 2 of 349 competent one-year games had a dry day.

## 8. Dead stretches

| measure | Cozy | Standard | Hardcore |
|---|---|---|---|
| Longest run with nothing building or on order, one year, median / 90th percentile days | 51 / 116 | 40 / 89 | 77 / 187 |
| Longest run with no card at all, 10 years, expert | 44 / 69 | 46 / 51 | 13 / 28 |
| Longest run with no card, no build and no order | 13 / 64 | 14 / 50 | 6 / 22 |
| Spells of 30 days or more like that, per year | 0.85 | 1.10 | 0 |
| Sampled days where "What to do now" has no button | 5.5% | 8.9% | 14.6% |

- The longest dead spell on Cozy and Standard typically sits around day 50 to 55 after the hit, between wave 1 and wave 2.
- Standard has almost no raid in years 4 and 5 (3 in 36 household-years), so the middle game goes quiet just after its deadliest stretch.
- Hardcore players lack a button more often than anyone. The likely reason is that there is no money or shop to act with; I did not trace it.

## 9. Snowballs

None found in money. Of the 16 expert games that passed $1M, all are the Independent lifestyle, the peak is at or near the start, the largest is $1.87M, and 14 of 16 ended under $450k. No game passed $5M. Population peaks at 22. The only quantity that grows without limit is stored food.

## 10. Regions, lifestyles, disasters, unwinnable starts

Observed against expected year-1 wipes (expected from each bot's own rate; Standard and Hardcore; both sets pooled) and year-5 survivors in the 10-year runs:

| region | Standard y1 wipes | Hardcore y1 wipes | observed vs expected | z | alive y5 Cozy | Standard | Hardcore |
|---|---|---|---|---|---|---|---|
| north_woods | 1/14 | 18/22 | 19 vs 15.0 | +1.5 | 4/4 | 3/4 | 0/4 |
| appalachia | 3/11 | 11/17 | 14 vs 11.5 | +1.1 | 4/4 | 1/4 | 1/5 |
| plains | 1/13 | 12/16 | 13 vs 11.4 | +0.7 | 3/4 | 3/4 | 0/4 |
| desert | 3/12 | 7/11 | 10 vs 8.6 | +0.7 | 3/4 | 4/4 | 0/4 |
| hill_country | 4/15 | 8/14 | 12 vs 10.8 | +0.5 | 4/4 | 1/4 | 2/4 |
| upper_midwest | 4/14 | 4/8 | 8 vs 7.2 | +0.4 | 4/4 | 1/4 | 1/4 |
| mountain_west | 2/17 | 10/15 | 12 vs 11.5 | +0.2 | 4/5 | 4/5 | 0/5 |
| new_england | 1/16 | 11/17 | 12 vs 12.6 | -0.2 | 4/4 | 4/4 | 0/4 |
| ozarks | 3/12 | 11/26 | 14 vs 16.8 | -1.0 | 3/4 | 3/4 | 0/4 |
| rust_belt | 2/15 | 4/13 | 6 vs 9.9 | -1.8 | 4/4 | 0/4 | 0/4 |
| pnw | 0/17 | 6/14 | 6 vs 10.8 | -2.0 | 4/4 | 1/4 | 0/4 |

**No region stands out.** With 11 regions, one at 2 standard errors is about what chance gives.

| lifestyle | Standard y1 wipes | Hardcore y1 wipes | median cash after the land (Standard / Hardcore) |
|---|---|---|---|
| Weekend | 11/43 = 26% | 40/61 = 66% | $176k / $64k |
| Full-time | 9/59 = 15% | 34/60 = 57% | $302k / $132k |
| Independent | 4/54 = 7% | 28/52 = 54% | $954k / $559k |

Money helps on Standard (31 ± 12 percent wiped with under $100k after the land, 13 ± 5 with over $400k) and much less on Hardcore (56 ± 7 against 42 ± 9).

**Disasters above expectation (Standard and Hardcore pooled):** the unknown event 14 of 19 against 8.4 expected (+2.8), civil war 9 of 10 against 5.4 (+2.6), EMP 6 of 9 against 3.4 (+2.0). **Below:** livestock plague 0 of 8 against 3.6 (-2.8), oil shock 2 of 14 against 5.1 (-2.0). With 31 kinds, two or three at this size are expected by chance, so these are leads. The unknown event has a mechanical reason: 3 to 10 days of warning, and law, grid, banks and medical care that never come back.

**Starts no bot survived:**

- **Hardcore weekend** starts: 3 of 21 alive at year 5.
- **Hardcore with under $20k at day 90:** 9 of 13 wiped in year 1 (expert).
- **Hardcore civil war:** 8 of 8 wiped in year 1.
- 15 of 35 Hardcore expert games were over by day 120, one of them with $586k in the bank, so money alone does not buy a way out.
- Standard has no such cell: even with under $20k at day 90, 5 of 7 lived the year.

A bot failing is not proof that a person must fail.

## 11. Proposals (owner decisions; nothing here is built)

| # | Proposal | Evidence | Size of the lever to test |
|---|---|---|---|
| P1 | **Hardcore's first waves.** Give it an opener like Standard's (`WAVE.OPEN`), or a crew ceiling for the first 90 to 180 days only. | 14.8 heads at day 18; 15 of 35 expert games over by day 120 | ceiling of 3 to 3.5 heads per fighter; target 35 to 40% wiped in year 1 |
| P2 | **Cozy: pick the promise or the rule.** Reword "nobody dies for good" to name starvation, or floor health in long hunger. | 8 of 44 Cozy games wiped by year 10, hunger | text only, or the health floor in `sim/starvation.ts` |
| P3 | **Cozy raids over time.** Apply the crew ceiling, the yearly thinning and the half era carry that Standard has. | Cozy crews 5.5 against 5.1; 3 raids a year in years 9 and 10 against 0.5 | `ceilingOn`, `thinOf`, `carriedWaves` to include Cozy |
| P4 | **Standard years 2 and 3.** Look at the gap after the once-only rescues are spent, before touching raid size. | 12 of 24 wipes; wounds and sickness 62 of 128 deaths | allow a second rescue after 12 months, or a visiting medic card when a wound festers |
| P5 | **A way back from $0.** A small, dependable post-collapse income (labor trade, a buyer for stored food). | 15 of 34 Cozy games at $0 for two years or more, next to years of surplus food | sell surplus over 365 days of food at a poor price |
| P6 | **Food overhang.** Let very old stores lose value, or cap how much counts, once P5 gives surplus a use. | over five years stored in 24 to 35% of household-years | spoilage on stores past three years |
| P7 | **Guards against a big late crew.** Find why three guards lower the hold rate before any tuning. | Hardcore 20 to 7% held; Cozy 47 to 39% | likely a bug hunt, not a number |
| P8 | **Chain link.** Say plainly that it slows and saves lives but does not hold a line, or give it a little more. | 32 against 28% held | text first |
| P9 | **Make power matter a little.** A visible cost to living dark. | 103 expert games with no generation, none punished | mood or spoilage, Standard and Hardcore |
| P10 | **The quiet around day 50 and in years 4 and 5.** Fill it with non-raid cards. | 1.1 dead spells of 30 days or more a year on Standard | no danger change |

Suggested order: P2 (text), P7 (possible bug), P1, P3, then P4. Each should be run one at a time on the same game indices.

## 12. Soundness

- Soak: 44 five-year games, 70,093 daily checks, 370 save round trips, **0 failures and 0 errors**. This shard order played Cozy and Standard only (`SOAK_FROM=0`, two seeds), so Hardcore was not soaked.
- One-year set: 432 games, 0 card bugs. Long runs: 0 exceptions.
- One long game (index 27, a Cozy hamlet of 22) stopped early at day 2,226 after the hit because a member had been "restless" for over 200 days and the harness counts that as stuck. The bot never calls a meeting, so this is probably **(bot)**. It is left out of the survival tables.

## 13. Reproduce

```
BALANCE=200 BALANCE_SHARD=$k/4 BALANCE_OUT=bal_$k.jsonl npx vitest run scripts/balance.test.ts          # then BALANCE_IDS=file for the rest
LONGREV=132 LONGREV_YEARS=10 LONGREV_STYLES=expert LONGREV_CURVE=1 LONGREV_SHARD=$k/4 LONGREV_OUT=long_$k.jsonl npx vitest run scripts/reviewSim.test.ts
RAID_BALANCE=100 RAID_LAYERS=1 RAID_DIFFS=standard RAID_BALANCE_OUT=raid.json npx vitest run scripts/raidBalance.test.ts   # RAID_POLICY=competent for the rehearsed order
SOAK=2 SOAK_YEARS=5 SOAK_DET=0 SOAK_SHARD=$k/4 SOAK_OUT=soak_$k.jsonl npx vitest run scripts/soak.test.ts
DIFF=standard PLAYTEST=long LONG_YEARS=20 SEEDS=42,51,44,58,46,55,48,60 npx vitest run scripts/playtest.test.ts -t 'eras for 40'
```

Harness changes (measurement only): `HARNESS_RESUME` and `HARNESS_UNTIL` play a sweep in short chunks (`scripts/harnessResume.ts`); `LONGREV_CURVE`, `LONGREV_IDS` and `RAID_DIFFS` are new; the end-day fix of section 2.
