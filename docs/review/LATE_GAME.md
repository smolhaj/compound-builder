# Why the late game was never reached, and what changed (2026-12-03)

Question from `docs/review/SIM_REEVAL.md`: across 240 long bot games, 1 reached the Hamlet stage, none the Walled village, no governance meeting or departure happened, Founded 0. Late wipes killed rich, well-fed households of cold at year 5 to 9. Measured here on the expert bot at Standard, 40 games, the same 40 worlds before and after (`LONGREV=120 LONGREV_STYLES=expert LONGREV_DIFFS=standard`, game indices 1, 4, 7 ... 118). Raw rows: `docs/review/late_game_data/raw_expert_before.jsonl.gz` and `raw_expert_after.jsonl.gz`.

## A. Why only one Hamlet

The thresholds are the GDS's (`sim/stage.ts`: Compound 8, Hamlet 15 people, Walled village 30 and a ring, Small town 80 and 12 homes; GDS 5.3 and 5.4 say the vote stage is "15 or more people"). So the cause is growth, not the thresholds. In the 40 before-games the expert bot was offered 585 arrivals (1,345 people, 14.6 a game) and let in 143 (215 people). It said no to most because every "take in" went through its own rules, and three of them were never satisfiable by the bot's build plan:

| gate | what the bot asked | what its plan had |
|---|---|---|
| food | the fields alone must feed everyone including the newcomers (`foodCovers`) | 5 fields, never more |
| beds | nothing (so it took people in and slept them in tents and on the floor) | one cabin, 4 beds |
| cash | nothing was kept for growth | guards and walls took the surplus; most survivors sat near $0 to $60k |

The game's own growth levers are there (arrivals every few weeks that thin out after year 1, kin, shelter requests, "word gets out" up to 12 people), and the GDS's list of arrivals had a hole: 5.1 names **Groups** ("a church group, a work crew, a band of travelers") and the game had none (the largest arrival was a family of five).

Changes:

1. **Parties at the gate** (`sim/newcomers.ts`): `church_group`, `work_crew`, `travelers`, 3 to 10 people, an ordinary arrival card (take in, trial, trade, turn away, the same three questions, vetting and hidden character). They only come to a place with at least 3 free beds and 45 days of food (`groupReady`), about a quarter of the arrivals then. No new state; no save change.
2. **Expert bot** (`sim/fuzz/expertBot.ts`, `scripts/playtest.test.ts`; QA only): keeps 6 free beds (stakes a cabin and hires a crew for it when the cash is there, `housingWanted`), adds fields when the harvest would not feed six more, takes a party in on a year of stores, and takes anyone in only when there is a bed for each. The last rule is a *bot* fix, not a game rule: the gate card says "Below freezing, a night in a tent costs health".

| Standard, expert bot, n = 40 | before | after | note |
|---|---|---|---|
| alive at year 1 / 3 / 5 / 10 | 78 / 52 / 52 / 32 percent | 80 / 65 / 62 / 42 percent | SE 6 to 8: only year 3 and 5 are more than one SE apart |
| reached Compound | 12 of 40 (30 ± 7) | 22 of 40 (55 ± 8) | |
| reached **Hamlet** | **0 of 40** | **4 of 40 (10 ± 5)** | of the 17 survivors, 3 (18 ± 9) |
| reached Walled village | 0 | 0 | not reached in 10 years (needs 30 people and a ring) |
| peak people alive, median (survivors) | 6 (9) | 9 (12) | max 10 before, 20 after |
| people let in, per surviving game | 7.8 of 45.3 offered | 16.9 of 54.3 | |
| parties offered / taken | none exist | 41 / 20 (102 people) over 40 games | 1.3 offered per surviving game |

**Target missed.** The brief asked for at least 30 percent of surviving Standard games at Hamlet within 10 years and some Walled village within 15. The after-run gives 18 percent (3 of 17, SE 9) and no Walled village. Honest reading:

- The bot is cash-bound, not offer-bound: it was offered 54 people per surviving game and took 17; survivors' cash sits near zero because guards and walls come first. A human who skips the second guard has more to build with; this was not measured.
- Survivors' peak head count is 12 (median), 14 (75th percentile): the hamlet line (15) is close, and the four games that crossed it stayed there from 69 to 1,672 days, then fell back (deaths in raids, famine).
- The path for a human exists and is visible: build 3 or more free beds and keep 45 days of food, and a card offering a party of 3 to 10 comes up about once in four arrivals. Whether a person reaches 15 in 5 to 8 years was not measured (no human players here); the four bot games that did got there 0.7, 2.3, 7.8 and 8.6 years after the hit (`firstStageDay.hamlet`).
- 15-year games were not run (cost). Walled village is therefore "not seen in 10 years", not "unreachable".

