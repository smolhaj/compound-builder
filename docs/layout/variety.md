# Varied layouts: road, water, woods and house on any side

Owner (2026-12-23), with a sketch: "every screenshot you send me the map has this layout". A county road
north to south down the right-hand edge, a river running at it across the picture, trees on the far bank, the
compound in the corner.

## Why every map looked the same

1. The county road was a constant: `x = 70`, the lot's east line. Every listing, every region.
2. The creek was a function of x (`zAt(x)`) flowing toward +x, so it always ran at the road.
3. Woods stood "at the back, off the road" in every wooded region, and the house in the middle of the lot.
4. The camera opened at the same yaw, so the road was always on the right.
5. Nearly all QA frames start on `?region=` or `?lot=` with no layout, that is, on the old map.

## What was built

| Part | How | Where |
|---|---|---|
| Side the road is on | `Site.layout.facing` = E, S, W or N. The game's frame keeps the road on +x; the **compass** is laid on the frame. The sun and moon, winter shade, slope aspect, siting, the words "north wall" and "west forty", the listing's preview and the opening camera read it | `sim/compass.ts` |
| Creek | A creek may carry a `frame`: the same functions read in turned coordinates. Diagonal either way, along the road in front of the house, or along the back | `sim/creekLine.ts`, `ParcelTerrain._layCreek` |
| County road | Straight past, bending away beyond one corner, or a corner lot with a second graded road along one side | `game/region/countyRoad.ts` |
| Woods | The region's pattern, or a stand on the road side, the back, left or right, a planted shelterbelt, or open meadow. The region still says which trees | `ParcelTerrain._layWoods` |
| House | Middle, by the road, at the back, left or right | `campSpot.ts` |
| Mountain lots | The fourteen archetypes keep their water and woods; they face any side that keeps their rock wall to the north or behind, may be mirrored, or turned a quarter so the wall is at the back | `LotSpec.turn`, `mirror`, `layout.lotLay` |

The compass, not the geometry, is rotated for `facing`. Turning the ground, the drive, the raids, the
truck, the walls and forty other systems would be a rewrite with a bug in each; turning the sun and the
words is the same place to an observer, and every placement and clipping rule keeps holding because nothing
in the frame moved. The creek, the woods, the second road and the house do move in the frame.

## Rules

- A page of six listings spreads the sides: a side already shown is a quarter as likely again.
- Ground that climbs steadily from the road never faces north (no garden or panel would work there). A
  rock wall is never put on the south.
- A creek at the back is not offered in a hollow or on a ridgetop (the road would run along the rim).
- A corner lot has no creek crossing its second road. No second road or bend on the mountain archetypes.
- 5-acre lots take the diagonal creek only, and the house stays in the middle.

## Saves

Save v161, pass-through: `Site.layout`, `LotSpec.turn` and `LotSpec.mirror` are optional and absent on every
older save, and absent is the old arithmetic. It cannot be derived from the seed without changing old places.

## Starting one by hand

`?region=plains&seed=4&lay=facing:N,creek:front,road:bendL,woods:left,camp:back`. Values: `facing` E S W N;
`creek` diagL diagR front back; `road` bendL bendR cornerL cornerR; `woods` front back left right belt meadow;
`camp` front back left right. Left and right are as seen from the back of the lot looking at the road.
`node scripts/layoutShots.mjs` draws the contact sheet.
