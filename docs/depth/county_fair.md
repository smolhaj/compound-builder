# The county fair

Owner-approved 2026-12-29 (from the quiet157 owner question). `sim/countyFair.ts` (the year, the day), `sim/fairEntries.ts` (entries and the judge), `sim/fairParty.ts` (who goes),
`sim/fairState.ts` (the save record and the hooks), `ui/felt/FairCard.tsx`, `ui/FairSection.tsx`, `game/buildkit/ribbonDress.ts`. Save v165, optional `GameState.fair`.

## The year
- One date: the first Saturday on or after September 19. The notice comes 24 days ahead (as late as 6, if another card is up). No scheduler of its own; `fairAhead(s, days)` tells other quiet-year cards to keep clear.
- Peace only, before the first hit and between eras. A collapse or its warning, an epidemic, a storm over the grounds, a raid in the last 14 days, fever in the house, a lost roof or a death in the last 30 days calls it off with one log line.
- The first fair after a collapse says how many years it has been, names the family's dead among those read out, lifts everybody (5 points, 2 for those at home), warms the neighbors and goes in the chronicle. A year lost to weather does not count as one.

## The judge
Score (0 to 100) = 30 + 4.5 x the maker's skill + 25 x the thing itself (0 to 1) + the judge's day (-5 to +5). Under 48 no ribbon is given.

| the thing | read from |
|---|---|
| jar, cheese, bread | the item's age on the shelf; flour ground at home |
| honey, syrup, apples, pumpkin | this year's hives, run, fruit set (frost, pests, pruning), garden factor |
| knife | how far the smith's hand gives at the forge |
| blanket, mittens, candles | made on the place since the last one shown |
| animals | 0.45 condition, 0.2 no sickness in the pen, 0.35 breeding (`breedingLines` grade, or champion services won) |

Rivals are the households still at home (better in what their place is good at, absent when burned out, sick or hostile) and two families from across the county. Each has a fixed hand of 53 to 75,
+8 in its own line, a slow rise and fall of 8 points over 6 to 11 years, and a day of 4. Cozy takes 4 off them, Hardcore adds 3.

## What it pays
Gate $8 a head, $5 an entry ($10 an animal), gas. Blue, red, white: $25, $15, $8; animals $60, $35, $20; best of show $75 more. A blue in food or handwork gives a sack of heirloom seed; a blue animal gives a breeding
service (two kept births for goats and cows, champion blood for the rest). The table sells $70 for food that costs more at the store. Mood: 3 for going, 8, 5 or 3 for the maker.

## Hooks
`metAtFair(s, personId, days)`: this person met other young people at a fair. `fairAhead(s, within)`. `ribbonWall(s, n)`: the ribbons to hang.

## Balance
40 seeded 15-year Surprise games before and after, same seeds (Cozy New England 1 to 5 and Plains 6 to 10; Standard Appalachia 1 to 5, Upper Midwest 6 to 10, Ozarks 11 to 15, Pacific Northwest
16 to 20; Hardcore Plains 1 to 5, Appalachia 6 to 10), played by the bot of `scripts/longCard.test.ts` with a steward (`GAME=surprise GATE=fair YEARS=15 QUIET=...`), read by `scripts/fairBalance.mjs`.
Both arms are at the commit before the fair (a8c62f32) plus, for "after", the fair. Cash and mood compare a game with itself at the years both reached.

| games | cash y3 / y5 / y10 / y14, mean | mood, mean of years 1 to 14 | deaths a game | wiped by year 15 | days lived, mean | longest spell with no card, median (worst) | with nothing at all, median | fairs a game | ribbons (blue) a fair | net cash a fair |
|---|---|---|---|---|---|---|---|---|---|---|
| cozy (10), before | $43.3k / $19.7k / $91.7k / $153.2k | 67.3 | 13.0 | 5 | 4812 | 105 (162) | 8 | - | - | - |
| cozy (10), after | $43.1k / $20.4k / $95.7k / $158.3k | 68.4 | 12.5 | 4 | 5221 | 105 (123) | 8 | 6.8 | 2.3 (2.1) | $43 |
| standard (20), before | $37.0k / $42.2k / $69.3k / $91.4k | 70.9 | 11.7 | 16 | 3173 | 105 (106) | 8 | - | - | - |
| standard (20), after | $36.2k / $40.8k / $53.7k / $111.4k | 71.1 | 12.0 | 16 | 3251 | 102 (106) | 8 | 5.5 | 1.6 (1.1) | $15 |
| hardcore (10), before | $9.8k / $17.9k / $13.3k / - | 74.2 | 11.3 | 9 | 2522 | 105 (105) | 8 | - | - | - |
| hardcore (10), after | $11.3k / $17.5k / $13.2k / - | 74.1 | 10.5 | 10 | 2105 | 102 (105) | 8 | 3.6 | 1.5 (0.9) | $5 |
| all (40), before | $31.7k / $31.5k / $74.6k / $128.5k | 70.1 | 11.9 | 30 | 3420 | 105 (162) | 8 | - | - | - |
| all (40), after | $31.7k / $30.9k / $71.2k / $139.5k | 70.5 | 11.8 | 30 | 3457 | 104 (123) | 8 | 5.3 | 1.8 (1.4) | $22 |

40 pairs; best of show 44 times; an empty house gone through 0 times.

**Reading.** A fair nets $22 on average ($5 to $43), one day a year. Mood moves by half a point, deaths and wipes stay where they were (30 of 40 games end in a wipe both times, by a bot that does not
play well). Days lived differ pair by pair because a card moves later dice: 18 games lasted longer, 11 the same, 11 shorter; one Hardcore game lost 4,020 days and one Cozy game gained 3,551, so
ten games of a difficulty cannot show a small shift. The longest spell with no card is unchanged on the median, and Cozy's worst fell from 162 to 123 days. The steward always leaves somebody home, so the empty-house
risk was never met in these games. Best of show came 44 times in 213 fairs: a good cook in a long game wins often, for $75.
