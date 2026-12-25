# Speed 146: the hitches while building

Goal: a building staked, a pit dug or a parcel bought should not stall the frame, and the starter planner should not search the same ground again. Same trees, shrubs, rocks and plans as before; no visual, balance or budget change.

## What changed

| Cost | Cause | Change |
|---|---|---|
| Shrub grid on every replant | 25,000 points, each a full read of the natural ground (which never changes under a world) | `game/parcel/shrubPlan.ts`: `planShrubSites` judges the land once (packed numbers, kept until the land owned, the camp clearing or the tier changes); `placeShrubs` asks each time only what stands in the way |
| Trees on every replant | about 10,000 grid cells, each a full read of the graded ground | `parcelTrees.ts` `kept`: the natural part is kept per cell; a cell that `ParcelTerrain.regraded` says a pad, road, ditch, cutting or pit can reach is read whole again |
| Regrading under a new building | `computeVertexNormals` over the whole terrain mesh | `terrainLod.refreshNormals`: only the vertices the change can reach, bit for bit the same numbers |
| `natural(x, z).h` | works out the timber cover, then throws it away | `ParcelTerrain.naturalH`: the height alone |
| Starter planner | every spot of every search went through every rule, up to four layouts a plan, two passes a piece | spots are scored first (a few heights), then judged from the best down until one passes; the rules that do not look at other pieces are remembered for the plan |
| Starter planner, same inputs again | nothing remembered | `SiteQuery.rev` names the ground; under it each search's result is kept by everything it reads (`SPOTS` in `sim/starterCompound.ts`). No `rev`, nothing kept. The game and the stall-fuzz bot give one; the audits do not, so their "twice the same" checks still search twice |

Two stale answers were found and closed on the way:
- The planner rounded points to 0.001 u in its memo and keyed a neighbor's pad by the number of footprints before it, not by which ones, so an answer could depend on what had been asked first.
- The remembered compound site (`ANCHORS`) did not know the camp, the drive's end or the ground. A re-planned drive now looks for the site again.

## Proof that nothing moved

- `shrubPlan.test.ts` keeps the old one-pass grid word for word and compares it with the two halves in every region, on lots, on every tier, with and without obstacles.
- `parcelTrees.test.ts` and `replantCache.test.ts` compare a plan from kept ground with one from nothing after every kind of change (pads, embankments, berms, ditches, pits, cuttings, roads, walls, land, tiers). They caught a first version that kept whole trees and missed regraded ground.
- `naturalHeight.test.ts` and `terrainLod.test.ts` compare height and normals bit for bit.
- `starterPlanCache.test.ts` compares the quick search with judging every spot (`exhaustive`), and changes each input in turn against remembered searches.
- `scripts/speedBench.test.ts` prints signatures; run in a checkout of main and on this branch.

## Numbers

CPU milliseconds of the test process (`process.cpuUsage`) on the shared 4-core box, load average 9 to 11, both checkouts one after the other under the same lock. An M1 takes about a fifth of these.

| Finished compound | tier | replant, main | replant, now | building staked, main | building staked, now |
|---|---|---|---|---|---|
| mountain_west classic | medium | 185 | 91 | 286 | 108 |
| ozarks classic | medium | 108 | 53 | 210 | 85 |
| pnw hillside | medium | 229 | 32 | 442 | 66 |
| mountain_west bench | medium | 144 | 45 | 228 | 74 |
| mountain_west classic | low | 154 | 55 | 190 | 85 |
| ozarks classic | low | 141 | 47 | 268 | 91 |
| pnw hillside | low | 223 | 65 | 312 | 95 |
| mountain_west bench | low | 144 | 54 | 189 | 107 |

(Replant: median of 9 `_plant` calls. Staked: median of 5 garden plots, each with its pad graded, its mesh built and the woods replanted.) Trees, tree lookup, shrubs, rocks and every instance matrix have the same signature in both checkouts in all 8 worlds.

| Starter planner | main | now |
|---|---|---|
| 41 lots, 4 plans each (no `rev`: nothing remembered between plans) | 330.7 s | 10.2 s |
| stall-fuzz seed 1002, whole run (`rev` given) | 95.3 s | 8.5 s |

All 41 lots and the fuzz run have the same signatures.

HEAP

To repeat: `SPEED=1 SPEED_OUT=/tmp/a.json npx vitest run scripts/speedBench.test.ts` in both checkouts (`SPEED_PARTS=replant,planner,fuzz`).
