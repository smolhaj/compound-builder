# Mid-game (years 2 to 10): where it went flat, and what changed (2026-12-06)

Question: for a living place in years 2 to 10, is there always something meaningful to decide, or do long stretches go flat (nothing to do, repeated cards, idle cash, the same encounter again)? Measured with the expert bot and the passive ("lazy") bot on the same seeded worlds before and after, through the new harness `scripts/midFlat.test.ts` (reads `play()` from `scripts/playtest.test.ts`; tables by `scripts/midFlatAnalyze.py`). Raw rows (gzipped JSON lines, one per game): `docs/review/mid_game_data/`.

## 1. Read this first

- **It does go flat, and the cause is a single rule, not a lack of cards.** Once the first era closes, the next hit is 0.5 to 4 years away and `gateDay` returned nothing until it (the 2026-12-01 rule "seasonal cards wait for the hit"). A settled place then saw no gate card at all for up to four years, only the weekly ask (and none of that when a steward answers it inside the day step): **33 percent of expert game-years 2 to 4 showed the harness no card of any kind** (before), about 6 distinct card kinds a year, and 90 percent of the cards were a repeat of the same kind inside 12 months (the weekly ask: ration, repair, town trip).
- **"What to do now" does not go empty.** Days where the list has no row with a button: 1.9 percent (expert, before) and 3.0 percent (passive, before), almost all in the first days after an era turns over. Rows are there; the trouble is the same row for months (a red "hurt or ill" alarm that a bot never answers sits on top for 46 to 51 percent of expert sampled days; goal rows such as "A second water source" or "A year of food" stay for months because the bot does not do them). That is a bot property, not a game bug, but it means the card is not a source of variety on its own.
- **Idle cash is not a mid-game problem for a started family.** Idle-cash months (spare cash over the idle floor with nothing spent): 0.0 percent expert (cash $33k to $60k a year), 22 percent for the lazy bot (it holds $400k and does nothing). The idle-cash offers (sim/idleCash.ts) are for rich starts; nothing to fix for these.
- **After the change** (same worlds, 4 years after the hit): game-years with no visible card **33 -> 0 percent**, distinct non-threat card kinds per game-year **5.8 -> 16.0** (expert) and **12.7 -> 20.6** (lazy), non-threat repeats inside 12 months **90 -> 75 percent** (expert), **93 -> 88 percent** (lazy), cards a year in years 2 to 4 **29 -> 38** (expert). Survival is not shifted (expert alive at the horizon 9 of 14 before, 10 of 14 after; lazy 13 of 19 both).
- **Honest limit:** the weekly ask is a chore by design (52 a year); with 11 plain kinds it still repeats a kind about five times a year. What changed is that the wording differs (two more per kind) and that no kind comes back inside three asks. Repeat share inside 12 months therefore stays high for the weekly row by construction (it is 75 to 88 percent of the remaining repeats).

## 2. Method

`MIDFLAT=<n> MIDFLAT_STYLE=expert|passive MIDFLAT_YEARS=4 MIDFLAT_DIFFS=standard,cozy MIDFLAT_OUT=... npx vitest run scripts/midFlat.test.ts`. Game j has one world (region, lifestyle, disaster, seed, difficulty) for every style and arm. Counted per year after the first hit: gate cards (by kind and seasonal id), weekly asks (by kind), chain asks; a repeat is the same key inside 365 days (wave raids are not counted as repeats); every 7th day `whatToDo()` is read (rows, rows with a live button, the top row unchanged for 60 or more days); every 30 days idle cash (`idleCash()` non-null at both ends and cash not spent); Settle-in and peace-project counts at each year end.

| arm | expert | lazy (passive bot) |
|---|---|---|
| before | 14 matched worlds (25 played), years 1 to 4 | 19 matched worlds (21 played), years 1 to 3 |
| after | 14 matched worlds, same worlds | 19 matched worlds, same worlds |

Matched worlds are the games both arms finished (`ONLY=` in the analyzer). Alive at the horizon is read from the end state. Standard error on a 14-game share is 12 to 13 points; on the per-game-year means it is a few percent. n is 14 and 19, not the 20 asked: the machine was at load 25 to 70 and out of memory for hours (a 4-year expert game took 6 to 15 minutes; two runs were killed by the OOM killer), so the last 6 expert worlds of the after-run never finished.

