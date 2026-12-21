# Dormant systems: why they never fired in the balance pass (2026-12-17)

Brief: the combined balance pass on main (200 one-year balance games, 99 ten-year review games) saw governance, recipes, parley cards, party joins and chain asks fire never or almost never. This note traces each to its gate, says whether a player can reach it, and separates the bot's choices from the game's rules. Nothing here changes difficulty or economy; the one code change is a panel-visibility fix (section 8).

Classes: (a) harness artifact (the bots never choose it; fine), (b) player-reachable but gated tightly, (c) unreachable bug.

## 1. Summary

| system | measured (balance 200 games, 1 yr / review 99 games, 10 yr) | class | cause in one line | fix or proposal |
|---|---|---|---|---|
| Governance: lines, tension, meetings, talks, forms, split days, restless, left | tension in 1 of 200, then 0 of 99 in every counter; peak household 13 in 99 long games, max stage Compound (19 games) | (a) for meetings, talks, forms; (b) for the whole system's reach | everything is behind `atVoteStage` = 15 living heads; no bot passes 13; the bot also never raises it (see 3) | proposal P1 (owner: difficulty). No code change |
| Recipes (12 trade-chain recipes) | 1 of 200 games (10 runs); 0 of 99 | (a) bots; plus a small (b) discoverability gap, fixed | every recipe needs equipment or livestock the bots never buy; the panel hid itself until a recipe could already run | fix F1 (panel shows when the family owns a mill, oven, forge or sawmill). Proposal P2 for a nudge |
| Parley card (neighbor grudge `parley`) | 0 of 200 (grudges did occur in 19 games, all careless) | (a) | the only bot that lets a grudge grow (careless) never parleys; the bots that parley repay first, so no grudge exists | none (nothing to fix) |
| White-flag choices (`flag_pay`, `flag_bluff`, `flag_shoot`) | `flag_pass` 35, `parley` 245 and `pay` 76 chosen in 99 long games; `flag_pay`, `flag_bluff`, `flag_shoot` 0 | (a) | the bots pick the first stance, `parley` or `hide`; the buttons exist | none |
| Party joins taken | 0 of 18 offered (99 long games); 8 offered, 0 taken in 60 new 1.5-year games | (a) for taking; the offer itself is (b) by design | the prepper and fortress bots turn a party away unless their own fields cover a year; the offer needs 3 free beds and 30 days of food (45 until 2026-12-18) | none; proposal P3 only if the owner wants more parties |
| Chain asks (threat chains) | 0 of 200 (365-day horizon); 23 asks in 14 of 99 ten-year games (cozy 13 in 8 of 34, standard 8 in 5 of 32, hardcore 2 in 1 of 33) | (a) for the balance harness; the long-run rate is the design | the first roll is one year after the hit and then once a year, only while the world has not recovered | none; see 5 for the rate |

Hamlet reach is the one number that moves most of this (15 heads). It is a difficulty and economy question (docs/review/LATE_GAME.md and HAMLET_HAZARD.md already measured it: 0 of 240 expert-bot games at Standard), so it stays a proposal.

## 2. How this was measured (commands, seeds)

Raw data: the balance pass files in `/tmp/claude-0/balance1/` (`out/b.*.jsonl`, `long/*.jsonl`), summarized in its BALANCE_PASS.md section 5. New measurements use `scripts/dormantProbe.test.ts` (added here; off unless `DORMANT=` is set). It derives game i exactly as `scripts/balance.test.ts` does (seed 5000 + i, same cell and bot style), so game indices match the balance pass.

```
DORMANT=recipes DORMANT_N=15 DORMANT_OUT=/tmp/r.jsonl npx vitest run scripts/dormantProbe.test.ts   # games 0..14, every 10th day of a year: why each recipe cannot run
DORMANT=chains  DORMANT_N=36 DORMANT_YEARS=2.4 DORMANT_OUT=/tmp/c.jsonl ...                          # games 0..35: the state at each year's threat roll
DORMANT=joins   DORMANT_N=60 DORMANT_YEARS=1.5 DORMANT_OUT=/tmp/j.jsonl ...                          # games 0..59: every party offered, with what the bot saw
DORMANT=gov     DORMANT_N=6 DORMANT_FROM=6 DORMANT_OUT=/tmp/g.jsonl ...                              # games 6..11 with GOV_STRESS=1 (hamlet of 15 at day 30): meetings, tension, leave risk
```

