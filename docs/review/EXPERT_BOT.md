# Expert bot: a competent bot against the old ones (measurement; no game rules changed)

Measured on `origin/main` at 7f8f73db (2026-12-03). A new bot style `expert` (`src/sim/fuzz/expertBot.ts`, strategy `expert` in `scripts/playtest.test.ts`) played the same 80 worlds as the old `careful` (prepper) and `walled` (fortress) bots: game index j in 0..119 with the Cozy third dropped, so 40 Standard and 40 Hardcore games per bot, 10 years after the first hit. With one style per run the same j gives the same region, lifestyle, disaster, peace length and seed for every bot, so the rows are paired on identical worlds. Raw per-game records: `docs/review/expert_bot_data/raw_{expert,careful,walled}.jsonl.gz`. Tags: **(bot)** a property of the scripted player, **(game)** a property of the rules, **(harness)** a measurement issue.

> **Correction (2026-12-03, `docs/review/SIM_REEVAL.md` section 5).** The y10 survival column (and the y5-to-y10 drop it showed, 55 to 14 percent at Standard) was an **analyzer** bug, not a game effect: `scripts/expertBotAnalyze.py` dropped every survivor whose run ended a few days short of day 3648 from the y10 denominator (the 10-year loop stops 3 to 39 days short of 3650), so only 4 of 29 or 31 survivors-plus-late-wipes were counted. Corrected y10 (same raw data, fixed analyzer): Standard careful 38, expert 32, walled 32 percent; Hardcore 5, 8, 10. y1, y3 and y5 were not affected. The numbers below are corrected; the attrition between y5 and y10 that remains (about 20 points at Standard) is real wipes (section 4 of SIM_REEVAL).

## 1. Read this first

- **The expert bot is not better than the old competent bots.** Standard survival y1/y3/y5/y10 (percent): expert 78/52/52/32, careful 82/57/55/38, walled 80/52/52/32, all within one standard error. Hardcore: expert 18/10/8/8 against careful 45/18/15/5 and walled 38/20/20/10. (bot, with a game reading in section 4)
- **Standard is lethal in years 1 to 3 even for a bot that stockpiles, fights by the odds and buys layered defense**: 43 to 48 percent of households are gone by year 3 for all three bots. No game reached Hamlet at Standard or Walled village anywhere, Founded was 0 of 240, and governance never ran. (game)
- **For a thinly defended household, hiding is at least as good as fighting at Standard and clearly better at Hardcore.** (game, section 4)
- **The old long-game survival figures in `SIM_FINDINGS.md` came from a harness with a clock bug** (section 6). (harness)

## 2. Survival and goals, paired (n = 40 per cell; the standard error is binomial, sqrt(p(1-p)/n), percent)

| difficulty | bot | n | y1 | y3 | y5 | y10 | Established | Founded | Hamlet | Walled village | median peak people |
|---|---|---|---|---|---|---|---|---|---|---|---|
| standard | careful | 40 | 82 ± 6 | 57 ± 8 | 55 ± 8 | 38 ± 8 | 12 ± 5 | 0 ± 0 | 0 ± 0 (-) | 0 ± 0 | 5.0 |
| standard | expert | 40 | 78 ± 7 | 52 ± 8 | 52 ± 8 | 32 ± 7 | 10 ± 5 | 0 ± 0 | 0 ± 0 (-) | 0 ± 0 | 6.0 |
| standard | walled | 40 | 80 ± 6 | 52 ± 8 | 52 ± 8 | 32 ± 7 | 18 ± 6 | 0 ± 0 | 0 ± 0 (-) | 0 ± 0 | 5.0 |
| hardcore | careful | 40 | 45 ± 8 | 18 ± 6 | 15 ± 6 | 5 ± 3 | 2 ± 2 | 0 ± 0 | 0 ± 0 (-) | 0 ± 0 | 4.0 |
| hardcore | expert | 40 | 18 ± 6 | 10 ± 5 | 8 ± 4 | 8 ± 4 | 2 ± 2 | 0 ± 0 | 0 ± 0 (-) | 0 ± 0 | 4.0 |
| hardcore | walled | 40 | 38 ± 8 | 20 ± 6 | 20 ± 6 | 10 ± 5 | 5 ± 3 | 0 ± 0 | 2 ± 2 (10.8) | 0 ± 0 | 4.0 |

