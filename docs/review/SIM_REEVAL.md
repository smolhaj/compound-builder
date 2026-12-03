# Simulation re-evaluation on current main (fixed long-game harness; no game code changed)

Measured 2026-12-03 on `origin/main` at 527c9404 (save v129), after the first-month flow, overlay/UI, impact-day lighting and hydro changes, and compared with the baseline in `docs/review/SIM_FINDINGS.md` (measured at 1e9c1c32, save v127). The bots are the same scripted bots; nothing in the game was changed (the harness got one input option, see section 8). Raw per-game records: `docs/review/sim_reeval_data/raw_{bal,long,soak}.jsonl.gz`; numbers: `docs/review/sim_reeval.json`. Tags: **(bot)** a property of the scripted player, **(game)** a property of the rules, **(harness)** a measurement issue. Standard errors are binomial, sqrt(p(1-p)/n).

## 1. Read this first

- **The one-year numbers did not move at all.** All 408 competent-bot games (average, careful, walled) were replayed on exactly the baseline's game indices; **every record is identical to the baseline** (same endings, causes, cash, waves, first raids, hitAt; only wall-clock `ms` differs). Standard wipe 26.2 ± 4.3 percent (n=103), Hardcore 65.3 ± 4.4 (n=118), Cozy 0 (n=102): delta 0.0 in every cell. The 11 commits since the baseline (first-month flow, nag snooze, house ETA, calm start chips, one-card-at-a-time, lighting, hydro LED) are UI and guidance changes that do not alter what these bots do or what happens to them in year one. It also shows the sim is deterministic across a rebuild. (game, measured)
- **Soak is clean: 62 games, 31 disaster kinds, 5 years each, 95,716 invariant checks, 0 failures, 0 errors, 511 save round trips** on SAVE_VERSION 129; identical counts to the baseline run. (game, measured)
- **Fixed-harness long games (old `average` bot, 40 games each, 10 years):** Cozy survival **100 / 98 / 93 / 83** percent at year 1 / 3 / 5 / 10; Standard **75 / 53 / 50 / 23** (SE 3 to 8 points). Established 20% (Cozy) and 5% (Standard); Founded 0 of 80. The retracted curve (Standard 63 / 20 / 20 / 20) was wrong in the direction of too many early wipes. (bot and game)
- **The y5-to-y10 collapse in `EXPERT_BOT.md` (Standard 55 to 14 percent) is mostly an analyzer bug**, now fixed and re-derived from the raw data: the y10 denominator silently dropped 9 to 11 of 13 to 15 survivors per bot. Corrected Standard y10 is 38 / 32 / 32 percent (careful / expert / walled) against y5 of 55 / 52 / 52. A real attrition of about 20 points between y5 and y10 remains (section 5). (harness, with evidence)

## 2. What changed since the baseline

Eleven commits between 1e9c1c32 and 527c9404 (`git log 1e9c1c32..HEAD`): play-review docs and fixes, UI polish 2, "a calmer first month" (house ETA, nag snooze, Fix the basics, one Operational count; save v129), test updates, the expert bot and harness fix, impact-day lighting and the hydro LED. The `src/sim` diff is 35 files, 855 insertions: guidance, nag snooze, stalls text and the "came with the land" repair filter, calm-start chip tones, `homeEta`, `landCash`, `whatToDo`, parley card text, invariants, and the save v129 migration. None of it changes bot-visible rules in a way the replay can see: the 408 one-year records match the baseline exactly (a field-by-field comparison of all keys except `ms`). **So the answer to "did the first-month and UI changes alter survival" is: not for these bots and these seeds, to the last recorded number.** What it cannot tell: whether a human reads and uses the new nags and the calm start differently (that is the play-review question, not a sim one). The one-year games also ran faster per game (median 9.2 s against 12.9 s), but the machine load differs, so that is noise, not a change.

## 3. One year after the hit (same indices as the baseline)