## 3. Before and after (matched worlds; years 2 and later)

Expert bot (14 worlds, 25 and 27 game-years with an adult alive all year):

| measure | before | after |
|---|---|---|
| cards a year, years 2 to 4 | 29.0 | 37.6 |
| non-threat cards a year | 27.5 | 36.4 |
| distinct non-threat card kinds per game-year | 5.8 | 16.0 |
| game-years with no card of any kind visible | 33 percent | 0 percent |
| repeats inside 12 months, share of non-threat cards | 90 percent | 75 percent |
| sampled days with no row that has a button | 1.9 percent | 4.1 percent (noise: 3 to 5 days at era turns, n = 25 game-years) |
| top row unchanged 60 or more days | 85.8 percent | 73.8 percent |
| idle-cash months | 0.0 percent | 1.3 percent |
| Settle-in goals done at year 2 / 3 | 3.0 / 3.1 of 6 | 3.3 / 3.4 of 6 |
| alive at the horizon | 9 of 14 | 10 of 14 |

By year (expert): cards 32.9 / 25.3 / 28.6 (years 2, 3, 4) before, 43.1 / 38.2 / (3 games) after; weekly 24.1 / 20.8 / 22.3 before (the steward answers some inside the day step, so a fraction of the weekly asks never shows to the harness), 26.6 / 23.6 after.

Lazy bot (19 worlds, 3 years):

| measure | before | after |
|---|---|---|
| cards a year, years 2 to 3 | 64.7 | 68.9 |
| distinct non-threat card kinds per game-year | 12.7 | 20.6 |
| repeats inside 12 months | 93 percent | 88 percent |
| sampled days with no button | 3.0 percent | 4.2 percent |
| idle-cash months | 22.1 percent | 23.5 percent |
| alive at the horizon | 13 of 19 | 13 of 19 |

Raw findings that did not need a table:

- Passive and expert years 2 to 4: 85 to 100 percent of the weekly asks were the same three kinds (ration, repair, town trip or, in a quiet place with a neighbor, dispute and boundary).
- A neighbor's call (the chain return of a washout, a barn raising or the new heifer) came 41 times in 14 games in the after run (8 before) because more cards in peace means more chains. This was capped after the measurement (see 4.4); the cap is covered by unit tests and was **not** re-measured in the harness (the re-run could not finish).

## 4. What changed (all inside existing systems, all data-driven, save v132)

1. **The quiet between eras gets the county road back** (`quietBetweenEras` in `sim/seasonalEncounters.ts`, hooked in `sim/encounters.ts gateDay`): from era 2, while the next hit is still ahead, the seasonal visitors come (never a raid, wave or threat card). Before the first hit nothing changes.
2. **Recency in the seasonal roll**: optional `SeasonalState.last` (the day each kind last came); a kind that came within 300 days rolls at 15 percent of its weight, so the same card does not come twice in a season when another is in season (it still comes when it is the only one). This is the only state field: save v132, pass-through migration, test.
3. **Six new seasonal cards**, same shape as the existing ten and six (2 to 4 answers, cost stated on each, last declines, Cozy never hurts): a strange heifer in the pasture (spring), a canning bee on the porch (late summer), woodcutters with a splitter and frost tonight (fall), a fiddle and a banjo on the road (deep winter), a truck buried to the axles (mud season). Region weights and day windows leave at least one kind in season on every day of the year in every playable region (tested) and put at least three in season on the median day (tested; it was one or two).
4. **A neighbor's call is one visit at a time**: a favor that would queue a second `neighbor_calls` return while one is queued, or within 150 days of the last, queues none.
5. **Weekly asks**: three more kinds for any place (a thin woodpile in the cold months, supper at the neighbors', the children's lessons), two more wordings for every kind (same options and prices, picked by how many asks the place has seen), and the pick never repeats one of the last three kinds (was two). The steward answers the new kinds with the safe option (`STEWARD_ANSWER`); a lapsed supper costs a little goodwill (a quarter of a boundary lapse on Cozy); nothing lapsed costs a person anything.
6. Field Guide entries: `SEASONAL_GUIDE` (six rows) and `src/manual/gen/weekly.ts`, `docs/MANUAL.md` regenerated. DECISIONS row 2026-12-06 and index.