Survival at year N is the share of games with an adult alive N years after the first hit (y10 corrected 2026-12-03: a survivor whose 10-year run ended within 60 days of the horizon counts as alive at y10). Established, Founded, Hamlet and Walled village are shares of all 40 games (Hamlet is 15 heads, Walled village 30 heads and a closed ring, `sim/stage.ts`). Across all 240 bot games the only one to leave the Homestead and Compound stages was one Hardcore `walled` game, which reached Hamlet at year 10.8 from game start.

## 3. How the games ended, and the raids that were played

| difficulty | bot | wiped | median wipe day (after the hit) | deaths in wiped games |
|---|---|---|---|---|
| standard | careful | 25 of 40 | 670.0 | 29 killed in a fight, 19 hunger, 15 cold, 14 other, 9 wounds, 3 taken |
| standard | expert | 27 of 40 | 471.0 | 82 killed in a fight, 27 cold, 27 wounds, 8 other, 3 hunger |
| standard | walled | 27 of 40 | 543.0 | 35 killed in a fight, 23 hunger, 15 wounds, 12 other, 6 cold |
| hardcore | careful | 38 of 40 | 316.0 | 66 killed in a fight, 22 other, 15 hunger, 10 wounds, 8 taken, 6 cold, 1 thirst, 1 old age |
| hardcore | expert | 37 of 40 | 122.0 | 94 killed in a fight, 8 wounds, 7 other, 3 taken, 1 cold |
| hardcore | walled | 36 of 40 | 280.0 | 49 killed in a fight, 22 hunger, 22 other, 6 wounds, 5 cold, 2 taken, 1 old age |

Wave stance chosen (share of raid waves, n waves): Standard expert defend 66 / parley 31 / hide 2 (n=262); careful 10 / 0 / 90 (n=306); walled 34 / 0 / 66 (n=298). Hardcore expert 19 / 73 / 8 (n=130); careful 0 / 0 / 100 (n=252); walled 2 / 0 / 98 (n=261). At Hardcore the expert is mostly offered only a parley (a white-flag demand) when the odds are bad, so it fights less there. (bot)

Raids played as battles, by stage (a hidden wave is not a battle, so hiding bots show fewer):

| difficulty | bot | stage | battles | mean crew | mean home dead | overrun+breached % | fled+repelled % |
|---|---|---|---|---|---|---|---|
| standard | careful | homestead | 62 | 4.5 | 0.47 | 23 | 77 |
| standard | expert | homestead | 298 | 8.7 | 0.62 | 28 | 72 |
| standard | expert | compound | 27 | 8.0 | 0.67 | 11 | 89 |
| standard | walled | homestead | 250 | 8.1 | 0.31 | 20 | 80 |
| standard | walled | compound | 3 | 5.0 | 0.00 | 0 | 100 |
| hardcore | careful | homestead | 27 | 17.2 | 1.67 | 81 | 19 |
| hardcore | careful | compound | 4 | 13.2 | 2.00 | 25 | 75 |
| hardcore | expert | homestead | 91 | 16.2 | 1.11 | 53 | 47 |
| hardcore | expert | compound | 3 | 11.0 | 2.00 | 0 | 100 |
| hardcore | walled | homestead | 56 | 14.9 | 0.82 | 45 | 55 |
| hardcore | walled | compound | 1 | 24.0 | 0.00 | 0 | 100 |