408 games (the baseline's competent-bot indices), 323 of which reached the disaster inside the window (the same 323 as the baseline: `hitAt` is identical for every index). Games that never reach the hit are dropped, as in the baseline. "paired" compares the same game index in both runs: the discordant counts are 0 in every cell.

| difficulty | bot | n (hit) | wipe % now (± SE) | wipe % baseline (± SE) | delta (± SE) | paired: new-only / base-only wipes | people lost % | median wipe day | raided % | first raid (day) | hungry days (mean) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| cozy | average | 37 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0 / 0 (of 37) | 0.6 | - | 62.2 | 94 | 19.8 |
| cozy | careful | 32 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0 / 0 (of 32) | 0.7 | - | 81.2 | 28.0 | 2.4 |
| cozy | walled | 33 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0 / 0 (of 33) | 2.0 | - | 93.9 | 33 | 0 |
| cozy | ALL competent | 102 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.0 ± 0.0 | 0 / 0 (of 102) | 1.1 | - | 78.4 | 43.5 | 7.9 |
| standard | average | 37 | 29.7 ± 7.5 | 29.7 ± 7.5 | 0.0 ± 10.6 | 0 / 0 (of 37) | 40.3 | 267 | 64.9 | 116.0 | 12.3 |
| standard | careful | 31 | 22.6 ± 7.5 | 22.6 ± 7.5 | 0.0 ± 10.6 | 0 / 0 (of 31) | 21.9 | 255 | 80.6 | 80 | 2.9 |
| standard | walled | 35 | 25.7 ± 7.4 | 25.7 ± 7.4 | 0.0 ± 10.5 | 0 / 0 (of 35) | 29.4 | 227 | 88.6 | 67 | 4.2 |
| standard | ALL competent | 103 | 26.2 ± 4.3 | 26.2 ± 4.3 | 0.0 ± 6.1 | 0 / 0 (of 103) | 31.0 | 250 | 77.7 | 78.0 | 6.7 |
| hardcore | average | 39 | 74.4 ± 7.0 | 74.4 ± 7.0 | 0.0 ± 9.9 | 0 / 0 (of 39) | 68.2 | 143 | 46.2 | 109.0 | 7.8 |
| hardcore | careful | 36 | 52.8 ± 8.3 | 52.8 ± 8.3 | 0.0 ± 11.7 | 0 / 0 (of 36) | 55.9 | 197 | 52.8 | 149 | 2.3 |
| hardcore | walled | 43 | 67.4 ± 7.1 | 67.4 ± 7.1 | 0.0 ± 10.0 | 0 / 0 (of 43) | 61.7 | 214 | 90.7 | 133 | 2.2 |
| hardcore | ALL competent | 118 | 65.3 ± 4.4 | 65.3 ± 4.4 | 0.0 ± 6.2 | 0 / 0 (of 118) | 61.8 | 188 | 64.4 | 133.5 | 4.1 |

Cell sizes are 31 to 43 hit games per difficulty-style cell (the 30-per-cell target is met). Hardcore is where the three bots differ most (careful 52.8, walled 67.4, average 74.4); within Standard the three are within one SE.

Same-seed reproduction, by the numbers that were not in the headline table, also matches: waves by stance (Cozy 45.6% hide of 421 waves, Standard 72.7% of 572, Hardcore 93.3% of 631), home dead per wave about 0.1, deaths in competent games (Standard: 61 killed in a fight, 24 wounds, 18 hunger, 14 other, 8 cold, 4 thirst, 1 taken; Hardcore: 144 killed in a fight, 64 other, 23 hunger, 15 taken, 13 wounds, 5 cold, 1 sickness), lifestyle wipe rates (Standard + Hardcore competent: fulltime 45.0, independent 38.2, weekend 60.0), 0 card bugs. The baseline's finding list for the one-year view therefore stands unchanged: Standard is lethal for a thinly defended household in year 1, Hardcore even more, weekend lifestyle worst, hide dominates the bot's stance (bot).

## 4. Long games with the fixed harness (old `average` bot, 10 years after the hit)

Games j = 0..119 of `scripts/reviewSim.test.ts` with `LONGREV_STYLES=average` and Cozy and Standard only (40 per difficulty; the region, lifestyle, disaster and peace come from j). Survival at year N is the share of games with an adult alive N years after the first hit; a survivor whose run ended within 60 days of the 10-year horizon counts as alive at year 10 (section 5). Established is counted from game start (`founded.ts`), so a late hit shortens the wait.

| difficulty | n | y1 | y3 | y5 | y10 | wiped | median wipe year | wipes after day 400 | Established | Founded | peak people (median) | max stage |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cozy | 40 | 100.0 ± 0.0 (40/40) | 97.5 ± 2.5 (39/40) | 92.5 ± 4.2 (37/40) | 82.5 ± 6.0 (33/40) | 7 | 5.3 | 7 | 20.0 ± 6.3 (8) | 0 | 6.0 | homestead 34, compound 6 |
| standard | 40 | 75.0 ± 6.8 (30/40) | 52.5 ± 7.9 (21/40) | 50.0 ± 7.9 (20/40) | 22.5 ± 6.6 (9/40) | 31 | 1.6 | 21 | 5.0 ± 3.4 (2) | 0 | 5.0 | homestead 35, compound 5 |

Wipes by year after the hit (all wiped games; a wipe here means every adult dead):

| difficulty | wipes in year after the hit: 0-1 | 1-2 | 2-3 | 3-4 | 4-5 | 5-6 | 6-7 | 7-8 | 8-9 | 9-10 |
|---|---|---|---|---|---|---|---|---|---|---|
| cozy | 0 | 0 | 1 | 1 | 1 | 1 | 1 | 0 | 1 | 1 |
| standard | 10 | 8 | 1 | 1 | 0 | 3 | 3 | 3 | 2 | 0 |

Causes of death over all 40 games (counts of people): Cozy 52 hunger, 4 other, 4 taken, 2 old age; Standard 42 killed in a fight, 30 hunger, 19 cold, 9 other, 9 wounds, 1 sickness, 1 old age. Wave stance: Cozy hide 393 / parley 53, Standard hide 260 / parley 19: this bot almost never fights, so the wall ladder is barely exercised in live games. Raids a game: Cozy 2.0, Standard 1.3 played battles. Governance: 0 games aired a meeting (nobody reached hamlet size; best stage Compound in 11 of 80 games). Median sim cost 34 s (Cozy) and 19 s (Standard) per 10-year game. 0 errors, 0 card bugs, 0 stuck states.

**Comparison with the baseline.** The baseline's long numbers came from the clock-bug harness and cannot be compared (the baseline Cozy average cell, n=15, read 100/100/87/80 against the corrected 100.0 / 97.5 / 92.5 / 82.5 at n=40; its Standard average cell read 60/13/13/13 against the corrected 75.0 / 52.5 / 50.0 / 22.5). The one-year Standard average wipe was 29.7 ± 7.5 percent, i.e. year-1 survival of about 70, which the fixed y1 of 75 ± 7 agrees with. Paired expert-bot data (`EXPERT_BOT.md`, corrected) gives the same shape for the other three bots on different worlds: Standard 78 to 82 / 52 to 57 / 52 to 55 / 32 to 38.

**Late deaths (Standard, wipes in years 5 to 9; 11 games)** are not a harness artifact. Examples from the raw rows: j=1 (mountain_west, wildfire) a four-person household with 3,068 days of food and $330k cash dies of cold (5 cold deaths) in year 7.8 after one raid in the whole run; j=40 (north_woods, reactor meltdown) eight deaths of cold at a compound of 9, no raids; j=25 (desert, cyberattack) a household with $1.4M in the bank loses three people in two raids; j=49, j=85 and j=91 are households whose roster jumps from 4 to 6 in the last year before the wipe (newcomers arrive and the food days fall 5 to 30 times: 1,563 to 168, 3,120 to 303, 5,232 to 200). Whether the cold deaths are a heating lapse the bot does not manage over a decade (bot: the `average` strategy only keeps 12 firewood on the shelf) or a gap in the heating warnings (game) was not traced; treat it as a lead.

## 5. The y5 to y10 drop in `EXPERT_BOT.md`: harness or game

`EXPERT_BOT.md` showed Standard survival 82 / 57 / 55 / **14** (careful), 78 / 52 / 52 / **13** (expert), 80 / 52 / 52 / **13** (walled): a 41 point fall between year 5 and year 10 after almost no change from year 3 to year 5. Finding: **most of that fall was the analyzer, not the game.**

Evidence:

1. In `scripts/expertBotAnalyze.py`, `alive_at(r, y)` returned `None` (game dropped from the denominator) for a game with no wipe and `daysPlayed < 365 * y - 2`. A 10-year game stops when its loop day reaches the first hit's day plus 3650, but `daysPlayed` is measured as the clock time since the hit, which is 0 to 39 days short of 3650 at the last day hook. For y=10 the cut was 3648, so any survivor that ended below it was **removed from the y10 denominator while wipes were kept**.
2. In the raw rows (`expert_bot_data/raw_*.jsonl.gz`, Standard): 13 to 15 games per bot did not wipe; every one of them ended `still going (2 yrs)` (or `equilibrium`) with `alive > 0` and a final yearly checkpoint at y=9 or y=10. Their `daysPlayed` ran from 3633 to 3650; 9 to 11 per bot ended below 3648 and were dropped. So y10 was computed on 29 to 31 games instead of 40 (careful 4 of 29 = 14 percent; correct 15 of 40).
3. Not the explanations I also checked: no row has `err`; `bugs` is empty in the survivors apart from one money-jump note in one game; no game ended in a non-wipe ending before the horizon; `wipeDay` for wipes is correct (the `hit0` fix); no second era-close problem (wipes at 5.0 to 9.5 years after the hit have yearly checkpoints up to the year before, with a consistent roster).

| difficulty | bot | n | y1 | y3 | y5 | y10 as published (old analyzer) | y10 corrected | survivors | survivors ending before day 3648 | survivor days played (min to max) |
|---|---|---|---|---|---|---|---|---|---|---|
| standard | careful | 40 | 82.5 | 57.5 | 55.0 | 4/29 = 13.8% | 15/40 = 37.5% ± 7.7 | 15 | 11 | 3633 to 3650 |
| hardcore | careful | 40 | 45.0 | 17.5 | 15.0 | 2/40 = 5.0% | 2/40 = 5.0% ± 3.4 | 2 | 0 | 3648 to 3648 |
| standard | expert | 40 | 77.5 | 52.5 | 52.5 | 4/31 = 12.9% | 13/40 = 32.5% ± 7.4 | 13 | 9 | 3641 to 3650 |
| hardcore | expert | 40 | 17.5 | 10.0 | 7.5 | 1/38 = 2.6% | 3/40 = 7.5% ± 4.2 | 3 | 2 | 3647 to 3649 |
| standard | walled | 40 | 80.0 | 52.5 | 52.5 | 4/31 = 12.9% | 13/40 = 32.5% ± 7.4 | 13 | 9 | 3635 to 3650 |
| hardcore | walled | 40 | 37.5 | 20.0 | 20.0 | 1/37 = 2.7% | 4/40 = 10.0% ± 4.7 | 4 | 3 | 3647 to 3648 |

After the fix y10 reads 38 / 32 / 32 (Standard) and 5 / 8 / 10 (Hardcore), and the rows are consistent with y5. The remaining Standard fall from y5 to y10 (55 to 38, 52 to 32, 52 to 32; in the new `average` runs 50 to 23) is **real wipes**: 8 of the 21 households alive at year 5 are gone by year 10 in the expert and walled runs, and 11 of 20 in the new long runs, with wipe days spread from year 5.1 to 8.9 in the new runs and to 9.5 in the expert data (section 4). Years 3 to 5 are nearly flat in every cell (21 to 21 alive for the expert and walled bots, 20 to 20 for `average`); I did not find why wipes cluster before year 3 and again after year 5.

Fixes: (a) `scripts/expertBotAnalyze.py` and `scripts/simReevalAnalyze.py` treat a no-wipe game that ran to within 60 days of its horizon as alive at every year up to it, and report games that stopped short of the horizon without a wipe as unknown (none in either data set); (b) `docs/review/EXPERT_BOT.md` got a correction box and the corrected y10 values. The old `reviewSimAnalyze.py` used the other form (`ending != 'wipe' or daysPlayed >= 365 y`) and was not affected. I did not trace why a run ends up to 39 days short of its horizon (for example j=12 in the new data ended at 3611 with 1 survivor and a y9 checkpoint); the shortfall also means a wipe in the last 39 days is not seen, which is under 1 percent of game-years.

## 6. What changed against the baseline, in one table

| measure | baseline (1e9c1c32, v127) | now (527c9404, v129) | change |
|---|---|---|---|
| one-year wipe, Cozy competent | 0% (n=102) | 0% (n=102) | none (identical records) |
| one-year wipe, Standard competent | 26.2 ± 4.3 (n=103) | 26.2 ± 4.3 (n=103) | none |
| one-year wipe, Hardcore competent | 65.3 ± 4.4 (n=118) | 65.3 ± 4.4 (n=118) | none |
| soak | 62 games, 95,716 checks, 0 failures | 62 games, 95,716 checks, 0 failures, 0 errors, 511 round trips | none |
| long survival y1/3/5/10, Standard average | 60/13/13/13 (invalid harness, n=15) | 75/53/50/23 (n=40, fixed) | harness correction, not a game change |
| long survival y1/3/5/10, Cozy average | 100/100/87/80 (invalid harness, n=15) | 100/98/93/83 (n=40, fixed) | harness correction |
| expert-bot Standard y10 | 13 to 14 (analyzer bug) | 32 to 38 | analyzer correction |
| Established / Founded | 12% / 0 of 10 alive at 20 (invalid) | Cozy 20%, Standard 5%; Founded 0 of 80 | re-measured |

## 7. Honest limits

- **The identical one-year result is a statement about these bots, not about the first-month changes' effect on people.** The bots do not read the nag lines, calm chips or "Fix the basics" card; the changes were designed for human attention, which this harness cannot measure. "No sim regression" is what this shows.
- **One bot policy per long-game cell, 40 games.** SE 3 to 8 points; the old `average` bot hides in about 90 percent of waves, so it understates the effect of walls and fighting. Different bots on different worlds (`EXPERT_BOT.md`) give the same Standard shape.
- Soak ran with `SOAK_DET=0` (no double runs), so determinism was checked only indirectly, by the one-year replay matching the baseline bit for bit.
- Not re-run (as briefed): the raid matrix (216 cells) from SIM_FINDINGS section 4 is unchanged. The 20-year games, Hardcore long games, the careless/passive bots and the other competent bots at Cozy were not re-run; `EXPERT_BOT.md` has Standard and Hardcore for careful, walled and expert.
- A 10-year run stops 0 to 39 days short of its horizon (cause not traced): survivors in the new data end at 3611 to 3650 days.
- Everything is headless sim: no frame rate, UI or visual claims.

## 8. Reproduce

```
npm ci
# one year, the baseline's indices (needs docs/review/raw_balance.jsonl.gz to build the id list)
BALANCE_IDS=ids.txt BALANCE_SHARD=k/7 BALANCE_OUT=bal_$k.jsonl npx vitest run scripts/balance.test.ts
LONGREV=120 LONGREV_YEARS=10 LONGREV_STYLES=average LONGREV_DIFFS=cozy,standard LONGREV_SHARD=k/7 LONGREV_OUT=long_$k.jsonl npx vitest run scripts/reviewSim.test.ts
SOAK=2 SOAK_YEARS=5 SOAK_DET=0 SOAK_SHARD=k/4 SOAK_OUT=soak_$k.jsonl npx vitest run scripts/soak.test.ts
python3 -I scripts/simReevalAnalyze.py DIR docs/review/sim_reeval.json
python3 -I scripts/expertBotAnalyze.py 'expert_*.jsonl' 'careful_*.jsonl' 'walled_*.jsonl'   # corrected y10
```
Harness changes: `scripts/balance.test.ts` gained `BALANCE_IDS=<file>` (play exactly the listed game indices); `scripts/simReevalAnalyze.py` is new; `scripts/expertBotAnalyze.py` `alive_at` is fixed. Three workers at a time (xargs -P3; seven shards for the balance and long runs, four for soak). Wall time about 55 minutes.
