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

| Starter planner | main | now | runs (load average when each started) |
|---|---|---|---|
| 41 lots, 4 plans each (no `rev`: nothing remembered between plans) | 330.7 s, 272.6 s | 10.2 s, 9.8 s | 2 each (about 7 to 8; 2 to 7) |
| stall-fuzz seed 1002, whole run (`rev` given) | 95.3 s, 86.9 s, 80.0 s | 8.5 s, 6.7 s | 3 and 2 (about 11; 2 to 7) |

So 28 to 32 times on plans that share nothing, 11 to 13 times on the fuzz run. All 41 lots and the fuzz run have the same signatures. The replant and staking table is one run a side, load 9 to 11, each figure a median inside the run; a second set (two runs of main, one of this branch, load 2 to 7) gave replant 103 to 201 ms against 35 to 91, staked 146 to 289 ms against 62 to 98.

Heap, `perfBudget` mountain at Medium, one run a side: 92.0 MB against 91.0 on main (limit 97; the script's run-to-run spread was 1.7 MB in boot14.md). The kept ground is under 0.9 MB (tested for the shrubs: under 0.7), so about +1 MB is what to expect. Calls 203 against 202, triangles 742,108 against 742,084. `loadMs` went over at load 11.9 (86.5 s) and under at load 6.2 on main (46.8 s): not comparable.

## The first card on a loaded save

`whatToDo` took seconds on its first call. The starter planner has no part in it. Measured on the two saves of PR #861, `node` alone, main (with #861) and this branch alternated 5 times, load average 14 to 15, medians:

| | first call, main | now | later calls, main | now |
|---|---|---|---|---|
| save-s2-y12 | 2,944 ms | 737 ms | 4.3 ms | 3.7 ms |
| save-s1-y18 | 580 ms | 484 ms | 9.0 ms | 2.6 ms |

(Later calls: the median of 41 after 40 to warm the code up; the slowest of the 41 was 10 to 21 ms on this loaded box, and the first few after a load take 20 to 40 ms.) With the road already planned, as the world does at boot, an earlier state of the branch took 439 and 193 ms against 2,873 and 333 (3 alternations, load 11). The rows are the same.

- 2.2 of the 3 seconds was the rock-bore search behind the tunnel suggestion (`findBore`), run again whenever a new building moved the middle of the camp by 80 ft. It now turns a line down from its ends in, stops at lines that cannot win, and does its two passes in one.
- `groundOf` graded the county road into a terrain whose graded ground nobody read. Dropped.
- The road profile's sweeps (`limitGrade`) and the lot analysis lost repeated trigonometry and calls. Same bits.
- One reading of the card worked `enclosure` out 18 times, `needsHookup` 12, `powerSummary` 3. `sim/readOnce.ts` keeps an answer for the length of one reading only.
- What is left of a cold call: the road plan (100 to 200 ms, already done at boot in the game), the lot analysis (80 to 100), the bore search (about 100 to 200 on a big lot), terraces (30).

## The card inside the sim (#861)

Since #861 the sim reads the card every fifth day. In the `rawFloats` workload (three years in 11 regions, six buildings) the starter planner is never called. The cost was the card itself, about 11 percent of the step, on top of `firstHour`, which the day already worked out for the goal ages (15 percent, there before #861).

- The day's goals and the card are one reading now, so the card reuses `firstHour`, `defenseReport`, `operational`, the hookups and the later tiers. `suggestions` was built twice a card with two filters: once now.
- `enclosure` with no line built answers at once. `terrainOf` spells its key once (the heating asks every quarter hour).

`npx vitest run src/sim/rawFloats.test.ts`, time in the test: main at #864 61.9 and 62.3 s, this branch merged with it 48.9 and 48.6 s (alternated, load 4 to 5). In the earlier round, on a busier box, before #861 73 s, main with it 92 s, this branch 70 and 72 s (load 8 to 10; the first two are one run each). Every region ends its three years in the same state on main and on this branch (hash of the whole game, 11 of 11).

## The battle camera

`flatDist` was two thirds of what choosing a cut costs. The plain gaps are asked first, the root only at a corner: the framing audit's 80 staged approaches went from 100.3 to 22.9 CPU seconds (one run each, load 11) with the same 722 cuts, bit for bit. The audit is now 16 cases (a scene and five seeds each) of the same seeds, scenes and limits.

To repeat: `SPEED=1 SPEED_OUT=/tmp/a.json npx vitest run scripts/speedBench.test.ts` in both checkouts (`SPEED_PARTS=replant,planner,fuzz`).
