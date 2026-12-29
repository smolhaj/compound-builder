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
