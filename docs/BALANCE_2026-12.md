# Balance and difficulty sweep, 2026-12-01

Run on main at bba924d8 (save v125) with every system merged so far. Harness: `scripts/balance.test.ts` (one game per index; difficulty = i % 3, bot style = (i / 3) % 5, region, lifestyle, disaster and peace length from the seed), one year after the hit, plus `PLAYTEST=long` (10 years, `LONG_YEARS=10`, seeds 41 to 58: homestead and prepper in nine regions). Raw JSON lines are not committed (they are reproducible from the indices below). The harness now also records `size0` (household at day 0) and `left` (people who moved away).

Bot styles: passive (only the buttons cards offer), careless (a house, no guns, no stockpile), average (homestead), careful (prepper), walled (fortress). Idle is the long-game baseline.

## 1. Baseline, indices 0 to 149 (10 games per cell, 150 games)

| difficulty | style | n | wipe | people lost |
|---|---|---|---|---|
| cozy | passive | 10 | 30% | 36% |
| cozy | careless | 10 | 0% | 0% |
| cozy | average | 10 | 0% | 5% |
| cozy | careful | 10 | 0% | 0% |
| cozy | walled | 10 | 0% | 2% |
| standard | passive | 10 | 100% | 100% |
| standard | careless | 10 | 50% | 60% |
| standard | average | 10 | 40% | 46% |
| standard | careful | 10 | 20% | 22% |
| standard | walled | 10 | 60% | 69% |
| hardcore | passive | 10 | 70% | 70% |
| hardcore | careless | 10 | 70% | 83% |
| hardcore | average | 10 | 60% | 65% |
| hardcore | careful | 10 | 30% | 43% |
| hardcore | walled | 10 | 50% | 68% |

Ten games per cell is too few: Standard looked as lethal as Hardcore (54% against 56% wipes). Extra seeds (indices 150 to 599, the competent styles only, 30 more per cell) separated them (section 2).

Wipe means every adult dead (children are taken in by a neighbor, so "0/2 alive" in the tables is usually two dead adults and two fostered children). Median wipe day after the hit: cozy 303, standard 117, hardcore 115. Causes of death in wipes: hunger (all 12 Cozy deaths; 39 Standard; 36 Hardcore), killed in a fight (19 Standard; 26 Hardcore).

Cash (median, dollars, one year after the hit): cozy 298k, standard 145k, hardcore 49k. Cozy independent starts sit near 1.1M and stay flat for the whole year (nothing spends it; the cash sinks need the player). Hungry days per game, mean: cozy 48 (all passive/careless), standard 22, hardcore 15.

## 2. Competent bots, 40 games per cell (indices 0 to 599)

Standard (n 40 each, indices 0 to 599; careless and passive n 10) and Hardcore (n 40 each, same seeds) on unchanged main:

| difficulty | style | n | wipe | people lost | fight deaths | hunger deaths |
|---|---|---|---|---|---|---|
| standard | average | 40 | 40% | 44% | 28 | 9 |
| standard | careful | 40 | 33% | 38% | 24 | 9 |
| standard | walled | 40 | 43% | 53% | 28 | 16 |
| standard | careless | 10 | 50% | 60% | 0 | 14 |
| standard | passive | 10 | 100% | 100% | 1 | 24 |
| hardcore | average | 40 | 65% | 70% | 45 | 15 |
| hardcore | careful | 39 | 44% | 53% | 33 | 5 |
| hardcore | walled | 41 | 56% | 68% | 34 | 5 |
| hardcore | careless | 10 | 70% | 83% | 7 | 20 |
| hardcore | passive | 10 | 70% | 70% | 4 | 9 |
| cozy | all | 50 | 6% | 9% | 0 | 12 |

Standard sits 20 to 30 points under Hardcore on every competent style, so the order holds.

## 3. Levers tried (identical seeds, Standard indices 0 to 149 plus the 90 extra competent games)

