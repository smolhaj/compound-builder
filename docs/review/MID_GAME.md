# Mid-game (years 2 to 10): where it went flat, and what changed (2026-12-06)

Question: for a living place in years 2 to 10, is there always something meaningful to decide, or do long stretches go flat (nothing to do, repeated cards, idle cash, the same encounter again)? Measured with the expert bot and the passive ("lazy") bot on the same seeded worlds before and after, through the new harness `scripts/midFlat.test.ts` (reads `play()` from `scripts/playtest.test.ts`; tables by `scripts/midFlatAnalyze.py`). Raw rows (gzipped JSON lines, one per game): `docs/review/mid_game_data/` (union_*: the matched worlds used in the tables; the analyzer reads them after gunzip).

## 1. Read this first

- **It does go flat, and the cause is a single rule, not a lack of cards.** Once the first era closes, the next hit is 0.5 to 4 years away and `gateDay` returned nothing until it (the 2026-12-01 rule "seasonal cards wait for the hit"). A settled place then saw no gate card at all for up to four years, only the weekly ask (and none of that when a steward answers it inside the day step): **26 percent of expert game-years 2 to 3 showed the harness no card of any kind**, about 8 distinct card kinds a year, and 87 percent of the cards were a repeat of the same kind inside 12 months (almost all the weekly ask: ration, repair, town trip).
- **"What to do now" does not go empty.** Sampled days with an empty list: 0 of 1,826 (expert) and 0 of 1,238 (lazy). Days with no row that has a live button: 2.6 percent (expert) and 4.8 percent (lazy), nearly all in the days after an era turns over. The trouble is the same row for months: a red "hurt or ill" alarm that a bot never answers is the top row on 41 percent of expert sampled days; goal rows such as "A second water source" stay for months because the bot does not do them. That is a bot property, not a game bug.
- **Idle cash is not a mid-game problem for a started family.** Idle-cash months: 0.0 percent expert (cash $29k to $56k), 19 percent lazy (it holds $350k to $400k and does nothing). The idle-cash offers (sim/idleCash.ts) are for rich starts.
- **After the change** (same worlds, years 2 to 3 after the hit): game-years with no visible card **26 -> 0 percent**, distinct non-threat card kinds per game-year **7.8 -> 17.2** (expert) and **12.6 -> 20.7** (lazy), non-threat repeats inside 12 months **87 -> 74 percent** (expert), **93 -> 87 percent** (lazy), cards a year **30.8 -> 39.7** (expert). Survival is not shifted: expert alive at the horizon 16 of 20 before, 17 of 20 after; lazy equal (13 of 19 earlier campaign).
- **Honest limit:** the weekly ask is a chore by design (52 a year); with 11 plain kinds it still repeats a kind about five times a year, so the 12-month repeat share stays high by construction. What changed is that the wording differs (two more per kind) and no kind comes back inside three asks.

## 2. Method

`MIDFLAT=<n> MIDFLAT_STYLE=expert|passive MIDFLAT_YEARS=3 MIDFLAT_DIFFS=standard,cozy MIDFLAT_OUT=... npx vitest run scripts/midFlat.test.ts`. Game j has one world (region, lifestyle, disaster, seed, difficulty) for every style and arm. Counted per year after the first hit: gate cards (by kind and seasonal id), weekly asks (by kind), chain asks; a repeat is the same key inside 365 days (wave raids are not counted as repeats); every 7th day `whatToDo()` is read (rows, rows with a live button, the top row unchanged for 60 or more days); every 30 days idle cash (`idleCash()` non-null at both ends and cash not spent); Settle-in and peace-project counts at each year end.

**n = 20 matched expert worlds and 22 matched lazy worlds**, standard and cozy, 3 to 4 years after the hit (not 10: years 5 to 10 were not run). "Before" = origin/main at e7c8838b (`git archive` snapshot, or the parent commit in the first campaign); "after" = this branch. The worlds were pooled from two campaigns (the first before the merge with main, the second on the final code); 14 of the 20 expert "after" games ran on the final code, 6 on the commit before the neighbor-call cap (4.4). Standard error on a 20-game share is 10 percentage points; per-game-year means are good to a few percent. Alive at the horizon is read from the end state.

