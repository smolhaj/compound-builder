# Regions and seasons feel (design note, 2026-12-08)

Goal: the eleven regions already differ in numbers (`sim/regions.ts`) and in world (`game/region/regionWorld.ts`, `engine/world/season`). This pass makes the difference readable on screen and in the buildings, without new mechanics.

There is no Gulf region in the game (the eleven are Mountain West, Appalachia, Desert, North Woods, Plains, Pacific NW, Upper Midwest, New England, Ozarks, Hill Country, Rust Belt). A stilt house stays out of scope until a coast region exists (logged in BACKLOG).

## 1. Planting guide (Farm, Season page)
Pure module `sim/regionCalendar.ts`, from the effective region (`regionFor(site)`, so slow climate shifts show), never from state: no save change.
- Header: last spring frost and first fall frost (day of year, "half of years are later / earlier"), frost-free days, USDA zone.
- Windows, each a bar on the month grid with a plain line: Fields sown (the family's own window, `sowWindow`), potatoes, dry beans, wheat, cool garden crops (peas, greens), warm garden crops (tomato, squash, corn), fall garden and garlic.
  They are derived from the frost dates and the region's heat (`julyHighF`), rain and cold, so each region gets its own shape: a 100-day Mountain West season starts tomatoes under cover; Hill Country plants cool crops in fall and late winter; the North Woods has no room for dry beans after mid June.
- "What fails here": 2 to 4 plain sentences per region (hand written from the region numbers and sources in `regions.ts`), plus rule-driven ones (short season, hot summer, wet, dry, late frost risk).
- Markers on the year: last frost, first frost, thaw and mud, first snow.
- No gameplay effect. The sim's single sowing window is unchanged; the guide says which crop is best early or late inside it. (Owner rule: gameplay effects Standard-only and small; none is needed to make the guide true, so none is added.)

## 2. Regional building style (build kit)
Variants of existing pieces, procedural geometry and materials only. Hook: `BuildOpts.region` (set by `HomesteadWorld.addStructure`, kept by `_rebuild`) and `Parts.add`, which swaps a kit piece's roof material on the `roof` layer and its siding on the `walls` layer for the region's own (`game/buildkit/regionStyle.ts`, pure table, tested). The same piece, the same footprint and the same draw-call count: only which material id a mesh uses changes, so no budget moves.

| Region | Roof | Siding |
|---|---|---|
| New England | slate | white clapboard stays (lap_white), board and batten on outbuildings |
| Desert | grey standing seam metal | adobe |
| North Woods | cedar shake | log |
| Pacific NW | cedar shake (mossy) | board and batten |
| Mountain West | sod roof (grass and earth on timber) on sheds and cabins, green metal on houses | timber lap |
| Appalachia | weathered rust tin | board and batten |
| Ozarks | rust tin | timber lap |
| Hill Country | pale metal | limestone |
| Plains, Upper Midwest, Rust Belt | unchanged (red metal / lap) | unchanged |

New procedural materials (canvas painted, like the existing kit): `slate`, `cedar_shake`, `sod_roof`, `tin_rust`, `limestone`. Existing `adobe`, `log_wall`, `board_batten`, `metal_roof_grey` reused.
Rule: housing styles the player picks (stone house, adobe house, container home, lodge) keep their own materials; the region only dresses pieces that use the plain kit roof or siding.

## 3. Seasonal rhythm cues
The world already has frost, mud, snow, foliage and ice (`atmosphere/seasonCover.ts`, `season/seasonShader.ts`). What was missing is the player learning of it.
- `sim/seasonCues.ts` (pure): the cue for today (`Mud season`, `Blossom`, `Haying weather`, `Harvest light`, `First frost watch`, `Leaf fall`, `Snow on the ground`, `Deep winter`) and the next change, from the region's dates. Shown in the top bar's date card, on the Farm Season page ("Now") and as one log line on the day a cue begins (derived from the date, no saved state).
- Harvest light: a small warm low-sun tint in the harvest window, done as a bounded uniform in the existing grade (no extra pass, no draw call).
No budget is raised.

## Verified how
Unit tests for the calendar and cue tables (every region: windows ordered, inside the year, frost-free consistent), a material test for the style table (every region and part resolves, no unknown id), manual and decision rows, then frames: four regions at eye level and above with a person, the planting guide at 1280x800 and 1512x860.
