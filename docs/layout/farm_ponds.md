# Farm ponds that do something

Owner, 2026-12-24: "Ponds are useful" (stock water, some fish, water to fight fires with). Ponds came as scenery with layout 139
(`regions139.md`); this gives them rules. Code: `src/sim/farmPond.ts`; tests: `src/sim/farmPond.test.ts`.

Two limits hold everywhere: **a pond never makes an outcome worse, and it is never better than a creek on the place.** The creek had
no stock-water or fire rule, so it gets the same two (a pond that waters goats beside a creek that does not would break the second).

| | What | Where it plugs in | Creek | Off when |
|---|---|---|---|---|
| Stock water | The Livestock chore grows 15 percent slower; the coop's 2.6 gal a day comes off the household's use | `daily.ts choreRates`, `utilities.ts` | same | drought, fallout in the water, ice on the pond |
| Fish | A second, small chance of a catch (0.05 a day at full stock, against 0.15 for a creek and 0.06 for the walk to a neighbor's), from the pond's own stock | `wildfood.ts wildDay` | more | no gear or license, fallout, skim ice; half through hard ice |
| Fire, set by raiders | +0.06 an hour with no well or tank, +0.03 on top of one; half of that past 300 ft, nothing past 900 ft or with nobody there to carry it | `raidFire.ts firePower` | same | drought; half under ice |
| Wildfire (Standard) | A family that stays: up to 10 percent off a building's burn chance | `fireResponse.ts fireMult` | same | as above |
| Ducks (Standard) | The land page already said "no creek or pond on the place" | `landGives.ts waterfowlHere` | same | |

**Fish stock.** `Wild.pond` (0.05 to 1; optional, save v162). A catch takes 0.08; it grows by `0.01 a (1 - a)` a day (half that when the
stores are shut and others come with nets). A drought leaves a fifth of it and an ash winter three fifths, the same blows the creek's
fish take. The pond's chance is cut so that pond and creek together never pass what a full creek gives in a day.

**Not done on purpose.** The pond is not drinking water and does not water the garden: the dug `pond` from the Build menu, with its liner and
standpipe, does that. A hauled bucket still comes from the creek. The listing price does not move.