| lever | result |
|---|---|
| `WAVE.OPEN` 0.25 to 0.35 with `OPEN_WAVES` 5 to 8 | wipes average 40 to 38%, careful 33 to 28%, walled 43 to 40% (inside noise). **Rejected:** it makes the Standard first wave (0.65 of a crew) smaller than Cozy's (0.7), and `waves.test.ts` / `difficulty.test.ts` pin Cozy at or under Standard |
| `OPEN_WAVES` 5 to 8 alone (`OPEN` stays 0.25) | wipes average 40 to 38%, careful 33 to 33%, walled 43 to 43%, all 50 first games 27 to 28 wipes, people alive 98/181 to 95/178. **No measurable effect, reverted** |

Long game, 10 years, 18 identical seeds (41 to 58, Standard) with the 0.35 / 8 opener: 12 wipes before, 12 after (seed 50 flipped to a wipe, seed 54 lost one person). The opener does not reach the long-game wipe rate either.

No game constant is changed by this sweep: the one lever that moved the numbers broke the Cozy-under-Standard rule, and the one that kept the rule did nothing.

## 4. Findings

1. **Difficulty order holds** once there are enough games: Cozy 6%, Standard 28 to 40% (competent bots), Hardcore 44 to 65%. Neither Hardcore nor Cozy needed a change. Hardcore is not trivial (careful bot still loses 44% of games in one year) and not hopeless.
2. **Raids on two-adult households are the main Standard killer** (by end-of-run household size: every game that ended with two people on the roster was a wipe, 41 of 41 at Standard; the four I traced started as two adults and two children, the children fostered after the adults died; games ending with four or more wiped 9 of 91). The small-family casualty cap (half a household per raid) means two raids end a couple. The stance the bots pick for waves 1 to 6 is mostly "hide" (a hiding crew still takes the yard), and the first overrun then kills one adult. Not changed here: it is a rule design question (below).
3. **Long game: about two thirds of homestead and prepper runs lose both adults inside ten years**, nearly all in years 1 to 3 after the hit. Same cause as 2.
4. **Walled (fortress) is dominated by careful** at Standard (40% against 28% wipes, more hunger deaths: it spends on walls and has fewer stores at the hit in poor starts). It is a bot-strategy issue as much as a game one.
5. **Passive** (doing only what cards offer) is hopeless at Standard (100%) and hunger kills it with about 28 days of food at the hit. That is intended: doing nothing should end badly. Cozy passive loses 30%, Cozy otherwise never wipes.
6. **Runaway money:** Cozy independent starts (1.1M) never spend; median Cozy cash one year after the hit is 298k against 145k Standard. Not a balance problem for survival but the sinks do not pull on a bot.
7. **Systems the bots never reach:** the long-run table columns "threats / chains / asks" read 0 / 0 / 0 in all 18 runs, because they only count after the mid-game opens and 12 runs wipe first, and the 6 survivors did not reach it within 10 years. Famine cards, weekly asks and hostile debts are therefore not exercised by this harness. Needs a harness hook, not a game change.
8. About 15% of harness games end before the disaster arrives (hit more than 5 years out in the Surprise pool; `endDay 0`); they count as alive. Compare cells, not absolute rates.

## 5. Levers changed

None. Harness only: `scripts/balance.test.ts` records `size0` and `left`. Candidates for the owner (each needs a design call, see the DECISIONS row): a longer or stronger raid cap for a two-adult household, a Standard-only lull after the first overrun, and a harness hook that plays the mid-game cards.

## 6. Reproduce

    BALANCE=150 BALANCE_SHARD=k/9 BALANCE_OUT=out.jsonl npx vitest run scripts/balance.test.ts
    (difficulty is i % 3, so shard by i % 9 when you narrow BALANCE_DIFFS: for Standard use k in 1, 4, 7; for Hardcore 2, 5, 8; sharding by /3 leaves two shards empty and failing)
    BALANCE=450 BALANCE_FROM=150 BALANCE_DIFFS=standard BALANCE_STYLES=walled,careful,average ...
    node scripts/balanceReport.mjs out.jsonl > REPORT.md
    PLAYTEST=long LONG_YEARS=10 SEEDS=41,42,43 LONG_OUT=long.md npx vitest run scripts/playtest.test.ts

