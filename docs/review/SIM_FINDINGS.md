# Simulation review: quantitative findings

Measured on `origin/main` at 1e9c1c32 (2026-12-03), save v127-era code, with the existing bots (`scripts/playtest.test.ts` strategies plus the card bot `src/sim/fuzz/cardBot.ts`). Nothing in the game was changed. Charts-ready data: `docs/review/sim_data.json`; raw per-game records: `raw_balance.jsonl.gz`, `raw_long.jsonl.gz`, `raw_raid_matrix.json`. Reproduce with the commands in section 8.

> **Correction (2026-12-03, after publishing).** Section 3 (long games) and findings 1, 2 and the Established/Founded numbers are NOT reliable. `scripts/reviewSim.test.ts` measured days since the hit from `s.disaster.hitAt`, which is replaced when the first era closes about 400 days after the hit. After that the value went negative and froze: yearly checkpoints stopped and later wipes were recorded around year 1. The "63 / 20 / 20 / 20" survival curve and "119 of 127 wipes before year 4" are therefore likely artifacts. Still valid: section 2 (one year after the hit, the balance harness halts at the era change), the raid matrix (section 4), and the soak invariants. The fixed-harness re-measurement is `docs/review/SIM_REEVAL.md` (2026-12-03): one-year numbers reproduce bit for bit on the current main; the long-game curve is re-measured there and in `EXPERT_BOT.md`.

**Read this first.** Every number is "a scripted bot played the game", not "a person did". The bots are blunt: they hide in 66% (Cozy) to 94% (Hardcore) of raid waves, almost never stay beyond a homestead, and answer cards by a fixed policy. Where a result is more likely the bot than the game I say so ("bot" vs "game" tags below). Standard errors are binomial, `sqrt(p(1-p)/n)`.

## 1. Headline numbers

| measure | result |
|---|---|
| one-year games run (balance harness, 11 regions, 3 difficulties, 5 bot styles, 31 disasters) | 684 played; **538 reached the disaster inside the window** (21% never did: hit more than 5 years out) |
| long games (10 or 20 years after the hit) | 180 (132 at 10 y, 48 at 20 y), 359 game-years after the hit |
| soak (invariants every day, save round trips) | 62 games, 31 disaster kinds, 5 y each, **95,716 invariant checks, 0 failures, 0 errors** |
| raid matrix (synthetic farmhouse, 40 raids per cell) | 3 difficulties x 12 defense layouts x 6 crews = 216 cells |
| wipe within a year of the hit, **competent bots** (average, careful, walled) | Cozy **0%** (n=102), Standard **26.2% ± 4.3** (n=103), Hardcore **65.3% ± 4.4** (n=118) |
| survival to year 1 / 3 / 5 / 10 after the hit, all four live styles | Cozy 98 / 78 / 72 / 63%; Standard 63 / 20 / 20 / 20%; Hardcore 37 / 7 / 5 / 5% (n=60 per difficulty at year 1 to 10) |
| reached Established (12 years on the land and self-fed) | 12% of all 10-year games; 5 of the 10 games still alive at year 12 |
| reached Founded (20 years, two generations) | **0 of 10** games alive at year 20 |
| decision load | median 39 gate cards, 244 weekly asks, 11 seasonal cards, 1.8 famine cards and 1.2 small-family cards per game year |
| sim cost | about 12 s median per balance game (one year after the hit plus peace years), 19 s per long-game year under 4-way load (p90 75 s) |

## 2. One year after the hit (balance harness, only games where the disaster arrived)