Governance and stage threat at Hamlet (the four after-games, `hamlet+ games` rows in the raw data): the stage-threat crew multiplier applied (raids of 4 to 30 at Hamlet, 10 raids in one game); governance ran: one table meeting and "tension max 36" in game 49, "tension max 9" in game 25, no split, no departures (`restless` and `left` stayed 0), no NaN. Meetings are called by the player and the bot never calls one, so departures were not exercised in live play; `sim/governance.test.ts` covers a hamlet under every form for 120 days. A soak with the expert bot and `GOV_STRESS=1` (`SOAK_STRATS=expert`, 6 disasters, 12 games, 87 game years, 31,898 daily invariant checks, 147 save round trips) found one real bug at Hamlet size: a restless entry for a guard who had died stayed in `governance.restless` while the place was back below the hamlet stage (the cleanup only ran at the vote stage), which broke the cards invariant. `governanceDay` now cleans the dead first; the replay is clean. No NaN, negative stock or roster failure.

## B. Late wipes of rich households

Raw rows: the cold wipes sit in the same three worlds (indices 1, 37, 40: Mountain West wildfire, North Woods global famine and reactor meltdown) for every bot, which means an exogenous cause, not the bot's policy. Reproduced (index 1, the second era is an ash winter that hits in year 7). Causes, in the order found:

1. **Game bug (fixed).** `housing.heatOn` read only `stock.firewood` (seasoned wood). `burnRick` burns green wood, half again as much, when the seasoned pile is gone, but the sleeping model then saw "no stove": a house with 45 ricks of green wood stacked froze as if unheated. `heatOn` now counts green wood the stove can burn (`upkeep.burnsGreen`).
2. **Bot gap (fixed in the bot).** Nothing the bots ran ever answered the disaster's own decision cards (`sim/physicalFelt.ts`): the ash winter's "The roofs are loading up" card went unanswered, the ash brought the roofs down in the first days, and 11 people slept in tents at minus 30 degrees F. `feltTurn` answers the roof, mud-out, well and bolting cards the day they come.
3. **Bot gap (fixed in the bot).** It took people in with no bed for them (tents), kept 12 ricks of wood, and let a staked cabin sit at stage 1 for two years.
4. **Game gap (fixed): no early warning.** The woodpile card looked 60 days ahead, the shop closes at the hit and green wood takes nine months. `firewoodLead` (270 days; a winter and a half before the hit, the live cold of an ash winter or ice age after it) now drives a "Wood for the winter ahead" card from the warning signs and for four years after the hit, with Order (shop open) and Mark trees; the caretaker and steward standing orders lay in a winter's wood during the warning.

| Standard, expert bot, n = 40 | before | after |
|---|---|---|
| wipes after year 4 | 8 | 9 |
| of those, with cold deaths | 3 (indices 40, 1, 37: 9, 8 and 6 cold deaths) | 1 (index 1: 5 of 11 deaths, wipe 5 months later than before) |

The one cold wipe left (index 1) still has 11 people in a one-cabin place in an ash winter; not traced further. The fall in cold wipes is real in these worlds (3 to 1); the total of late wipes did not fall (more households live to year 5, so more can die later, by raids and famine).

## C. Established counts from game start

Not changed (owner-level). See the DECISIONS row of 2026-12-03: the clock is the game clock, so 12 years includes 1.5 or 3 years of peace; of 92 surviving 10-year bot games (4 data sets) 30 reached Established (all 8.9 to 9.8 years after the hit) and none reached Founded, which needs 20 years from the start and so is out of reach of every 10-year harness run.

## Honest limits

- One bot policy, 40 games per cell (SE 5 to 8 points); the after-run changed the bot as well as the game, so "parties" alone are not separable: parties were 102 of 514 people let in. Ordinary arrivals, kin and shelter requests were the rest.
- Changing what the bot builds and who it lets in changes the raid history of the same seed, so a per-game comparison with the before-run is not meaningful, only the cell.
- Under load the runs were 5 to 10 times slower than usual; a 15-year Standard run and a Hardcore run were not attempted.
- The stricter bed rule (a bed for each) cost growth: an earlier looser variant (tents allowed in warm weather) reached Hamlet in 4 of 20 games and 57 percent of survivors but lost households to cold; it was dropped.