## 7. Addendum 2026-12-02: the bots now answer the cards

`src/sim/fuzz/cardBot.ts` gives every harness bot a deterministic card and ask policy (it calls the same pure actions as the UI: `takeLever`, `answerAsk` for weekly and chain asks, `doChore`, `repay`, `parley`, `swap`, `callInFavor`, tradeChains `run` / `addRoute` / `buy`, `setAutopilot`, and the seasonal answer through `resolve`). Styles: careful (prepper, fortress) answers everything to a 20% budget and runs Steward; competent (homestead) a 10% budget and Caretaker; careless takes defaults and lets weekly asks lapse; passive presses the first button if it can pay. `CARDBOT=0` restores the old harness; `CARDS_STRESS=1` writes a $400 old debt to two neighbors ten days after the hit (organic debts almost never reach $250 for 120 days, so the grudge stages were never entered). The long table has a new Cards column.

Long game, 10 years, seeds 41 to 64 (24 games, one process, `PLAYTEST=long LONG_YEARS=10`), counters now read:

| counter | total |
|---|---|
| weekly asks answered / lapsed | 8,494 / 518 |
| chores done by hand | 251 |
| chain asks (plague, lean years, winter, warlord, trade turn) seen / answered | 5 / 5 (seeds 46, 50, 54, 56) |
| famine cards / levers taken | 16 / 23 |
| small-family cards | 34 |
| debts repaid / parleys | 33 / 0 (no grudge arises on its own in 10 years) |
| swaps / favors called | 17,571 / 46 |
| recipes run / standing orders added (dropped) | 36 / 256 (211) |
| seasonal cards answered | 276 |
| standing-order orders / fixes | 170 / 2,410 |

Wipes in seeds 41 to 58 (the 18 of section 3): 12 with no card policy (`CARDBOT=0`), 10 with it (people alive at ten years 24 against 42). Seeds 44, 50, 56 went from a wipe or a loss to full households (5/5, 5/5, 7/9 alive); seed 53 lost two people (4/7 against 6/6). Same seeds, same code, so this is the cards helping a bot, not noise in the dice, but it is 18 games.

Balance harness, 45 games (indices 0 to 44, `CARDS_STRESS=1`): no card bug, no stuck card. Wipes by difficulty 0/15 Cozy, 4/15 Standard, 9/15 Hardcore. Hostile debt days (grudge stage 3) appeared only for the bots that never answer: careless 336 days and passive 515 days over nine games each, none for the careful, competent or walled bots (they repay and parley down).

### Findings (no constant changed)

1. **Real bug, fixed:** with money a few cents under zero (checking can dip), `threatChains.answerProblem` and `weekAsk.answerProblem` refused even free options (`0 > -0.76`), so the deadline default could not run and a chain ask stayed on screen forever (seed 50, a trade-turn ask open 14 days and counting). Free answers are always open now (tests in `threatChains.test.ts`, `weekAsk.test.ts`).
2. **Money sink at the weekly ask:** a bot that answers every ask with the safe paid option spends $300k to $445k over ten years on a rich place (seeds 47 and 53 ended at about $0 against $163k to $232k with no policy), because the stakes scale up to 8 times with wealth (`stakeScale`). Both households survived, so no cliff yet, but an answering player on a rich start ends the decade with no cash. Candidate for the owner: cap the scale or let cash from standing orders offset it.
3. **Standing trade orders are a large income:** the bots' orders sold $65k to $360k of goods per ten years. 211 of 256 orders were dropped (three no-shows or three shortfalls on Standard and Hardcore), so the bot over-commits; but the turnover is far above what the chains were tuned for. Worth a look at `quote` / `payShare` for lumber and flour.
4. **Swaps are unbounded income of goodwill:** 17,571 swaps (about 730 a game) as every household offers one a week; no stuck state, but the favor ledger never goes deep enough to reach a grudge by itself.
5. **Chain asks stay rare:** 5 asks in 24 long games, all in settled years;  The survival cards are exercised (16 famine cards, 23 levers) but each is one a year at most.
6. No NaN, impossible state or stuck loop was found by the new invariants (`cardInvariants`: weekly debt, stuck cards, ledger and disposition ranges, chain inventory, route limits, autopilot totals). Only 18 and 45 games, so not proven absent.