| difficulty | style | n | wipe % (± SE) | people lost % | median wipe day | raided % | first raid (day, median) | hungry days (mean) | food days at hit (median) | cash at +1 y (median $) |
|---|---|---|---|---|---|---|---|---|---|---|
| cozy | average | 37 | 0.0 ± 0.0 | 0.6 | - | 62.2 | 94 | 19.8 | 658 | 46,668 |
| cozy | careful | 32 | 0.0 ± 0.0 | 0.7 | - | 81.2 | 28.0 | 2.4 | 1344.5 | 44,445 |
| cozy | careless | 34 | 14.7 ± 6.1 | 16.3 | 297 | 5.9 | 163.0 | 198.1 | 56.0 | 750,655 |
| cozy | passive | 29 | 0.0 ± 0.0 | 0.0 | - | 24.1 | 270 | 216.9 | 51.0 | 1,202,465 |
| cozy | walled | 33 | 0.0 ± 0.0 | 2.0 | - | 93.9 | 33 | 0 | 1149 | 19,256 |
| hardcore | average | 39 | 74.4 ± 7.0 | 68.2 | 143 | 46.2 | 109.0 | 7.8 | 463 | 50,080 |
| hardcore | careful | 36 | 52.8 ± 8.3 | 55.9 | 197 | 52.8 | 149 | 2.3 | 1210 | -1 |
| hardcore | careless | 39 | 79.5 ± 6.5 | 59.9 | 131 | 23.1 | 191 | 38.6 | 45 | 499,909 |
| hardcore | passive | 39 | 92.3 ± 4.3 | 91.2 | 117.5 | 20.5 | 50.0 | 44.1 | 54.5 | -2 |
| hardcore | walled | 43 | 67.4 ± 7.1 | 61.7 | 214 | 90.7 | 133 | 2.2 | 1062.5 | 0 |
| standard | average | 37 | 29.7 ± 7.5 | 40.3 | 267 | 64.9 | 116.0 | 12.3 | 792 | 14,346 |
| standard | careful | 31 | 22.6 ± 7.5 | 21.9 | 255 | 80.6 | 80 | 2.9 | 1323.5 | 90,556 |
| standard | careless | 36 | 66.7 ± 7.9 | 47.4 | 137.0 | 11.1 | 178.5 | 44.6 | 44.5 | 336,330 |
| standard | passive | 38 | 94.7 ± 3.6 | 92.2 | 133.0 | 7.9 | 131 | 53.9 | 51 | 472,877 |
| standard | walled | 35 | 25.7 ± 7.4 | 29.4 | 227 | 88.6 | 67 | 4.2 | 986 | 963,594 |

Cells hold 29 to 46 games (about 540 games, after dropping the 21% that never reached the disaster); the 40-per-cell target was met on the unfiltered 684 but not after filtering. A wipe means every adult dead (children are fostered, so the roster reads 0). Every game that ended with 1 or more living people was not a wipe; every wipe ended with 0 (232 of 232 Standard and Hardcore wipes).

Wipe causes (deaths, all competent cells, one year): killed in a fight, then hunger, wounds, "other" (see finding 10). Hunger is almost entirely the careless and passive bots (mean 38 to 217 hungry days a year against 0 to 12 for the others; food at the hit 45 to 56 days against 460 to 1,340).

### Spread by region, lifestyle and disaster (competent bots, Standard and Hardcore; small cells, treat as direction only)

| region | Standard wipe % (n) | Hardcore wipe % (n) |
|---|---|---|
| appalachia | 28.6 (7) | 63.6 (11) |
| desert | 12.5 (8) | 57.1 (7) |
| hill_country | 20.0 (10) | 70.0 (10) |
| mountain_west | 33.3 (9) | 70.0 (10) |
| new_england | 27.3 (11) | 70.0 (10) |
| north_woods | 33.3 (9) | 88.9 (18) |
| ozarks | 37.5 (8) | 52.4 (21) |
| plains | 33.3 (9) | 75.0 (12) |
| pnw | 8.3 (12) | 55.6 (9) |
| rust_belt | 30.0 (10) | 42.9 (7) |
| upper_midwest | 30.0 (10) | 33.3 (3) |

| lifestyle | wipe % (n), Standard + Hardcore, competent |
|---|---|
| fulltime | 45.0 ± 5.6 (80) |
| independent | 38.2 ± 5.6 (76) |
| weekend | 60.0 ± 6.1 (65) |

Disaster kinds with n of 5 or more, worst first: unknown 75.0% (n=16), asteroid 66.7% (n=6), civil_war 66.7% (n=6), emp 66.7% (n=9), grid_down 66.7% (n=6), cult_takeover 60.0% (n=10), mass_exodus 60.0% (n=5), solar_flare 60.0% (n=5), ash_winter 58.3% (n=12), nuclear 57.1% (n=7), oil_shock 57.1% (n=7). Zero wipes: livestock_plague (n=6), pandemic (n=6). cyberattack, mega_quake and wildfire never reached the harness window for a competent non-Cozy game.

## 3. Long games (years 1 to 20)

Survival is the share of games with at least one adult alive that many years after the hit (n shown; year 20 has only 4 games per cell).

