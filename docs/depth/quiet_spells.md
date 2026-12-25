# Long spells with nothing to decide

Question (after #861): a bot that presses the What to do now card went 690 to 1,150 days with nothing pressed. Is there really nothing to decide?

## How it was measured
`scripts/longCard.test.ts` with `QUIET=` writes every choice the game puts to the player, day by day; `node scripts/quietSpells.mjs` reads it. A **card** is a gate card, a
raid or a decision card (it stops the clock). Weekly asks (one every week, all difficulties, all phases) and the card's own buttons are counted apart. The bot answers
like a decent household (`GATE=fair`).

**The old figures were from a Free build.** The harness sets no mode, so no disaster ever comes, and it did not count the gate. On the same four seeds today the
card's buttons go 250 to 300 days unpressed, but on Standard somebody still came to the gate at least every 120 days.

## What a player met in a long spell, and what held the rest back
| when | what came | what did not, and the rule |
|---|---|---|
| **Hardcore, before the first hit (3 to 6 years)** | a weekly ask a week, 2 to 4 fall chores a year, a relative or neighbor asking for shelter 0 to 3 times a year, births and moves | friendly road visitors: `peaceRoadOpen` was shut to Hardcore, a gate that never opened. Spells of 395 to 1,005 days on ten seeds; over 2,000 in a Free build |
| Cozy, before the hit | the same, plus 3 to 4 road visits a year | the gap between visits (22 to 52 days x 2.2 x Cozy's 1.35) ran to 154 days: six spells of 121 to 143 days on two seeds |
| Standard, before the hit | 3 to 12 cards a year | gap up to 114 days, and three weeks of the year with no friendly kind in season (April 11 to May 4, June 25 to July 8, December 2 to 17), so a visit due then waited: up to 129 days |
| after the hit, any difficulty | 13 to 60 cards a year | nothing: no spell over 120 days |
| between eras | a road visitor every 15 to 25 days | nothing |

Other systems, by reading: raids and dilemmas wait for the hit by design; courtship and births happen on their own and ask nothing; peace projects open after year 1 once four
Settle-in goals are done and mostly open a panel; land sales are always open; a neighbor's sale needs a household in trouble and waits 150 days between offers; the weekly ask is answered by the
steward when one is hired.

## What changed (`sim/seasonalEncounters.ts`; no new card, no new state, no save bump)
1. Hardcore peace has the same friendly visitors as Standard, at Standard's pace (`roadGap`: Hardcore's faster raid clock does not speed them up). One condition in `peaceRoadOpen`.
2. No gap between peace visits is longer than 105 days (`PEACE_MAX`). This is what shortens Cozy.
3. A visit that would fall in one of the three empty stretches comes a little sooner, never sooner than 22 days.
4. A visit keeps 12 days clear of the last caller of any kind (`PEACE_APART`).

Nothing after the hit was touched: no raid, wave, dilemma or decision-card rule.

## Before and after, same seeds
| game | longest spell without a card | cards a year in peace (years 1, 2, 3) | busiest 30 days | cash at year 5 | ends on day |
|---|---|---|---|---|---|
| Free build, Hardcore Plains seed 1 | 1951 to **105** | 0 2 1 to 5 8 6 | 2 to 3 | $105k to $109k | alive to alive |
| Free build, Hardcore Plains seed 4 | 2102 to **105** | 3 1 0 to 7 6 7 | 2 to 4 | $131k to $142k | alive to alive |
| Free build, Standard Appalachia seed 1 | 113 to **105** | 4 8 5 to 5 8 6 | 5 to 5 | $250k to $250k | alive to alive |
| Free build, Standard Appalachia seed 2 | 121 to **105** | 4 5 11 to 4 6 12 | 6 to 6 | $250k to $250k | alive to alive |
| 3 y peace, Cozy New England seed 1 | 143 to **105** | 3 6 6 to 3 6 5 | 8 to 9 | $0k to $0k | 4082 to 4089 |
| 3 y peace, Cozy New England seed 2 | 125 to **105** | 3 4 7 to 4 5 7 | 8 to 8 | $12k to $2k | alive to alive |
| 3 y peace, Hardcore Appalachia seed 10 | 841 to **105** | 0 0 3 to 5 5 8 | 8 to 8 | - to - | 1310 to 1287 |
| 3 y peace, Hardcore Appalachia seed 7 | 875 to **105** | 0 0 1 to 4 6 6 | 10 to 8 | - to - | alive to alive |
| 3 y peace, Hardcore Appalachia seed 8 | 511 to **94** | 2 1 0 to 7 7 6 | 8 to 8 | - to - | 1111 to 1111 |
| 3 y peace, Hardcore Appalachia seed 9 | 606 to **101** | 0 1 0 to 5 6 5 | 8 to 8 | - to - | 1273 to 1273 |
| 3 y peace, Hardcore Plains seed 1 | 559 to **91** | 0 2 1 to 5 8 7 | 9 to 9 | $17k to $17k | 3245 to 3245 |
| 3 y peace, Hardcore Plains seed 2 | 1005 to **98** | 0 0 3 to 4 6 9 | 9 to 8 | - to - | 1460 to 1460 |
| 3 y peace, Hardcore Plains seed 3 | 585 to **105** | 1 3 2 to 5 8 9 | 8 to 8 | - to - | 1344 to 1344 |
| 3 y peace, Hardcore Plains seed 4 | 462 to **96** | 3 1 0 to 7 6 7 | 11 to 12 | $0k to $0k | alive to alive |
| 3 y peace, Hardcore Plains seed 5 | 950 to **105** | 1 0 2 to 6 6 7 | 8 to 8 | - to - | 1587 to alive |
| 3 y peace, Hardcore Plains seed 6 | 395 to **105** | 3 1 2 to 7 6 9 | 9 to 9 | - to - | 1272 to 1195 |
| 3 y peace, Standard Appalachia seed 1 | 113 to **95** | 4 8 6 to 5 8 8 | 15 to 16 | $2k to $2k | 3395 to 3401 |
| 3 y peace, Standard Appalachia seed 2 | 104 to **98** | 4 5 11 to 4 6 12 | 10 to 9 | $0k to $0k | alive to 7097 |
| 3 y peace, Standard Ozarks seed 3 | 109 to **105** | 5 11 12 to 6 10 14 | 10 to 10 | $8k to $9k | 4441 to 4388 |
| 3 y peace, Standard Ozarks seed 5 | 108 to **105** | 5 9 6 to 6 11 5 | 10 to 10 | $0k to $0k | 4038 to 3946 |
| 3 y peace, Standard Upper Midwest seed 6 | 105 to **105** | 11 6 9 to 11 6 9 | 12 to 12 | - to - | 1534 to 1534 |
| 3 y peace, Standard Upper Midwest seed 7 | 114 to **105** | 4 4 9 to 4 6 10 | 7 to 7 | $12k to $11k | 2974 to 2913 |
| surprise, Hardcore Plains seed 1 | 855 to **105** | 0 2 1 to 5 8 7 | 9 to 9 | $11k to $11k | alive to alive |
| surprise, Hardcore Plains seed 4 | 734 to **104** | 3 1 0 to 7 6 7 | 12 to 13 | - to $0k | 1820 to alive |
| surprise, Standard Appalachia seed 11 | 129 to **105** | 3 4 8 to 4 5 7 | 8 to 10 | $5k to $0k | alive to alive |
| surprise, Standard Appalachia seed 12 | 112 to **94** | 5 7 4 to 6 6 8 | 9 to 9 | $1k to $2k | 2288 to 2288 |
| surprise, Standard Plains seed 13 | 113 to **105** | 8 7 5 to 8 8 6 | 10 to 10 | $290k to $287k | alive to alive |
| surprise, Standard Plains seed 14 | 109 to **105** | 4 10 5 to 4 10 5 | 8 to 8 | $3k to $6k | 1857 to 2053 |
| surprise, Standard Pnw seed 15 | 107 to **105** | 4 7 6 to 4 8 7 | 10 to 10 | $0k to $0k | 2074 to 2074 |
| surprise, Standard Pnw seed 16 | 119 to **101** | 7 10 5 to 7 10 6 | 8 to 8 | $143k to $190k | alive to alive |

"alive" is alive at the horizon. "3 y peace" games have the hit fixed at day 1,095 (a harness slip made the first sweep run so; before and after are alike), "surprise" rolls it between
3 and 6 years. Free-build games keep a cash floor ($250k Standard, $100k Hardcore) as in #861; the others have none.

**Reading.** 50 spells over 120 days before, none after; the longest is 105 days. The busiest month averaged 8.6 cards before and 8.7 after (up by 1 or 2 in seven games, down in four; Free build
rose from 2 to 3 or 4). Nothing after the hit was edited: those games differ because an earlier card moves later dice. Wiped games: Cozy 1 of 2 both times, Standard 8 then 9 of 12, Hardcore 9 then
7 of 12; mean length 4,230 / 4,233, 3,221 / 3,204 and 1,932 / 2,003 days. Mean cash at year 3 (about the hit): Cozy $18.0k / $17.1k, Standard $25.7k / $25.2k, Hardcore $13.1k / $13.9k. At
year 5: Standard $42k / $46k, Hardcore $9.3k / $9.2k. Year 10: Standard $101k / $92k (3 games). Year 20, Free build: $437k / $475k and $958k / $797k. Food on hand at year 3 (8 games with the figure):
within 9 percent. One Standard game alive at 20 years before was lost in month 233 after. With 26 games that had a collapse this shows no shift; it cannot rule out a small one.

Not measured: Surprise games past 8 years, other regions, and a player who buys and builds by hand.