## 8. Addendum 2026-12-02 (later): the ask-stakes ceiling and the standing-order cap

Owner decisions after section 7 findings 2 and 3. Both changes are constants and one formula in pure sim code; no state field changed (no save bump).

**Changes.**
1. `weekAsk.SCALE_MAX` 8 -> **3** (the ceiling of `stakeScale`; reached at about $97k of holdings, cash plus a quarter of what the buildings cost new). At the starting purse and for any poor place the scale is unchanged (1 up to about $37k, then 1.0 to 3.0). Cozy still rises a third as fast.
2. Standing orders (`tradeChains.ts`): a household can spare `ROUTE_SPARE_PER_DAY` = 0.006 of `SPARE_PER_MEMBER` ($400), i.e. **$2.40 per member per day**, times the days between runs (it was one lump of $400 a head per run, so a weekly order could take $400 a head every week; and a good dearer than that always sold at the one-unit floor). A run takes the whole units that fit plus one more with the odds of the fraction left (seeded, `hash01`), so lumber ($650 a bundle) sells now and then rather than every run. Order form and run use the same number (`routeProblem` takes the interval).

**Method.** Long game, 10 years, seeds 41 to 64 (24 games, one process per variant, `PLAYTEST=long LONG_YEARS=10`, card bot on), identical seeds and code except the constant. "Spend" is the card bot's cash moved at the weekly ask (`cash weekly` in the Cards column), "sold" is `chains.sold`.

| variant | wipes (of 24) | people alive at 10 y | ask spend, all 24 games | ask spend, the 13 games that spent $100k+ before | trade sold, all 24 | orders added (dropped) |
|---|---|---|---|---|---|---|
| before (8x, old orders) | 13 | 59 | $2.77M | $2.32M | $3.78M ($157k a game) | 256 (211) |
| 4x + order cap | 15 | 50 | $2.35M (-15%) | $1.95M (-16%) | $0.59M | 198 (147) |
| **3x + order cap (chosen)** | 15 | 51 | $2.07M (-25%) | $1.71M (-26%) | $0.59M ($25k a game) | 200 (148) |
| 2.5x + order cap | 13 | 64 | $1.75M (-37%) | $1.44M (-38%) | $0.61M | 207 (151) |
| 2x + order cap | 13 | 64 | $1.52M (-45%) | $1.25M (-46%) | $0.61M | 208 (150) |

Trade income is now **$0 to about $60k per game, $25k on average** (before: $65k to $360k). Seed 47 alone (the $445k case): ask spend $463k (8x), $435k (4x), $357k (3x), $244k (2x) with trade sold falling from $247k to $29k.

**Reading.**
- Halving the ask spend is not reachable by the ceiling alone: the bot spends down to a few thousand dollars, so wealth (and the scale) sits below the cap for most of a game, and a place with real cash survives longer and so answers more asks. 3x cuts spend a quarter; 2x about 45%. The dial is one constant (`SCALE_MAX`); 3 is the owner's range and what is shipped, 2.5 or 2 is the next step if the owner still wants it halved. Poor places never feel it.
- Wipes: 13 (before), 15 (4x and 3x), 13 (2.5x and 2x). That is not monotone in the cap, so it is dice (a raid fight diverges the whole game once cash differs: seed 56 was lost to "2 killed in a fight" in 2029 at 3x, 2.5x and 2x, seed 50 lost three people at 3x), not a cliff; both the cap and the order change are mild early (orders still sell $2.40 a head a day from the first run). Same caveat as section 7: 24 games.
- Orders dropped stay about three in four (three no-shows or shortfalls): that is the card bot's over-commitment, unchanged by this.
- No new stuck state: `cardInvariants` found nothing in any of the five runs (the long test asserts no bugs).

**Not verified.** Early-game trade value for a human player (only the bot orders); balance harness `scripts/balance.test.ts` was not re-run for this change (the ask cap and the order cap are outside the opening weeks); wipes difference 13 vs 15 not explained beyond the seed-56 chain.