"Killed in a fight" is the harness's tag for any death on a day a battle was played, so it counts a fighting bot's deaths more than a hiding bot's (hide-stance deaths are mostly tagged "other"). Per-raid stance and outcome were not recorded in this run, so it cannot separate "died because it chose to fight" from "died in a wave that would have killed it anyway". (harness)

## 4. Does hiding beat fighting? (game finding)

Same worlds and starts, three bots that differ in stance, stockpile and defense:

- Standard: all three are level through year 10 (wipes 27, 25 and 27 of 40; y3 survival 52, 57, 52 for expert, careful, walled). A bot that fights 66 percent of waves does no better than one that hides 90 percent.
- Hardcore: the hiding bots do better early (y1 survival 45 and 38 percent against 18; median wipe day 316 and 280 against 122). Expert deaths are concentrated in wave 1 to 3 fights at the homestead (91 battles, mean crew 16.2, 53 percent overrun or breached, 1.1 home dead per battle).
- The synthetic raid matrix in `SIM_FINDINGS.md` shows a layered defense holding Standard waves, but a household must afford it first: a typical $300k start is spent on the house, fields and food by about day 140; a wrought-iron ring is about $54k per 100 world units, a steel wall about $257k, a guard about $62k a year. The expert's ladder was mostly built after the first waves had come.

Reading: with the current numbers, hiding is a rational answer for a small, cash-poor household; a bot that fights when the gate card says it can still dies about as often as one that hides at Standard and more often at Hardcore. That is a **game** finding, but it rests on one expert policy and on per-game, not per-raid, data. Treat it as a lead.

## 5. Governance, stage threat, Established and Founded

- **Governance:** 0 meetings, talks, tension, restless or departures in all 240 games (one `walled` Hardcore game set a form). Nobody reached the table size it needs. Exercising it takes the joiner volume of a hamlet (`GOV_STRESS=1` in `scripts/playtest.test.ts`). (bot or game: the bots never grew past 13 people; a human may)
- **Stage threat:** 298 Standard expert battles were at Homestead and 27 at Compound; nothing at Hamlet or above in any bot, so the crew effects of `stageAttention` at Walled village and Small town were not exercised. (bot)
- **Established:** expert 4 of 40 (Standard) and 1 of 40 (Hardcore); careful 5 and 1; walled 7 and 2. Founded 0 of 240. When reached it was counted a median 8.9 to 9.8 years after the hit, never in the first year.
- **QA helper (not player-facing):** `fastForwardTo(state, 'established' | 'founded')` in `src/sim/fuzz/expertBot.ts` moves the calendar to the threshold and sets the fed streak (and a second kin generation for Founded) so late-game surfaces can be tested without playing 12 or 20 years. It does not replay the years, so it must not be used to judge balance. The engine's daily hook `establishedDay` then counts it. Tested in `expertBot.test.ts`.

### Decision for the owner: Established counted from game start or from the hit

`establishedMet` (`src/sim/founded.ts`) tests `dayIndex / 365 >= 12` from the start of the game, not from the hit; Founded is 20 years from start the same way. The peace before the hit varies (the harness peace lengths put the hit 1.5 to 9 years in), so a family hit at year 9 is Established three years after the collapse, while one hit at year 1.5 needs 10.5. Nothing here changes the rule. Whether the goal should read "years since the collapse" (comparable across starts) or "years on the land" (the current wording) is a design decision for the owner. In this sample the choice changed no result (no game was hit after year 12 and none reached Established in the first year after the hit), so it is a rule-clarity question, not a balance one.

## 6. Harness clock bug (harness)

`scripts/reviewSim.test.ts` took "days since the hit" from `s.disaster.hitAt`. When the first era closes (about 400 days after the hit; the log shows "Era II begins") the game replaces `disaster`, so `since` goes negative: yearly checkpoints stop, `daysPlayed` freezes near 400, and `wipeDay` for a wipe in any later era is recorded as that early day. The long-game survival table in `SIM_FINDINGS.md` (Standard 63 / 20 / 20 / 20) came from that harness and is probably biased toward early wipes, so its y3, y5 and y10 values should not be compared with the ones here (the one-year balance harness halts at the era change and is not affected). Fixed with a `hit0` clock zero, so the paired runs above use the first hit as zero. The old Cozy cells were not re-run.