| difficulty | style | n | y1 | y3 | y5 | y10 | median wipe year | reached Established % |
|---|---|---|---|---|---|---|---|---|
| cozy | average | 15 | 100 | 100 | 87 | 80 | 5.0 | 20.0 |
| cozy | careful | 15 | 100 | 93 | 93 | 67 | 7.7 | 53.3 |
| cozy | careless | 15 | 93 | 53 | 40 | 40 | 1.6 | 0.0 |
| cozy | walled | 15 | 100 | 67 | 67 | 67 | 2.6 | 20.0 |
| hardcore | average | 15 | 40 | 13 | 13 | 13 | 0.7 | 13.3 |
| hardcore | careful | 15 | 60 | 0 | 0 | 0 | 1.0 | 6.7 |
| hardcore | careless | 15 | 13 | 0 | 0 | 0 | 0.4 | 0.0 |
| hardcore | walled | 15 | 33 | 13 | 7 | 7 | 0.7 | 6.7 |
| standard | average | 15 | 60 | 13 | 13 | 13 | 1.2 | 20.0 |
| standard | careful | 15 | 87 | 27 | 27 | 27 | 1.2 | 13.3 |
| standard | careless | 15 | 27 | 7 | 7 | 7 | 0.4 | 0.0 |
| standard | walled | 15 | 80 | 33 | 33 | 33 | 1.1 | 26.7 |

Shape: the danger is years 1 to 3. Of 127 wipes in 180 long games, 119 came before year 4; past year 5 a household that is still alive rarely dies (Standard: 20% at year 3, 20% at year 10). Cozy is the only difficulty that carries a household through a decade for more than half the games, and even there the **careless** bot (no stockpile) is down to 40% by year 5, from hunger.

Cause of death over all 180 long games: hunger 266, killed in a fight 139, other 69, wounds 32, cold 23, thirst 16, taken 12, old age 3, sickness 1.

## 4. Raids, walls, food, stage

**Bot stance (bot).** Share of raid waves the bot answers with "hide": Cozy 66.0%, Standard 79.7%, Hardcore 94.4%. Real fights are the minority, so live-game wall effects are thin. Time to first raid (median day after the hit, competent bots): Cozy 28 to 94, Standard 67 to 116, Hardcore 109 to 149; 46 to 94% of competent games were raided inside a year.

**Raid outcomes by defense (synthetic matrix, `scripts/raidBalance.test.ts`, RAID_BALANCE=40 RAID_LAYERS=1, four-person armed family, 40 raids per cell). "Held" = repelled or fled. Overrun % and mean home dead per raid:**

| layout | Cozy gang8 held / overrun | Standard gang8 | Standard savage10 | Standard late-militia14 | Hardcore gang8 | Hardcore savage10 | Hardcore late-militia14 |
|---|---|---|---|---|---|---|---|
| bare | 0% / 100% / 1.9 | 0% / 100% / 2.1 | 0% / 100% / 2.8 | 0% / 100% / 1.77 | 0% / 100% / 2.38 | 0% / 100% / 2.38 | 0% / 100% / 1.77 |
| armed | 52% / 38% / 0.95 | 40% / 55% / 1.35 | 0% / 92% / 2.65 | 0% / 100% / 1.88 | 22% / 78% / 1.9 | 0% / 100% / 2.65 | 0% / 100% / 1.93 |
| armed+chainlink | 65% / 18% / 0.5 | 30% / 45% / 1.18 | 5% / 70% / 1.73 | 0% / 98% / 1.98 | 10% / 80% / 1.57 | 0% / 82% / 1.88 | 0% / 100% / 1.98 |
| armed+container | 72% / 12% / 0.38 | 52% / 30% / 1.05 | 15% / 62% / 1.52 | 8% / 90% / 1.68 | 32% / 52% / 1.32 | 18% / 75% / 1.7 | 10% / 90% / 1.9 |
| armed+container+tower | 82% / 10% / 0.3 | 82% / 12% / 0.68 | 38% / 55% / 1.38 | 15% / 85% / 1.8 | 52% / 45% / 1.32 | 12% / 85% / 1.77 | 20% / 80% / 1.9 |
| base+tower2 | 98% / 0% / 0.07 | 88% / 5% / 0.5 | 52% / 28% / 1.12 | 30% / 70% / 1.43 | 65% / 30% / 0.9 | 35% / 58% / 1.57 | 20% / 80% / 1.7 |
| base+dogs | 88% / 8% / 0.3 | 85% / 12% / 0.75 | 52% / 40% / 1.07 | 42% / 58% / 1.65 | 62% / 35% / 1.18 | 22% / 72% / 1.65 | 22% / 78% / 1.98 |
| base+guards3 | 98% / 0% / 0.17 | 90% / 0% / 0.6 | 70% / 15% / 1.75 | 28% / 48% / 3.4 | 78% / 15% / 1.7 | 30% / 50% / 3.73 | 10% / 85% / 4.33 |
| base+ring2 | 98% / 2% / 0.23 | 92% / 8% / 0.65 | 52% / 48% / 1.2 | 55% / 45% / 1.55 | 85% / 15% / 1.12 | 35% / 65% / 1.52 | 55% / 45% / 1.7 |
| layered(all) | 100% / 0% / 0.05 | 98% / 2% / 0.7 | 100% / 0% / 0.88 | 82% / 18% / 2.23 | 100% / 0% / 1.07 | 88% / 10% / 2.58 | 55% / 45% / 3.92 |

