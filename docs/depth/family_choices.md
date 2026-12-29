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
@@TABLE@@