A second, separate measurement bug was found on 2026-12-03 in the analyzer (`scripts/expertBotAnalyze.py`, `alive_at`): it needed `daysPlayed >= 365 * y - 2` for a survivor to count at year y, but the harness loop stops at the first hit's day plus 3650 loop days and measures `daysPlayed` from the clock, so every 10-year survivor ended between 3611 and 3650 and most ended below 3648. Those survivors fell out of the y10 denominator (Standard careful 4 of 29 instead of 15 of 40). Fixed (a survivor that ran to within 60 days of its horizon is alive at every year up to it); corrected values are in section 2. See `docs/review/SIM_REEVAL.md` section 5.

## 7. The bot

`src/sim/fuzz/expertBot.ts` (pure, tested in `expertBot.test.ts`): `raidStance` (defend when `fightOdds` gives win >= 0.6 and lose-someone <= 0.4, or win >= 0.8; parley a talking crew; hide only when the crew would likely not find the place), `welcomeStance` (kin and joiners taken in while the table can be fed, stay kind cycled bed, rig, modular, own build, tent), `defenseTurn` (close ring; wall ladder chain link, wrought iron, barbed iron, steel by wave count and by wealth; guards once the wall is at its tier; dogs; tower upgrades; only cash above a reserve). The `expert` strategy builds house, water, garden, fields, coop and a lookout first, buys nine months of staples and a mixed armory, answers cards with the `careful` card policy and sets a council at vote stage. It hires no crews (the old bots do when rich). Limits: it never grew past a compound, it is untuned for the weekend lifestyle (little cash), and it does not use the starter-compound planner (needs the scene query from the Three.js layer).

## 8. Reproduce

```
LONGREV=120 LONGREV_YEARS=10 LONGREV_STYLES=expert LONGREV_DIFFS=standard,hardcore LONGREV_SHARD=$k/4 LONGREV_OUT=expert_$k.jsonl npx vitest run scripts/reviewSim.test.ts
# the same with LONGREV_STYLES=careful and LONGREV_STYLES=walled (paired on the same worlds)
python3 scripts/expertBotAnalyze.py 'expert_*.jsonl' 'careful_*.jsonl' 'walled_*.jsonl'
BALANCE=120 BALANCE_DIFFS=standard BALANCE_STYLE_LIST=expert BALANCE_ODDS=1 BALANCE_OUT=b.jsonl npx vitest run scripts/balance.test.ts   # one-year view
```

## 9. Recommendation: does Standard's year 1 to 3 need tuning?

By the test in the brief, yes. The expert bot lost 22 percent of households in year 1 and 48 percent by year 3 at Standard (careful 18 and 43, walled 20 and 48), above the 35 percent line, and 82 and 90 percent at Hardcore. Caveats: one policy per bot, 40 games per cell (standard error 6 to 8 points), and several starting lifestyles that begin with little cash. Levers to evaluate, none implemented:

1. Early-wave crew size at Standard (waves 1 to 3 reach 9 to 16 against a 4-person household): gentler first waves, or waves keyed to visible defense.
2. Cost of the first wall tier: a starter wall in the starter compound or a cheaper first ring, so the ladder exists before wave 1.
3. Post-hit income: the account stalls near zero, so guards and upgrades after the hit are out of reach.
4. Make the gate card decisive: if hide and defend have equal expected loss at the homestead stage, one of them is a trap.
5. Make the late game reachable: nothing past Compound happened in 240 games, so governance, stage threat, Established (about 10 percent) and Founded (0) are tested only by unit tests.