## 9. Addendum 2026-12-02: the last adult of a small family, and the walled question

Same harness, Standard only (Cozy never kills in a fight, Hardcore is untouched by the change, so neither moved). Cells are the same 40 games per style on indices 0 to 599 (`BALANCE_DIFFS=standard BALANCE_STYLES=average,careful,walled`, shards `1/9 4/9 7/9`), identical seeds before and after.

### Two-adult households (finding 2 of section 4)

Cause found: the cap is half the household counted with the children (4 people = 2 deaths), so one overrun could take both adults at once (18 of the 26 two-person wipes were "2 killed in a fight"), and a person spared by the cap was left at 12 to 30 health with a gunshot case and no care, so most spared adults died of "wounds" a few weeks later. `SMALL.LAST_ADULT_SPARED` (Cozy and Standard only): one raid never kills or carries off the last able adult of a household with two or more; for `RECOVER_DAYS` (120) after a raid took an adult the one left is spared too; the spared adult is hurt (15 severity, health at least 50, not a septic-prone gunshot case). Hardcore keeps the old rule. `SHARE` and `DAYS` are unchanged (the window still ends at four years; `smallFamily.test.ts` pins it).

| Standard, 40 games per cell | base wipes | after wipes | base people lost | after people lost |
|---|---|---|---|---|
| average | 13 (32%) | 10 (25%) | 26% | 26% |
| careful | 13 (32%) | 9 (22%) | 23% | 19% |
| walled | 11 (28%) | 10 (25%) | 27% | 25% |
| all 120 | 37 (31%) | 29 (24%) | | |

Games that ended with a two-person roster: 26 (all wipes) before, 14 after. Wipes that remain are hunger (11 of 29), a second raid after the four-month window, and wounds from earlier fights. Intermediate builds: sparing without the milder wound gave 31 and 30 of 120 (the spared adult then died of the wound); sparing with a 40 health floor but a gunshot case still gave 30.

### Walled against careful

On 40 games per cell the two were level (11 against 13 wipes). On 80 more games per cell (indices 600 to 1359, Standard, base code) walled wiped 32 of 80 (40%, people lost 33%) against careful 18 of 80 (22%, 22%); pooled 43 of 120 against 31 of 120. After the raid-cap change on the same 80: walled 20 (25%) against careful 12 (15%). So the gap is real but about half of it was the two-adult cliff. What the records show: the walled bot has twice the cash at the hit (median $199k against $85k), so walls are not starving it of money; it holds less food (661 against 1,096 days at day 0) and goes hungry in 16 games against 10; it fights more (37 defends and 19 breaches in 120 games against 7 and 1; careful hides in a bunker 365 times) and loses more people in waves (45 against 27).