Danger is not shifted: no raid, wave, hunger, cold, or damage rule was touched. The new seasonal cards cost stock and give stock and goodwill; the only hurt anywhere is a 5 to 6 percent strain on Standard and Hardcore (as in the existing barn raising and washout cards), never on Cozy (tested). The quiet-between-eras cards can chain a "turned away" family that steals 4 canned with a 28 percent chance on Standard (the existing `walkers_again` rule); that is now possible in a quiet year where it was not.

## 5. Owner questions (not built)

1. **A fourth goal tier.** After Settle-in and the nine peace projects there is no goal row, only the nag rows and the Established/Founded line. A tier of "long view" goals (a second generation of fields, an apprentice to level 3, a second well and a cistern, a standing watch) would be new goals, not new mechanics; I did not write it because the data shows rows are not the shortage. Want it?
2. **Weekly ask frequency.** 52 asks a year is a lot of small chores; the steward policy exists because of that. Halve it (an ask every other week) or keep it and rely on variety? Halving also halves the lapse costs.
3. **Raids in the quiet between eras.** Right now the quiet is friendly only: no scout, no looters, no wave. A thin trickle of the road's bad news (a rumor card, a burned neighbor) would make it feel less like a holiday, but it is a danger change and I did not touch it.
4. **A stuck alarm at the top.** "N hurt or ill" (any person with health under 40 or any hurt entry) stays at the top of "What to do now" for months when nobody treats it; for a family with a long-term hurt it may be wrong to keep it red. Not changed (the GDS does not say).
5. **Cards that need a person to answer** (the weekly ask, seasonal cards) do not pause the clock; the steward answers some inside the day step, so the harness undercounts those. Should the steward log what it answered, as a digest line, so the player sees the year?

## 6. Honest limits

- n is 14 expert and 19 lazy worlds, 4 and 3 years, not 20 and 10: the machine was out of memory and at load 25 to 70, so a 10-year horizon was not reached (years 5 to 10 were not measured after the change; the "flat" finding and the fix both rest on years 1 to 4). A 6-year first attempt was stopped for the same reason.
- The after-run was measured on the code before items 4 (neighbor's call cap) and the final weekly wording tweak; those are unit-tested but not in the table. A final re-run of the expert arm was started and killed (memory); no rows were produced.
- The harness cannot see a card the steward or autopilot answers inside the same day step, nor a weekly ask's wording (the key is the kind), so the weekly repeat share is a per-kind figure; wording variety is checked by unit test (two or more titles per kind in six asks, same options).
- "No row with a button" and "top row unchanged" are sampled every 7th day. The top row is often an alarm, with a goal under it; the table counts only the first row.
- One bot policy each. The expert bot never plays the seasonal card choices deliberately (it picks by `seasonalStance`); a person reads the cards.
- The harness changes `HOOKS.day` and `HOOKS.gate` only; no game logic depends on it.

## 7. Reproduce

```
for sh in 0 1; do MIDFLAT=15 MIDFLAT_FROM=$((sh*15)) MIDFLAT_STYLE=expert MIDFLAT_YEARS=4 MIDFLAT_DIFFS=standard,cozy MIDFLAT_OUT=/tmp/after_expert_$sh.jsonl npx vitest run scripts/midFlat.test.ts; done
MIDFLAT=30 MIDFLAT_STYLE=passive MIDFLAT_YEARS=3 MIDFLAT_DIFFS=standard,cozy MIDFLAT_OUT=/tmp/after_passive.jsonl npx vitest run scripts/midFlat.test.ts
ONLY=0,1,3,4,6,7,15,16,18,19,21,22,24,25 MAXY=4 python3 scripts/midFlatAnalyze.py /tmp/after_expert_*.jsonl
```
Run "before" from a checkout of the parent commit. Unit tests: `npx vitest run src/sim/midGameVariety.test.ts src/sim/seasonalEncounters.test.ts src/sim/weekAskStakes.test.ts`.