Aggregation is a few lines of `node -e` over the JSONL (fields are in the probe). Wall times on the shared box: 90 s, 150 s, 10 min, 5 min.

## 3. Governance (sim/governance.ts, sim/rules.ts)

Gate chain, in the order a game meets it:

1. `governanceDay` returns at once unless `atVoteStage(stageNow(s))` (`governance.ts:270`, and `linesView`, `airProblem`, `governanceNote` the same), and `VOTE_STAGE` is `'hamlet'` (`rules.ts:86-88`). A hamlet is 15 living heads (`stage.ts:26`). The house rules and form of government vote (`rules.ts:104`, `rules.ts:269`) are behind the same gate.
2. A line exists only while each side has two grown people (`GOV.minSide`, `governance.ts:42`, `sidesOf`).
3. Tension drifts to a target built mostly from a 25-point mood gap between the sides (`lineTarget`, 0.7 weight). Uneasy is 35, split 65 (`GOV`, `governance.ts:39-50`).
4. Restless needs a leave risk of 55 (`GOV.riskRestless`, `governance.ts:50`, `governance.ts:302`); the risk comes from mood under 40 (2 points a point), the smaller side of an uneasy (+12) or split (+30) line, a newcomer's loyalty under 50, a worrier (+6), minus friends and partners. Nobody leaves if it leaves fewer than four grown (`minGrown`).

Measured: peak living heads in 99 ten-year games, median 5, max 13; 80 games never left Homestead, 19 reached Compound (8 heads), 0 reached Hamlet. The expert bot's own 240-game sweep reached Hamlet once (docs/review/EXPERT_BOT.md section 5). So gate 1 is never open in the harness.

Is the system itself alive once the gate is open? `GOV_STRESS=1` (`scripts/playtest.test.ts:466`, `cardBot.ts` `stressHamlet`) forces 15 heads at day 30 after the hit. The probe on games 6 to 11 (one bot of each of average and careful, three difficulties) and the earlier run on games 6 to 15 gave:

- tension rose in every game (max 12 to 42); one game crossed the uneasy line (35), and 6 meetings were held in that one game; the careful bot set a council in 4 of 10 games;
- 0 restless, 0 departures, 0 split days. The highest leave risk any grown person reached was 13 to 37 (game 7, Standard average, held 335 hamlet days at a peak of 13; game 10 reached 37), below the restless bar of 55; the lowest mood anyone had was 43 to 59.

So even at hamlet size, well-fed households sit far from the restless bar. It is not a bug: `governance.test.ts` drives each branch (`telegraphs for a week, a talk turns it`, `a partner and children leave together`, `a hamlet runs 120 days under every form`), and the Family-tab panel (`ui/GovernancePanel.tsx`, wired in `ui/Hud.tsx:496`; buttons call `airIt` / `talkItOver` through `store/gameStore.ts:1083,1092`) and the Field Guide (`docs/MANUAL.md` "People who leave") both exist.