Reading: no wall means 100% overrun at every difficulty; arms alone hold 40% of a Standard gang8; a container wall plus a tower holds 83%; only the full layered layout (two rings, tower, dogs, three guards) holds late 14-head militias at Standard (82%) and still loses to 18-head savages half the time. Hired guards raise "home dead" (3.4 to 4.7 a raid in late waves) because they stand in front; that is a count of people killed, not a worse defense.

**Raids by wall tier in live 20-year games** (bot-built runs, thin): 22 raids with no finished run killed 1.68 home people each (6 overrun, 5 breached, 11 fled); 18 raids behind a wrought-iron run killed 0 (14 repelled); 33 behind barbed iron killed 0 (31 fled); 17 with only a water pipe laid (not a wall) killed 4.82 each. Raids at the compound stage killed 3.9 home people each (n=28) against 0.66 at homestead (n=488), but compound games also have more people and more guards, so that is confounded.

**Food at the hit (days of food, median):** careless 45 to 56, passive 51 to 54, careful 1,210 to 1,340, walled 990 to 1,150, average 460 to 790. Hunger killed 266 of 560 deaths in the long games; the careless and passive bots account for nearly all of it (hungry days a year, median: careless 94, the rest 0). Famine cards: 746 shown, 571 levers pulled. `starvation.test.ts` and `stageAttention.test.ts` pass (26 tests in the four files I ran).

**Stage threat check.** Bot games spent 358 of 432 game-years at Homestead, 70 at Compound, 3.7 at Hamlet and **none** at Walled village or Small town. `stageAttention` multiplies crew by at most 1.12 (walled village) and 1.25 (small town) at Standard, so the code says the effect is small, and the bots never test it. Median crew size is 5 at both homestead and compound.

## 5. Economy, cards, goals, governance

- **Cash.** Median cash of surviving games, Cozy: $460k at day 0, $146k at day 365, $69k one year after the hit; Standard $377k to $87k; Hardcore $224k to $25k, and $0 or less at +1 year for the careful and walled Hardcore bots (they spend to zero). **Idle cash** (bot): careless Cozy ends the year at a median $751k, passive Cozy $1.2M; 22.6% of surviving long games end above $250k.
- **Trade:** 92% of long games sold something; median $8.3k a game year in standing-order sales, $2.36M total; 730 standing routes were dropped (three no-shows or shortfalls), so bots over-commit.
- **Decision cards a game year (median):** 39 gate cards (raids, visitors, encounters), 244 weekly asks (answered or lapsed), 11 seasonal cards, 1.8 famine, 1.2 small-family, 0 threat chains. A human faces these one at a time; the bot answers each by policy, so this is exposure, not minutes.
- **Goals.** Established is counted from game start (`founded.ts`: `dayIndex / 365 >= 12`), not from the hit, so a long peace shortens the post-hit wait. 12% of all 10-year games and 5 of the 10 games alive at year 12 reached it; 0 of 10 alive at year 20 reached Founded.
- **Governance and factions: no activity.** In 180 long games: 0 meetings aired, 0 talks, 2 games with a form set, tension median 0, 0 restless, 0 departures. The system needs a hamlet-sized place; the bots reach hamlet in 3.7 game-years total.
- **Stuck states and invariants.** 0 stuck cards, 0 gate stuck, 0 NaN or negative stocks, soak 0 failures in 95,716 checks. Two card-invariant notes: "money jumped $127,205" (day 7143) and "$135,508" (day 1128), unexplained (a big sale, bequest or loan would do it).

## 6. The 10 strongest findings

