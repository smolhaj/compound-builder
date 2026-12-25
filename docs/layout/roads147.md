# What drives the county road, on every road shape (roads 147)

`variety.md` and `regions139.md` gave the county road ten shapes (straight, two bends, two corner lots, a side road across, two T ends, two
dead ends) and four facings. This pass runs everything that uses the road over all of them.

## "No ambient car on a new layout": the harness, not the game

- The spawn clock (`game/RoadTraffic.ts`) runs in **real seconds of the open world** times the speed factor, one slot per 3 s, not in game
  time. A frame adds 0.1 s at the most. `playQa.layout134.mjs` jumped the game a week with `advance()` and drew 84 frames: 8.4 s, two slots.
- The road is quiet by design: one vehicle every 20 s at midday on a weekday times the region (0.5 to 1.5), almost none at night. Two whole
  game days watched at 1x (120 s) showed 2 cars in the Ozarks on the **old** map and the same 2 on its bend; the first came into sight after 15 to 84 s.
- Same seed, same region, same hours: every shape spawns exactly as many cars as the old straight road (pinned in `game/audit/roadLife.test.ts`).
- To see cars in a harness: `roadLife.qaSet(...)`, or draw 600 frames at a weekday 7:30.

## What was wrong and is fixed

| Found | Fix |
|---|---|
| At a T, cars and the delivery truck cut the corner over the grass (0.17 u, 3 ft, outside the pavement at the middle of the turn) | The corners are paved on a 24 ft curb return (`roadEnd.buildCorners`); the arc starts where the winding road really is, not where it would be at the junction |
| Traffic sped up by half on a bend, and convoys spread out (positions advanced along z, not along the road) | `roadStretch` |
| A convoy starting out from a dead end was drawn standing in the field past the barricade | each member is drawn once it is on the road |
| People leaving the gate on a dead-end road could drive into the dead end and vanish | they go back the way they came |
| A party turned back at a roadblock, or sent round to the open end, kept its old lane: it drove on the left | `turned` mirrors the lanes |
| On a dead end north of the gate the truck did not see an animal ahead of it and stopped for one behind it | the yield reads the truck's heading |
| Every map: tractors and cyclists rode on the left, tractors half in the oncoming lane, so oncoming cars went through them | on the right; a tractor is followed at its own pace |
| Every map: the lanes were 0.34 u apart, narrower than two trucks, so a bus and an army truck met side in side; walkers on the verge stood in the lane of the wide ones | lanes at 0.25 (the delivery truck's own), people at 0.62, parked cars at 0.72 |
| A T's junction followed the lumps of the coarse far ground: the cross road broke up in patches, a rig stood with its tail in the air and cars sank to the wheels | a level platform 110 ft each way (`roadState.attachCountyBed`), close rows of road there, and every vehicle seated on its four wheels (`vehiclePose`, as the delivery truck) |
| Any hilly map: the delivery truck's 12 percent grade limit was applied to the county road too, so it could stop and unload far down the road (125 u short on the Hill Country corner lot) | the limit is for the drive |
| A rig and what it met shared the corner of a T | the long one gets the corner to itself |
| Every map: at fast-forward a car could step through the one ahead; a car clipped a dead one it was going round, and one parked on the shoulder or at the gate | room to the tail ahead bounds the step; wider swerve by length; `SHOULDER` |
| Raid voices named "the east fence" and "the east side" on every place | the diversion's line names the side the noise is on by this place's compass; the stock lines name no compass side |

## Pinned

- `src/game/audit/roadLife.test.ts`: ten shapes by four regions, facings dealt round, the real renderer: ambient traffic, dead cars, a gang, a militia, a trader,
  refugees and strangers coming in and leaving, parties turned back, the truck in and out.
- `src/game/audit/roadMovers.test.ts`: fourteen real grounds: no building, farmyard, tree or water in the way of the traffic or the truck.
- The captions of the raid scenes were read: they say "the road", "the gate" and "the drive", never a side, so they hold for any facing.

Frames: `node scripts/roadShapeShots.mjs --only tee|dead|bend|truck|leave`.