Two bot fixes were tried on the 80-game cells and did not close the gap, so both were reverted: defending only when `outclassed` (the prepper's rule) gave 21 of 80 (27%) against 20 (25%); adding a four-room bunker to the fortress build list gave 19 of 80 (24%). No game-side wall cost was found (no upkeep, labor or targeting rule penalizes a wall; defense elements stay monotone, `monotone.test.ts` passes). Unresolved: the remaining 10 points are most likely the food stock and the lack of a hide that a raid cannot overrun, i.e. a strategy difference, not a wall defect. 80 games per cell cannot separate a 10-point gap from noise with confidence (standard error about 5 points).

## 10. Addendum 2026-12-02: hunger, and the walled question again

Same harness, Standard only, 40 games per style (indices 0 to 599, `BALANCE_DIFFS=standard BALANCE_STYLES=average,careful,walled`, shards `1/9 4/9 7/9`), identical seeds before and after. `BALANCE_TRACE=file` (and `BALANCE_TRACE_PRE=1` for the weeks before the hit) now writes one line per ten days with the food stock by kind, hunger, structures and the last log lines.

### Why households ran out of food

Traced games 472, 103 and the hunger wipes of the section 9 table:

1. **A green tick on an empty shelf.** The Get-operational Food row ticked on one finished garden whatever the pantry held. A garden is a fraction of four mouths.
2. **The bot's food order was refused as part of the building bill** (seed 103, walled, fulltime, 547 days of peace). `orderNeeds` put the year of staples ($85 for 80,000 Calories, about $3,700 for four people a year), jars and the canner on the same order as the building list; the whole order failed `cannot_afford` while the house materials were over the account, so the walled bot held 15 to 35 days of food for 18 months with $40,000 idle and went hungry in the first winter. A person fills the shelf and the build list apart.
3. **A garden half built for a year.** A fulltime family's own hours left it at stage 2; only the home had a "hire a crew" step.
4. **After the collapse** the shop is shut (`stores` 0.05) and the farm covers 35 percent of need in a year on 12 fields (seed 472, 3 adults and a boy, $1.4M in the bank): the pantry (749 days at the hit) was halved by the day-72 looters ("They took what they found") and again by day 91, then ran out at day 239. That one is the world doing what it is meant to do; what a person has left is the famine card (stretch rations, quota, neighbors) and field count.

### Built (game side first, `docs/DECISIONS.md` 2026-12-02 "Hunger")

- Food row: needs something growing **and** 30 days put by (or 90 days alone); under that it says how many days and offers the shelf (`foodNudge(s, 30)`, the same staples order) or a crew for a staked planting (`foodCrewNudge`).
- The famine plan card can come a second time in a year (120 days later, food out inside 30 days).
- Harness bot: food is its own order; the bot presses the Food row's buttons. `FOODROW=0` restores the old bot.

### Result

| Standard, 40 games per cell | wipes before | wipes after | hunger wipes before | after | people lost before | after | median days of food at the hit before | after |
|---|---|---|---|---|---|---|---|---|
| average | 9 | 8 | 4 | 5 | 28% | 30% | 534 | 825 |
| careful | 12 | 7 | 2 | 0 | 27% | 17% | 908 | 1,218 |
| walled | 10 | 7 | 4 | 2 | 27% | 23% | 807 | 986 |
| all 120 | 31 | 22 | 10 | 7 | | | | |

The before row matches section 9 (29 wipes, 11 hunger). Hunger went from 10 to 7 and total wipes 31 to 22, but 120 games cannot tell 31 from 22 with confidence (standard error about 4 games each), and hunger itself is 10 against 7. What is solid: the median pantry at the hit rose and the walled bot's 15 to 55 day starts are gone from the list. What is left (seeds 37, 172, 532, 247, 463, 472, 367 and walled 523): pantries of 300 to 900 days at the hit that were looted or eaten while the farm covered a third of the need; all after the shop closed. A harness bot that never adds fields past `fieldsWanted` is part of it; the game side offers the same levers a person has (famine plan, quota, neighbors, more fields).

### Walled against careful

In this run the two are level: before 10 against 12 wipes, after 7 against 7 (people lost 23% against 17%). Section 9's 80 extra games per cell (walled 25%, careful 15%) are not reproduced on these 40, and the food gap (walled 661 against careful 1,096 days at the hit, section 9) was the only concrete difference found; it narrowed (986 against 1,218). **No hide was added to the walled bot**: the in-game hide is the bunker (hatch, corridor, dorm, stores; `bunker_*` pieces), which a person can build, but section 9 already tried a four-room bunker on the fortress list on 80 games per cell and it did not move the gap (19 against 20), and the walled bot already chooses `hide` whenever it is outgunned and the card offers it (`STANCE.fortress`). Nothing in the game makes a bunker unbreachable (a hidden family can be found, `hidFound`), so a bot that retreated to "a hide that cannot be overrun" would have something a person cannot build; the bot is left alone. Pinned by `sim/crewNudge.test.ts` and `sim/operational.test.ts` (food row) and `sim/survivalCards.test.ts` (second plan).

**Not verified:** Cozy and Hardcore with the changed bot (the sim rules are unchanged for them; only the Food row text and the second famine plan reach them) and the ordering Cozy < Standard < Hardcore; the UI of the new row text on screen (no screenshots).