1. **Standard is lethal in years 1 to 3 and safe after.** Survival 63% at year 1, 20% at year 3, 20% at year 10 (60 games per point, SE about 5 points). Hardcore 37 / 7 / 5%. The long game (Established, Founded, generations, governance, eras) is reached by a small minority, so most of the late content is never seen. (Game, with a bot caveat: 26% wipes with the competent bots in year one.)
2. **Founded was never reached; Established 12%.** 0 of 10 games alive at year 20; 5 of 10 alive at year 12 got Established. Even a perfect bot cannot see the end-game of the design at Standard. (Game.)
3. **Raids on a four-person household decide the game, and defense stance is the bot's weak spot.** Bots hide in 80% (Standard) to 94% (Hardcore) of waves. The matrix says a fought-for layered defense holds 82 to 100% at Standard where arms alone hold 0 to 45%. The wall ladder works as designed; the bots do not use it. (Bot first, then game: nothing in the data shows hide is wrong.)
4. **Hardcore is not Standard with a bigger crew: it is unwinnable for passive and careless play** (92% and 80% wipes) **and 65% for the competent bots** at a median wipe day of 143 to 214. Standard careful/walled bots lose 23 to 26%. The order Cozy < Standard < Hardcore holds in every style. (Game.)
5. **Weekend lifestyle is 60% wipes, independent 38%, full time 45%** (competent, Standard and Hardcore; n 65 to 80). A 22-point lifestyle spread on the same bots. (Game or bot; the bot may not handle the commute.)
6. **Region spread is wide at Hardcore:** north_woods 89% (n=18) against rust_belt 43% (n=7) and upper_midwest 33% (n=3); at Standard pnw 8% (n=12) against ozarks 38% (n=8). Small cells, but north_woods at Hardcore is the clearest outlier. (Game.)
7. **Disaster spread is wider than region:** "unknown" 75% (n=16), EMP, asteroid, civil war, grid down 67%, down to pandemic, livestock plague and reactor meltdown at 0% (n=3 to 6). (Game.)
8. **Hunger is a bot problem, not a game problem.** Hunger kills 266 of 560 long-game people, nearly all with the stockpile-free bots (45 to 56 food days at the hit, 94 hungry days a year); careful and walled bots have 1,000+ food days and 0 hungry days. Cozy careless still wipes 15% of the time. The famine and survival cards fire (746, 571 levers) and work for the bots that read them. (Bot.)
9. **Governance and the stage-threat ladder are unexercised.** No meeting, tension or restless person in 180 games; 83% of game-years at Homestead; Walled village and Small town never seen. The code is tested by unit tests, never by play. (Bot or game: the bots do not grow a hamlet; whether a human does within 20 years is unmeasured.)
10. **Harness blind spots worth fixing:** 21% of harness games never get hit inside the window (comparing cells is fine, absolute rates are not); 69 deaths are tagged "other" (probably hide-stance raid deaths, because the tally only calls a death "killed in a fight" when a battle was played); Established counts from game start. No crash, NaN, stuck card or invariant failure in 926 games (soak 62, long 180, one-year 684).

## 7. What I could not measure

- Real player behavior: reading cards, stance choices, building choices, how a person defends. Hide-stance outcomes (loot lost, hostages) were not recorded.
- Year 20 and Founded properly: only 48 twenty-year games, 10 alive at year 20, 4 per cell.
- Stage threat above Compound, and governance: the bots never reach hamlet size.
- Live raid outcomes by wall tier at any depth: 10-year games had a broken wall-tier probe (fixed for the 20-year games); the synthetic matrix is the evidence for walls.
- Region and disaster effects with confidence: 3 to 24 games per region-difficulty cell, 3 to 16 per disaster.
- Frame rate, memory and perf budget (no browser run); fun, readability, UI load.
- The standard `PLAYTEST=1` table and `PLAYTEST=long` file were not re-run; `reviewSim.test.ts` is a leaner version of them with yearly checkpoints. `fk_harness` and `simBench` not run. Sim cost was measured under heavy load (4 workers plus another job on the machine), so milliseconds are an upper bound.

## 8. Reproduce

```
BALANCE=900 BALANCE_SHARD=k/4 BALANCE_OUT=b$k.jsonl npx vitest run scripts/balance.test.ts     # stopped at 684 games
LONGREV=132 LONGREV_YEARS=10 LONGREV_SHARD=k/4 LONGREV_OUT=long10_$k.jsonl npx vitest run scripts/reviewSim.test.ts
LONGREV=48 LONGREV_FROM=1000 LONGREV_YEARS=20 ...                                              # 20-year set
RAID_BALANCE=40 RAID_LAYERS=1 RAID_BALANCE_OUT=raid.json npx vitest run scripts/raidBalance.test.ts
SOAK=2 SOAK_YEARS=5 SOAK_DET=0 SOAK_SHARD=k/4 SOAK_OUT=soak$k.jsonl npx vitest run scripts/soak.test.ts
python3 scripts/reviewSimAnalyze.py <dir with the jsonl files> docs/review/sim_data.json
```
New files: `scripts/reviewSim.test.ts` (off unless `LONGREV` is set) and `scripts/reviewSimAnalyze.py`. No game code changed.
