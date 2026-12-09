# Cats, a vet, and letting a pet go (Standard rules; save v151)

Scope: cats (barn and house), mousing, cat food, a priced vet check, cat illness and aging, a stray card, and a hard "let it go" card for any pet (dog or cat) that is not old and is suffering. Code: `src/sim/catCare.ts`; UI `src/ui/CatsPanel.tsx`; picture `src/game/people/CatRenderer.ts`, `catGoals.ts`.

## Rules (all numbers are proposals)
- Shop good `cat` ($45): a vaccinated, wormed, fixed adult; max 4 kept; a fifth is refunded. Quick-buy never adds it (capped rule with `alt`, owned = living cats).
- Food: 250 Calories a day (a barn cat 60 percent of that: it hunts the rest). Kibble first (a 40 lb bag is about 250 cat-days), then scraps, same stores as the dogs.
- Mousing (every difficulty, but only when a cat is owned): working cats cut the existing mouse loss (`MICE_A_DAY`, about 20 percent a year on an exposed sack) and the seed and fresh losses: 1 cat -31.5 percent, 2 cats -49 percent, 3 or more -58 percent. A house cat is 0.7 of a barn cat; a hunter 1.25; a kitten, a sick or a hungry cat counts for nothing or half. Basis: cats are the standard farm answer to rodents; they cut numbers but never end them.
- Feed shed (Standard): a new loss of 0.017 percent a day of the feed bags (about 6 percent a year) when no traps are set; cats cut it by the same factor. This is the one change for a Standard run without a cat.
- Vet: clinic bill while the town is open ($65 exam plus $35 vaccine, $95 sick, $85 hurt, $25 worms, $60 chronic); otherwise 0.1 of a vet kit (the herd's rule, `herd.ts`) or 0.15 of the medicine shelf; vaccines only from the clinic or the shelf.
- Hard years (Standard): flu and panleukopenia when unvaccinated (3x), worms every 8 months, barn injuries, barn losses 7 percent a year (half with a guard dog), kidney disease from age 10 (chronic; fluids hold it 90 days), old age after 15. Cozy and Hardcore: none of it.
- Let-go card (Standard, `pet_letgo`, a seasonal-card kind raised by `gateDay`): a dog (not old) or cat (not old) with health under 30 and a sickness or wound of 40+ for 5 days. Three answers: let go (clinic $90 dog / $70 cat, else a dose of medicine), one more treatment (states the chance, "about N chances in 10", $140 / $110 or a vet kit or a dose), wait (returns in 14 days; death after 14+ days of suffering weighs 0.25 heavier). Old dogs have their own path in PR #633.
- Stray card (`stray_cat`, Standard, any season): take in (unvaccinated, 35 percent sick), a dish for a can (half stay), shoo.

## Replay identity
No `catLife` is written until a cat exists. `stray_cat` is left out of the seasonal weights unless the difficulty is Standard, so Cozy and Hardcore rolls are unchanged. The only change to a Standard run with no cat is the feed-shed loss.

## Merge notes
PR #633 (`barn_cat`, `GameState.cats`, `miceFactor` in `barnCat.ts`) overlaps. If both land, drop `barn_cat` for `cat`, fold the two `miceFactor`s into one, and keep `letGo` for old dogs beside the `pet_letgo` card.
