# Regions that look like themselves, roads that end, farm ponds (layout 139)

Builds on `variety.md` (PR #844). The layouts now vary, but from the air every region was still the same bare meadow: the
terrain shader's own farmland (section lines, center pivots, walled hay fields, crop calendar) was masked off within about
600 ft of the lot, which is all the picture shows.

| Part | How | Where |
|---|---|---|
| Fields up to the line | The field mask comes up to the lot line and the far side of the county road, by region: all of it on the Plains, most of it in dairy country and New England, patches in the hills, none in the desert or the North Woods. Not on the place itself, the roads, the creek banks, farmyards, land you have bought, or round a mountain-lot archetype (rough ground) | `game/region/nearFarmland.ts` |
| Section lines on the roads | The survey grid's origin is the county road and the lot's corner (or its second road). The quarter the place is in is never a pivot, the one across the road always is, where the region irrigates | `surveyGrid`, `uQuarters` in `TerrainRenderer` |
| Shelterbelts | `woods:belt` on the Plains also plants the far side of the county road, in runs | `ParcelTerrain._layWoods` |
| Orchard | `woods:orchard`: rows on a 34 ft square along one side; orchard country only | `ParcelTerrain.orchard`, `planParcelTrees` |
| Farm pond | `pond:yes`: a basin of 0.3 to 0.6 acre with its own water level, on the levelest low ground clear of the house, the creek and the line; no pond where nothing is level | `ParcelTerrain.pond`, `PondRenderer` |
| T junctions | `road:across` (a side road leaves opposite the place), `road:teeL` / `teeR` (the county road ends at a crossroad one forty past the corner) | `countyRoad.ts`, `roadEnd.ts` |
| Dead ends | `road:deadL` / `deadR`: the road stops 280 to 360 ft past the corner in a turnaround with a barricade | same |
| Compass | A 44 px rose, bottom right; click for north up | `ui/hud/Compass.tsx`, `compassBus.ts` |

## Rules
- The fields are drawing only. The sim's `natural()` does not know them, so prices, raids, sight and saves do not move.
- Traffic follows the road: round the corner at a T (`roadAt`). On a dead end cars belong to whoever lives there and start and
  finish at its end; the delivery truck and a crew with business here come by the open end.
- `across` and the T need a place with no creek running at the road there (a side road has no bridges).
- A pond counts as open water (`ParcelTerrain.openWater`, `waterLevel`): no building, fence prop, tree, path or drive in it. It has
  no rule of its own yet: no fish, no stock water, no fire pond.

## The corner lot's second road
Decided: the Sightlines **Road** view counts both roads, because that is only information. Not done, because each moves a
balance number: traffic and passers-by on it, a raid lane, a longer warning, a second gate on the drive plan. In BACKLOG as an
owner question.

## By hand
`?region=ozarks&nocreek&seed=7&lay=facing:N,road:deadR,woods:orchard,pond:yes`.
Frames: `node scripts/layoutShots.mjs --places 139 --set aerial|eye139 --wide 60`.