Class: (a) for meetings, talks and forms (the bots cannot act on a table that is not there; the cardBot's `govTurn`, `cardBot.ts:155-169`, does act once it is), and (b) for the system as a whole: it is reachable only at 15 heads, and at that size it still needs real unhappiness (mood under 40, or a 25-point gap) to produce restless people. That is a design statement; the pass should not read "0" as "broken".

Proposal P1 (owner, difficulty): if the table should matter earlier, lower `VOTE_STAGE` to `'compound'` (8 heads; 19 of 99 long games reached it, median about 2 to 3 years in) and give `minGrown` room (it is 4, and a place of 8 has 5 to 6 grown). Expected effect: lines and meetings appear in about 19 percent of long games instead of 0; restless stays rare (needs mood under 40); morale costs (`GOV.moraleSmall` 0.8 / 2) then apply to small places, so it reads as a small difficulty increase for those. The rules vote and forms move with the same constant, so the votes (`VOTE_GAP_DAYS` 30, `RULE_GAP_DAYS` 90) would run in 8-person places too. Do not do this without the owner's call.

## 4. Recipes (sim/tradeChains.ts)

Probe, games 0 to 14 (every bot style, three difficulties; 15 games x 36 samples each):

| recipe | first thing missing (share of samples) |
|---|---|
| mill | needs a grain mill (Shop, Food): 100% |
| bake | needs a wood oven (Build, Food): 100% |
| saw | needs 8 logs: 99%; needs a working saw: 1% |
| shear | needs sheep: 100% |
| spin / weave / knit | wool, yarn: 100% |
| candles / soap | needs lard (butcher a pig): 100% |
| resole | needs lard: 66%; needs hardware for tacks: 34% |
| forge / mend | needs a forge: 100% |

No recipe could run in any sampled day of any of the 15 games (made: none). Each is blocked by something the bots never buy or build (a hand mill, an oven, sheep, a pig, a forge, logs felled for the purpose): `tradeChains.ts:220-266` (`problem`). The cardBot runs every recipe that can run (`cardBot.ts:245`, not for careless) and made 10 in the one game that had the kit. Logs can only be felled by the family's own work (`stalls.ts:208`), which no bot orders for lumber.

Reachability for a player: every input is on a shelf or a build menu (the hand mill is a shop good, `shopQuickBuy.ts:71`; the oven and forge are buildings; sheep and pigs are livestock) and the Field Guide documents the chains (`docs/MANUAL.md` "Trade and production", line 2540). Class (a).

One small (b) found: the panel hid itself until a recipe could already run (`chainsRelevant`, `tradeChains.ts:510`). A family that had just bought a mill but had no wheat, an oven with no flour, or a forge with nothing to melt saw nothing, so the lines that say "needs wheat" never showed to the person who most needed them. Fixed (F1, section 8): owning a mill, oven, forge or sawmill is enough.

Proposal P2 (owner, content, not difficulty): a one-line guidance card ("The mill and the oven turn the wheat in your pantry into bread you can sell") once a family has a finished home, wheat buckets and no mill. Expected firing: most prepper families hold wheat buckets, so a majority of games would see it once. Left out because `guidance.ts` card priorities are the owner's.

## 5. Chain asks (sim/threats.ts, sim/threatChains.ts)

Gates: `threatsDay` runs once a day (`lineage.ts:377`). A chain starts only at the yearly roll, which needs a year after the hit (`THREAT_AFTER_HIT`, `threats.ts:31, 45, 54`) and falls in autumn (`rollDoy`, `THREAT_FROM_DOY` 250 plus up to 40). Cozy rolls only `trade_turn` (`threats.ts:120`, `TRADE_ODDS` 0.3, or 0.2 once the world has recovered, `threats.ts:35, 115`), and a trade chain needs a household at home with disposition 20 or more (`threatChains.ts:244`). Standard and Hardcore roll a real threat at `THREAT_ODDS` x k = 0.15 to 0.7 and fall back to the trade roll. No new chain starts while one is open (`startChain`, `threatChains.ts:236`), a chain has two asks about a year apart (`RETURN_DAYS` 320), and an era that closes ends the window (`eras.ts:52`).

So the balance harness (one year after the hit, `balance.test.ts:98`) cannot see one by construction: 0 of 200 is the horizon, class (a). In the 99 ten-year games 23 asks fired in 14 games. Probe on games 0 to 35 (2.4 years): 14 rolls happened in all 36 games (most games died, or ended an era, before a roll year), 4 started a chain (29 percent of rolls, close to the formula: 0.30 for Cozy, 0.35 + 0.65 x 0.3 for Standard); 3 of the 14 Cozy rolls found no household with goodwill 20 or more (the pool empties as help goes unrepaid). Per eligible roll the rate is as designed; per game it is low because few games live past year 2 in an unrecovered world (survival at y2: 62 percent overall, 24 percent on Hardcore).

Class: (a) for the balance run, working as designed in the long run. No change. If the owner wants more asks in Cozy, the cheapest lever is the `n.disposition >= 20` pool (`threatChains.ts:244`) or `TRADE_ODDS`; both change how much help and goodwill the game demands, so not touched.

## 6. Parley cards (sim/neighborGrudge.ts)

"Parley" in the balance log is the neighbor-grudge parley (`parley` in `neighborGrudge.ts:75`, button in `ui/WorldPanels.tsx`). It exists only while a household holds a grudge (`parleyProblem`, `neighborGrudge.ts:60`: grudge stage 1 or more, set by a debt of `GRUDGE_DEBT` $250 unpaid `GRUDGE_DAYS` 120 days, `neighborGrudge.ts:24`). In the 200 balance games 19 games reached a grudge (max stage 3 in 17), and every one of them was the careless bot, which has no neighbor policy (`cardBot.ts:225`: debts, repays and parleys are for careful and competent only); the careful and competent bots repay eagerly (`cardBot.ts:229-231`) so a grudge never forms for them. Parleys: 0 of 0 opportunities that a bot with a policy had. Class (a); the button, test (`neighborGrudge.test.ts`) and the stress setup (`CARDS_STRESS=1`, `stressDebt`) cover it.

The raid-side white-flag choices (`parleyChoices.ts`) do fire: `parley` 245, `pay` 76, `flag_pass` 35; `flag_pay`, `flag_bluff` and `flag_shoot` are never picked because every bot takes `k[0]`, `parley` or `hide` (`playtest.test.ts:174-185`). Class (a).

## 7. Party joins (sim/newcomers.ts, scripts/playtest.test.ts)

A party (church group, work crew, travelers) is offered only when the place has 3 free beds and 30 days of food (was 45 until 2026-12-18, owner decision) and between 3 and 39 heads (`GROUP_READY`, `groupReady`, `newcomers.ts:270-275`; documented in the Field Guide, `docs/MANUAL.md` line 2387). It is then one of the stranger kinds by weight (`church_group` weight 6, `newcomers.ts:250`).

Probe (games 0 to 59, 1.5 years): 8 parties offered, every one in a careful-bot game (the bots that stockpile food, the only ones with 45 days and free beds), 0 taken. The decision is the bot's rule, not the game's: the prepper and fortress arrival rule is `foodCovers(s, n, 1.25) && roomFor(s, n) > 240 ? 'trial' : 'turn_away'` (`playtest.test.ts:181, 184`), and `foodCovers` also requires the fields to grow a year's food for everyone (`playtest.test.ts:159`). The offered parties had 125 to 1,587 days of stored food and 3 to 5 people at home, and still failed on the field term (no bot builds enough fields in year 1). The expert bot, which admits parties on a year of stores, took 20 of 41 offered (`docs/review/LATE_GAME.md` line 30). Class (a).

If more parties are wanted in ordinary play the lever is `GROUP_READY.BEDS` or `FOOD_DAYS` (proposal P3: `FOOD_DAYS` 45 to 30 would roughly double offers to families that have 3 beds; this adds heads, which raises food demand, so it is a difficulty change).

## 8. Fix in this PR (F1)

`chainsRelevant` (`src/sim/tradeChains.ts`) now also returns true when the family owns a finished mill (hand mill or mill house), oven, forge or sawmill. Test: `tradeChains.test.ts` "shows the panel as soon as the family owns a mill". No state change, no save bump, no difficulty effect (it only shows a panel that already exists), no new player words, so the manual is unchanged.

Nothing else qualified as (c). No difficulty or economy number is changed; P1 to P3 are for the owner.

## 9. What would settle the open question

The numbers above say the late game is where all of these live (hamlet reach, parties, long-run chains), and the bots stop short of it. A human-play measurement of how often a place reaches 15 heads in 5 to 8 years is still missing (docs/review/LATE_GAME.md line 36); without it P1 cannot be sized.
