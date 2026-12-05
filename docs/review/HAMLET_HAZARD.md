# Why late and hamlet-scale places die, and what changed (2026-12-05)

Brief: with the expert bot on Standard, 30 games, 20 years, `LONG_GAME_EVAL.md` found alive 73 / 60 / 53 / 43 / 30 / 17 percent at y1 / 3 / 5 / 10 / 15 / 20, Hamlet places surviving about 20 percent, Founded 2 of 30. Find why, make a well-played large place survivable without removing menace, tune what exists (no new mechanics), keep Hardcore punishing. Target: Standard y10 alive about 55 to 60 percent, Hamlet reach well above 20 percent.

Method: the same 30 worlds as `LONG_GAME_EVAL.md` (game indices 1, 4, ... 88, expert bot, `scripts/reviewSim.test.ts`, 20 years after the first hit), run first on current main (which already has the Standard lethality aid of #554, so year one reads 97 percent here, not 73), then one change at a time stacked on top, then the shipped code. Gate-by-gate logs (`LONGREV_GATELOG`, added to the harness) and the per-raid rows are in `docs/review/hamlet_hazard_data/`. Tables from `scripts/longGameAnalyze.py` and `scripts/hamletHazardCompare.py`. Outcomes diverge after the first changed draw, so a paired count is descriptive, not a test; one cell is n = 30 and the standard error is 5 to 9 points.

## 1. Read this first

- **Standard y10 alive went 43 to 57 percent (13 to 17 of 30, paired: 4 worlds dead to alive, 0 alive to dead); y3 60 to 70, y5 53 to 63, y15 33 to 37, y20 17 to 23.** Founded counted 1 to 3 of 30, Established 11 to 17. Fight deaths in wiped games fell from 208 to 90; wound deaths rose from 34 to 60 (the people who would have died on the line now die of the wound, or live).
- **Hamlet reach barely moved: 6 to 7 of 30 (20 to 23 percent). That target is missed.** Reaching 15 people is a growth question (the bot takes in about 30 percent of what it is offered, and 14 of the 25 wiped games never get past 6 people), not a survival one. See section 5.
- **Year one reads 83 percent against 97 (25 against 29 of 30).** Four small families that died at day 368 to 1,125 before die at day 320 to 350 now. It is a boundary effect (they were all lost to the same first waves), and y3 is up, but it is not an improvement and is stated here.
- **Cozy and Hardcore replay identically** (section 6). Every change is behind `difficulty === 'standard'`.
- Not fixed: the 14 small bot families (peak 4 to 6 people, no wall, no food) that make up more than half the wipes. That is bot behavior as much as a rule, and every lever that would save them (a smaller early wave, a free wall) changes the opening of the game. Owner questions in section 7.

## 2. Why they die (measured on current main, 30 games)

1. **The fight is the killer, and the lost fight is the worst of it.** 208 of 279 deaths in wiped games are fight deaths. 456 raids reached the gate: 337 were held (repelled or fled) and killed 149 of the household (0.44 a raid); 119 broke the line (breached or overrun) and killed 211 (1.8 a raid). Lost raids are 26 percent of raids and 59 percent of the dead. By crew size at Compound and Hamlet: crews of 5 or fewer kill 0.3 a raid, 6 to 10 kill 0.8, 11 to 20 kill 2.1, over 20 kill 1.8 to 5.0.
2. **One lost wave chains into the next.** A wave that broke the line started no rebuilding window (`recovery.ts`), so 90 of the 103 lost raids with a later raid were followed by another within 70 days; the median gap after a lost raid is 35 days. j10 (satellite loss, 20 people at peak) lost six fights in a row between day 502 and 909, 2 to 6 dead each, and never recovered the headcount.
3. **The wave clock ignores the thinning every random visit gets.** `encounters.cadence` says "after the first year the desperate have died, moved on or settled somewhere: the visits thin out (up to half as often by year three)", but under the wave clock the random visits are replaced by waves (`waves.ts`), whose lull only ever shrinks. 348 of the 456 raids at the gate are waves. A permanent collapse (a cyberattack, a satellite loss, an invasion) never reaches `LAW_END`, so its waves come at peak strength every 42 days for as long as the place lives: j25, j76 and j85 took 17 to 41 fight deaths in their last years.
4. **A second disaster opens at the first one's peak.** `gate.waves.n` carries across eras, so era 3 of j25 starts at wave 7 (crews of 21 to 26) with nothing counted down. This is why a place that had gone quiet for years was wiped in a few hundred days.
5. **Word gets out stops at 12 people** (`RECOVERY.FULL`), three short of a hamlet, so the one lever that sends families to a place that has lost people stops working at the stage where it is needed.
6. **A place of 15 cannot replace what the line costs.** At Hamlet the mean is 1.2 to 2.3 dead a raid for crews of 6 to 20, and arrivals come at 2 to 3 cards a year after year 3.

Not a cause: famine and cold. Late wipes after year 5 were 11 of 25 and 10 of those were fights; cold killed one cold-world game (j1, an ash winter) and hunger none.

## 3. What changed (all Standard only)

| # | Change | Where | Why |
|---|---|---|---|
| 1 | Standard `lull` 1 to 1.3 (Cozy 1.5, Hardcore 0.75 unchanged; a Standard civil war keeps its own 2.4) | `difficulty.ts`, `waves.ts lullOf` | waves come 30 percent less often at every stage; escalation is by wave count, so it also slows with time |
| 2 | The quiet between waves stretches up to twice as long from the second to the third year after the hit (`WAVE.THIN` = 1) | `waves.ts waveDue / nextWaveDay / thinOf` | the rule random visits already followed; a permanent collapse stops being a flat 42-day clock |
| 3 | A new era starts from half the waves counted (`WAVE.ERA_CARRY` 0.5, rounded up) | `waves.ts carriedWaves`, `eras.ts` | a second collapse is a new build-up, not the first one's peak |
| 4 | A wave that broke the line earns three quarters of a held wave's rebuilding window, and every window is 8 days longer per person the wave killed or took (cap 40) | `recovery.ts recoverDay / mourning` | stops the lost-wave chain; a place that buried people needs the time most |
| 5 | Word gets out to a place of up to 18 (12 elsewhere) | `recovery.ts RECOVERY.FULL_STANDARD` | the lever keeps working at hamlet size |
| 6 | A defender who would be killed in a fight is dragged to cover by the others and lives, gravely wounded: once per person; never a captive, an executed man, Cozy or Hardcore | `smallFamily.ts casualtyJudge / DRAG`, `battle.ts applyCasualties` | the same grave-wound mercy the small family already has, once per person at any size |

Save v131: optional `Needs.dragged` and `Recover.lostSeen` (pass-through migration; absent means never and read once). `waveStatus` and the Board read the same thinned schedule. The first raid on Standard is now about day 18 (14 times 1.3); `firstHour` reads it from the table.

Menace kept: waves still escalate to the same peak crew and kit, the first raid is four days later, not gone; the drag is once per person and leaves a grave wound (weeks out, and an untreated one kills, which is where the rise in wound deaths comes from); lost fights still kill and still lose the yard; Hardcore and Cozy keep the old clock.

Tried and dropped: a crew-size thinning by years since the hit (it never fired: each era resets the clock it reads, which is how cause 4 was found); a bigger word-gets-out rate and yearly cap (arm F, no measurable gain).

## 4. Before and after (same 30 worlds, expert bot, Standard, 20 years after the first hit)

Arms are stacked in order; every arm is its own full 30-game run (`rows_arm*.jsonl.gz`). The last row is the shipped code (differs from arm E only in the civil-war lull, which E had at 3.1 by the multiplication).

| arm | change added | y1 | y3 | y5 | y10 | y15 | y20 | Hamlet reached |
|---|---|---|---|---|---|---|---|---|
| before | main at 0086ace1's sim | 97 | 60 | 53 | 43 | 33 | 17 | 6 |
| A | lull 1.3, thinning, word to 18 | 83 | 63 | 60 | 50 | 37 | 20 | 7 |
| B | + calm after a lost wave and for the dead | 83 | 67 | 63 | 53 | 37 | 20 | 6 |
| D | + a new era starts from half the waves | 83 | 67 | 63 | 53 | 40 | 17 | 6 |
| E | + the drag (once per person) | 80 | 70 | 63 | 57 | 37 | 23 | 7 |
| F | E + word rate 0.08 and 5 a year (dropped) | 80 | 70 | 63 | 53 | 37 | 17 | 7 |
| **after** | shipped | **83** | **70** | **63** | **57** | **37** | **23** | **7** |

Shipped, in the layout of `LONG_GAME_EVAL.md` (percent alive, n = 30, count in brackets):

| measure | y1 | y3 | y5 | y10 | y15 | y20 |
|---|---|---|---|---|---|---|
| alive, before | 97 ± 3 (29) | 60 ± 9 (18) | 53 ± 9 (16) | 43 ± 9 (13) | 33 ± 9 (10) | 17 ± 7 (5) |
| alive, after | 83 ± 7 (25) | 70 ± 8 (21) | 63 ± 9 (19) | 57 ± 9 (17) | 37 ± 9 (11) | 23 ± 8 (7) |

| measure | before | after |
|---|---|---|
| reached Compound or higher | 16 | 17 |
| reached Hamlet | 6 | 7 |
| Established counted | 11 | 17 |
| Founded counted | 1 | 3 |
| wiped by the horizon | 25 | 23 |
| raids at the gate | 456 | 394 |
| battle death events at the gate (home side) | 360 | 395 |

Deaths in wiped games, before: 208 killed in a fight, 34 wounds, 23 other, 12 cold, 7 old age, 1 taken, 1 hunger. After: 90 killed in a fight, 60 wounds, 30 other, 19 cold, 7 hunger, 4 old age, 1 taken, 1 sickness. (The battle death events rise because a dragged defender is still a death event in the timeline; he is alive in the game.)

Honest limits: each arm is inside two standard errors of the one before it; what supports the stack is that the paired counts only run one way (y10: 4 worlds saved, 0 lost; arm A alone 2 and 0) and that each lever answers a measured cause. The drag is the largest single step (+4 at y10) and is also the most direct reduction of menace; if the owner wants it smaller, `DRAG.ON` is one switch and arm D (without it) read 53 at y10.

## 5. Hamlet reach: why it did not move

Peak head count per game, before: 14 games at 4 to 6, then 11 to 14 for nine games, 15 to 20 for six. After: the same shape. The 14 games that never pass 6 people turn away most arrivals under the bot's bed rule and are wiped by the first waves; the 9 games at 11 to 14 are 1 to 4 people short and are the ones a human would grow. The levers here keep people alive and keep word getting out, but arrivals taken did not move (245 to 251 of 754 to 830 offered). Reach is a growth-side question and needs a human-play measurement (the owner question in `LONG_GAME_EVAL.md` section 8.1 stands).

## 6. Cozy and Hardcore replay

30 games (15 Cozy, 15 Hardcore; game indices 0 to 47 that are not Standard; expert and walled bots; 5 years) on an untouched `git archive` of origin/main and on the new code: every record identical (ending, wipe day, alive, causes, cash, raids, deaths at the gate, wall at each raid) in 30 of 30.

## 7. Owner questions (mechanics not built)

1. **Small bot families are half the wipes.** 14 of 25 wipes peaked at 4 to 6 people, no wall, little food, wiped by waves 3 to 8 in the first 18 months. Would you accept an early-wave cap relative to the household (a wave never more than N times the people who can fight) or a free starter yard line? Both are new coupling the GDS does not name.
2. **A defender dragged to cover is still a death event in the Watch film.** The cutscene plays his fall and the aftermath shows him alive. The small-family mercy already did this. Do you want the film to show the man carried off, or leave it?
3. **Should the second era restart the wave count from zero** (not half) on Standard? Half keeps "a worse disaster", zero is the gentlest reading of the GDS "recovery into a changed world, then a new peacetime and a worse disaster".
4. **Should a place with a clinic or a medic turn more of its fights' deaths into wounds** (clinic kit piece exists; the bot never builds one)? Not built; it reads like a new mechanic.
5. **Waves never end in a permanent collapse** (`LAW_END` is never reached). Should a very long collapse (10 or more years with no law track recovery) stop sending waves on Standard?
6. **Hamlet reach** needs a human-play session before any growth lever (bed cost, arrivals after year 3, cash for the second cabin) is touched.

## 8. Reproduce

```
npm ci
# one game per run (j = 1, 4, ... 88), 20 years, Standard, expert bot, with the per-gate log
for j in $(seq 1 3 88); do LONGREV=1 LONGREV_FROM=$j LONGREV_YEARS=20 LONGREV_STYLES=expert LONGREV_DIFFS=standard LONGREV_OUT=rows.jsonl LONGREV_GATELOG=gates.jsonl npx vitest run scripts/reviewSim.test.ts; done
python3 scripts/longGameAnalyze.py rows.jsonl
python3 scripts/hamletHazardCompare.py docs/review/hamlet_hazard_data/rows_before.jsonl.gz rows.jsonl
```
