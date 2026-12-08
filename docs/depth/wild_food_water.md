# Wild food and water by biome (Standard only)

Geography decides how a family feeds and waters the place. This pass adds to what is already built; it does not replace it.

## Already in main (not duplicated)
- `sim/wildfood.ts`: big game, small game, fishing by region (`REGIONS[r].game`), seasons, tags, class-level game bars (`abundance`), thinning after the hit.
- `sim/wildlife.ts`: species per region, capacity per acre, `killShare`, `recoveryPerDay`.
- `sim/water.ts`, `utilities.ts`, `thirst.ts`: wells (hand-dug vs drilled by depth), spring (`SPRING_LPD`), roof catchment, creek hauling, filters, boiling.
- Smoker (`kitchen.putUpMeat`), snares and fishing gear are shop goods.

## Gaps this pass fills (`sim/landGives.ts`, pure, seeded)
1. **Foraging**: greens (spring), berries (summer), nuts (fall), mushrooms (spring and fall) by region richness (`FORAGE_RICH`), scaled by acres and timber. A day of effort (yesterday's Hunt hours, the same hours the hunt/fish/forage quota already boosts) yields kilocalories per hour by kind. Each kind has a "picked over" bar that refills slowly outside its season. Mushrooms carry a poisoning risk that falls with the best Hunter skill; a family with nobody at Hunter 2 skips them unless hungry.
2. **Overhunting memory**: `wild.pressure` (0..1) rises with every kill (more on a small place), decays over years. It caps how full the woods can get (up to 40 percent lower) and slows recovery (up to 60 percent). The existing class bars stay the truth; pressure is the long memory.
3. **Waterfowl**: fall and winter ducks and geese where the region has them and the place has a creek or pond (shotgun or .22, small-game license in peacetime).
4. **Trap line**: a shop good (`trap_line`, $140): a line of sets that catches small game and fur animals most days in fall and winter, more than loose snares, and takes a little of the small-game bar each catch.
5. **Water by terrain**:
   - Creek seasonal flow and quality: snowmelt runs high and turbid in snow regions (spring), low and clear in late summer; turbid creek water raises the odds of a sick belly when hauling untreated.
   - Spring seasonal flow (melt peak, late-summer low) and a **spring box** (`spring_box`, $450): cleaner, +25 percent flow, no sickness from the spring.
   - **Aquifer drawdown**: `wild.aquifer` (0.55..1). Each year draws a seeded wet or dry factor from the region's rain; dry years pull the water table down, wet ones refill it. A shallow or hand-dug well swings hard (and the hand-dug one can go dry); a deep drilled well (over 200 ft) swings little. The "deeper well" choice is the drilling quote already in the Land page, now with the reason to buy it.
6. **Land readout** (Land page, "What the land gives"): per season what is hunted, fished, trapped, foraged and the yield of a day of effort in person-days of food; the game on the place and how picked over it is; water sources (creek now, spring, well depth and cost, roof catch per 1,000 sq ft, aquifer level); the priced choices.

## Rules
- Standard only. Cozy and Hardcore skip every new hook (`landDepthOn`), so their games replay identically to main (tested by hashing a seeded run).
- State: `Wild` gains optional `pressure`, `forage`, `aquifer`, `poisoned`; lazily created. Save bump with a pass-through migration.
- US units in text; SI inside.

## Numbers (real-world anchors)
- Berries about 1.5 lb an hour at 200 Cal/lb, nuts about 1 lb an hour shelled at 1,500 Cal/lb after cracking, greens about 1 lb an hour at 100 Cal/lb, mushrooms about 1 lb an hour at 100 Cal/lb. Gatherable per acre per season (not the whole crop): nuts 5,000 Cal, berries 3,000, greens 1,500, mushrooms 600, times the region's richness.
- Roof catch: 0.62 gal per sq ft per inch of rain, 80 percent captured.