## 3. Before and after (matched worlds; years 2 and 3 after the hit)

Expert bot (20 worlds, 27 and 28 game-years with an adult alive all year):

| measure | before | after |
|---|---|---|
| cards a year | 30.8 | 39.7 |
| non-threat cards a year | 29.4 | 38.2 |
| distinct non-threat card kinds per game-year | 7.8 | 17.2 |
| game-years with no visible card | 26 percent | 0 percent |
| repeats inside 12 months, share of non-threat cards | 87 percent | 74 percent |
| sampled days with an empty "What to do now" list | 0.0 percent (0 of 1,826) | 0.0 percent (0 of 1,460) |
| sampled days with no row that has a button | 2.6 percent | 3.6 percent (a few days at era turns; n = 28 game-years) |
| top row unchanged 60 or more days | 51 percent | 64 percent (more game-years survive to year 3 with the same unanswered "hurt" alarm on top; not improved) |
| idle-cash months | 0.0 percent | 1.2 percent |
| Settle-in goals done at year 2 / 3 (of 6) | 3.4 / 3.6 | 3.5 / 3.6 |
| alive at the horizon | 16 of 20 | 17 of 20 |

Lazy bot (22 worlds, 20 and 21 game-years):

| measure | before | after |
|---|---|---|
| cards a year | 64.4 | 68.6 |
| distinct non-threat card kinds per game-year | 12.6 | 20.7 |
| repeats inside 12 months | 93 percent | 87 percent |
| sampled days with an empty list | 0.0 percent | 0.0 percent |
| sampled days with no button | 4.8 percent | 3.5 percent |
| idle-cash months | 19.0 percent | 20.0 percent |

Raw findings that did not need a table:

- 85 to 100 percent of the weekly asks in years 2 to 3 were the same three kinds before (ration, repair, town trip, or in a place with a neighbor, dispute and boundary).
- A neighbor's call (the chain return of a washout, a barn raising or the new heifer) came 41 times in 14 games in the first after-run (8 before) because more cards in peace means more chains. This was capped (4.4); the final-code rows are included in the table.

## 4. What changed (all inside existing systems, all data-driven, save v133)

1. **The quiet between eras gets the county road back** (`quietBetweenEras` in `sim/seasonalEncounters.ts`, hooked in `sim/encounters.ts gateDay`): from era 2, while the next hit is still ahead, the seasonal visitors come (never a raid, wave or threat card). Before the first hit nothing changes.
2. **Recency in the seasonal roll**: optional `SeasonalState.last` (the day each kind last came); a kind that came within 300 days rolls at 15 percent of its weight, so the same card does not come twice in a season when another is in season (it still comes when it is the only one). This is the only state field: save v133, pass-through migration, test.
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

- n is 20 expert and 22 lazy worlds, but only 3 to 4 years after the hit, not 10: the shared machine was at load 25 to 70 and out of memory for hours (a 6-year first attempt, two OOM kills, and my own killed runs left orphan workers), so years 5 to 10 were not measured; the "flat" finding and the fix both rest on years 1 to 3. Lazy-bot extra worlds (28, 30, 31) are 4 per arm.
- 6 of 20 expert after-games and the lazy after-games ran on the commit before the neighbor-call cap (4.4); the 14 final-code expert games are in the table.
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

## 8. Checks run

tsc clean, `eslint src scripts` clean, `npm run build` ok, smoke passes (the round-trip test needs `--testTimeout=180000` on the loaded box), targeted vitest (midGameVariety, seasonalEncounters, weekAskStakes, save, manual, units, decisions index, soak unit tests) pass. Soak with the expert bot, 3 seeds x grid_down, pandemic, wildfire, 4 years (`scripts/soak.test.ts`, daily invariants, save round trips): 9 games, 0 invariant failures, 0 errors, determinism hash-identical on the 3 games where the double run applied (the harness double-runs one in three). Limit: in those 4-year games the next era had not begun (the hit lay beyond the horizon in most), so the soak did not exercise the quiet-between-eras path; that path is covered by `midGameVariety.test.ts` and by the sweeps above.
