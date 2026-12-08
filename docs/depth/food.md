# Depth: food and water

Tone: hard but learnable. Real consequences (a fouled water supply, a jar that did not seal, oil gone rancid in a hot house), but the game warns, a skill helps and a careful player stays ahead.

## What already existed (not rebuilt)
- `kitchen.ts`: pressure canning (lids, jars), water-bath for high-acid food only (the game refuses to offer the botulism route), drying, fermenting, curing, smoking, freezer, the cook's day, the table's morale.
- `crops.ts`: crop rotation, soil fertility, manure and compost, hybrid, heirloom and saved seed with vigor. `farm.ts`, `haying.ts`, `herd.ts`, `swine.ts`.
- `pantry.ts`: shelf lives by food type, spoilage, home-canned botulism odds, a cool store, mice. `foodAhead.ts`, the Farm tab's Food plan.
- `thirst.ts`, hand pump, wells, cisterns and rain, water jugs, trailer, tote, gravity filter, RO, filtration shed (`water.ts`, `utilities.ts`).
- Cooking is already a practiced skill (`skills.ts`).

## What was missing
1. Water treatment was one hidden rule: any firewood in stock counted as "boiled" for free, a filter wore only on creek water, and nobody could choose, see or run short of a method. No bleach, no sun, no safe-water readout, no cost for boiling a well that might be fouled.
2. A jar could not fail except by a fixed 4 % lid rate; the cook's skill did nothing for canning losses.
3. Heat did not touch the shelf: a hot summer and a cellar looked the same to oil, flour and nuts.

## Mechanics added (all in sim, tested, in the manual)
| # | Mechanic | Skill, time, stock | How it is learned | How it fails gently | Numbers |
|---|---|---|---|---|---|
| 1 | **Water treatment plan** (`sim/waterTreat.ts`, `sim/purify.ts`). Standard boils by default; the player picks boil, filter, bleach, sun or none on the Water page. | Fuel (firewood), cartridges, bleach, a clear day. | The Water page shows the source, what was done today, days of supply and the dysentery chance a day; the manual has a table. | Falls back down the list when the first method cannot run, and says so once; a plain warning when nothing can be done. | Boil 97 %, filter 90 %, RO 95 %, bleach 85 % (70 % in creek water), sun 75 %, shed 99 %. Wood 0.003 face cord (about 2.4 lb) a person-day, free on a powered kitchen. Creek source risk 1 (0.6 % a day), rain 0.25, well by its fouling, clean well 0. |
| 2 | **Bleach** (`water_bleach`, $5, Water shelf). | Stock; 0.0002 a person-day. | Shop card and manual; cloudy creek water eats the dose. | A cheap back-up when the wood runs out. | A gallon bottle: about 9,000 person-days. |
| 3 | **Safe-water readout and plan lines**. | Reads stock and fuel. | One Note, method buttons, supply days, chance of dysentery. | Warns under two weeks of supply. | -- |
| 4 | **Jar check** (`kitchen.jarCheck`). Standard only. | The cook's skill. | The log names the cause (wet rim, headspace) and says practice lowers it. | Only the failed jars are lost; nobody is poisoned. | 8 % of jars at level 0, 5 % at 3, 2 % at 6, floor 1.5 %. |
| 5 | **Warm-house spoilage** (`pantry.warmDay`). Standard only. | A root cellar, basement or bunker storeroom. | A log line while the heat lasts (at most one every 30 days), a manual note. | Oil, flour and the like age up to 60 % faster in a heat wave, 18 % in a desert summer; nothing else. | `(heatFactor - 1) * 0.6`. |

## Cozy and Hardcore
A save with no difficulty is Standard (`difficulty ?? 'standard'`, as everywhere else). Unchanged: `auto` is the old rule exactly (same chance, same tests), the jar check and warm aging do not run. A player can still choose a method on those difficulties and then the new rule applies.

## Interaction risks
- **Firewood is one pool.** Boiling (about 2.4 lb a person-day), canning and heating all draw on it and nothing is reserved for heat. A family that boils for a large household can burn through the winter's wood; the Water page shows days of supply and the fall-back (filter, bleach, sun) runs when the wood is gone, but heat has no such reserve.
- **A dark kitchen turns free boiling into a cost.** A powered kitchen boils on the electric range at no wood. If a raid seizes the generator or the grid fails, the kitchen goes dark and boiling is paid in firewood from that day.
- **No soap is a second cause.** The no-soap dysentery floor (0.0008 a day) stays even when the creek water is boiled: treating the water does not fix hygiene.
- The estimate before the daily step (`riskLeft`) uses the same pick as the step (`purify.pickMethod`): powered kitchen, reverse osmosis, the sun and the fall-back chain all count.

## Not done
Rain-catchment first-flush and cistern cleaning, solar-disinfection bottle logistics, a smoker or canner mistake that reaches the table as botulism, seed-saving and rotation (already deep), a separate cooking-skill course for water.
