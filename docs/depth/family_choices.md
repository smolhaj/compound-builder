# Two choices for the quiet years: a say in courtship, an apprentice year

Owner-approved 2026-12-29 (the two ideas of `quiet_spells.md`). Both build on what the family already did by itself: courting (`sim/lineage.ts`), traits and bonds, apprenticeships (`sim/schooling.ts`), the favor ledger.

## When a card may come
`sim/quietCards.ts` holds one clock for every such card: **`quietCardDue(s, day)`** says whether one may show today and `noteQuietCard(s, day, id)` starts the gap again. Quiet means peace (no warning, impact or
survival phase), nobody at the gate or on the way, no other card up, somebody home, 60 days since the last such card, 4 since any caller, 21 since a break-in or raid, 45 since a death or a taking, and past day 30. A
courtship goes before an apprentice: it will not wait. An unanswered card (no one at the desk) is answered by a steward after 3 days, or left alone after 7.

## A say in courtship (`sim/courtship.ts`, `familyChoices.ts`)
Asked once for each courtship of a grown son or daughter with a parent at home; both are 18 or older. How the two suit is the seeded match friendships use (`compat`, -1 to 1); with their traits it makes their own wish, D =
0.5 + 0.3 x match + 0.1 for each tender heart + 0.05 for each pair of steady hands - 0.05 for each worrier (0.15 to 0.9).

| answer | costs | what follows |
|---|---|---|
| Have them to supper | $40, or 3 canned where the shops are shut | goes well 25 to 95 in 100 (0.62 + 0.25 x match + 0.08 a cheerful one - 0.06 a worrier): the weeks left are halved, 2 hardware and 6 canned at the wedding, a warm start with the parents. If not: nothing changes |
| Give it time | the wait: x1.75, at least 30 days | they part 4 to 40 in 100 (0.45 x (1 - D)); else both are lifted for about two months and bring $500 or 8 canned |
| Warn them off | the bond | ends there 10 to 85 in 100 (1 - D): your child low for weeks and no courtship for a year. Else they marry on the same day, the parents and the newcomer at odds (a rival bond), or 10 to 40 in 100 move to town, where they join the relatives who may ask to come home |
| Leave it to them | nothing | as it always went |

They only move to town in a working peace, when they have no child on the place and three grown hands remain. Moving is not a death and is not counted or mourned as one.

## An apprentice year (`sim/calling.ts`, `familyChoices.ts`)
Asked once from the 14th birthday (up to 16 for a child who was that age in an older save or a long trouble). Each child hopes for one trade, fixed by the seed; learning that one is 25 percent faster.

| answer | costs | lessons |
|---|---|---|
| A grown hand (level 3 or better, two ahead; up to two offers) | the teacher works 5 percent slower for the year | 0.8 h a day for a year, worth what the teacher's skill makes it; on Standard also an ordinary apprenticeship |
| A neighbor on good terms | $120 in the favor ledger | 0.86 h a day for a year at 1.1, up to level 6; none while it is not peace |
| A season away (working peace only) | $900, and 90 days gone | 5 h a day at 1.3, up to level 7 |
| Let it come as it comes | nothing | none |

Away, a child is off the roll the way a drafted man is (`needs.left` with `awayUntil`), so nothing at home or on the road can touch them, and the run is not over while they are due. The morning peace ends, or no grown person
is left at home, they are home and well with what they had learned so far. The yearly 60 percent step a child takes in the household's best trade goes to the chosen trade until 18: the same number of steps, in a direction.

Save v164, all optional: `Person.calling`, `Lineage.courtRest`, the answer on a `Lineage.courting` entry, `GateState.quiet`, `Needs.awayUntil`.

## Before and after: 40 seeded games of 15 years
`scripts/familyYears.test.ts` (Surprise mode, six regions, 13 Cozy, 14 Standard, 13 Hardcore; a steward, a passive builder and a decent answer at the gate; family cards answered in a spread so that every answer is played). "Before" is the same
build with the cards off, which is `main` bit for bit (state hashes after 800 days on three seeds).

| | before | after |
|---|---|---|
| games (wiped) | 40 (32) | 40 (33) |
| mean days played | 3292 | 3287 |
| deaths in year 1 | 6 | 6 |
| deaths in all | 164 | 166 |
| median cash after year 1 | $139,159 (40 games) | $139,079 (40 games) |
| median cash after year 5 | $107,847 (29 games) | $118,358 (29 games) |
| median cash after year 15 | $360,559 (8 games) | $456,007 (7 games) |
| births | 18 | 17 |
| weddings | 17 | 15 |
| children grown | 40 | 40 |
| best skill at 18, mean | 6.45 | 6.28 |
| all eight skills at 18, mean sum | 22.1 | 22.4 |
| longest spell with no card, mean (worst) | 109 (169) days | 109 (172) days |
| most cards in any 30 days, mean | 9.7 | 9.6 |
| family cards | 0 courtship, 0 apprentice | 14 courtship, 72 apprentice |

| by level | Cozy | Standard | Hardcore |
|---|---|---|---|
| games (wiped) | 13 (8) to 13 (10) | 14 (11) to 14 (10) | 13 (13) to 13 (13) |
| deaths in year 1 | 0 to 0 | 2 to 2 | 4 to 4 |
| deaths in all | 50 to 58 | 61 to 55 | 53 to 53 |
| median cash after year 1 | $224,438 (13 games) to $224,812 (13 games) | $205,655 (14 games) to $205,655 (14 games) | $30,338 (13 games) to $31,966 (13 games) |
| median cash after year 5 | $177,332 (13 games) to $177,332 (13 games) | $74,212 (12 games) to $118,358 (12 games) | $67,652 (4 games) to $67,652 (4 games) |
| births | 10 to 11 | 5 to 3 | 3 to 3 |
| weddings | 9 to 10 | 8 to 5 | 0 to 0 |
| all eight skills at 18, mean sum | 21.6 to 21.8 | 25.2 to 25.4 | 13.8 to 14.0 |

**Reading.** Year 1 is untouched: the same six deaths, median cash within $100. Skills at 18 add up to the same (22.1 and 22.4 over the eight on the person) and lean more or less to the household's best trade; births and weddings are within one or two
of each other. Over 15 years deaths are 164 and 166. Cozy lost two more households and Standard one fewer; the games part ways as soon as one answer moves a dice roll and each arm has 13 or 14 games a level, so this neither shows a shift nor rules
out a small one. Cash at year 15 is the median of 7 or 8 survivors and says nothing. The longest spell with no card does not shorten (the road visitors already cap it at 105 days in peace): the new cards fall inside the calm years, about two a
game, 72 apprentice and 14 courtship. A match the family ended costs the son or daughter at most 4.5 points of morale (day 30), 3 at day 60, 1 at day 120 and nothing by day 180; low mood, stress and breakdowns do not move (pinned by a test).

The harness ran an earlier cut of this change. Since then only the wording, which neighbor is offered when a trade would show up twice, and the birthday on the day a child comes home have changed.
