# Boot 14: startup stage costs and what was cut (claude/boot-14)

Goal: cut CPU time to the first frame and the replant hitch without changing a pixel, a sim result or a perf budget. The owner plays on a 14-inch 2021 MacBook Pro (M1 Pro, Chrome); this box has 4 shared cores and software GL, so **only the CPU-side stage costs are meaningful here, and only relative to each other**. Absolute milliseconds below are this box (loaded: load average 2 to 6 while measured) and are about 4 to 6 times what an M1 Pro takes for the same JavaScript. GPU time, driver shader linking and first-paint latency cannot be measured here at all (see the end).

## How it was measured

- `scripts/loadProbe.mjs` (new: `--early`, `--frames`, boot marks, method trace, tree and far-tree signatures), against an unminified build so function names survive. Scene: the mountain showcase query (`seed=7 region=pnw lot=hillside ... elev=600`), tier Medium, 1280x800.
  - **Boot** scenario ("n"): that query without `&showcase=mountain`, i.e. what a new game does: world constructor, tier build (`setQuality`), shader warm-up, first ticks.
  - **Replant** scenario ("m"): the same with `&showcase=mountain`, which builds 15 structures through the real build actions and so replants the woods 6 to 7 times.
- `window.__bootMarks` (`bootMark()` in `game/bootStages.ts`): time since page start at each boot stage. `?boottrace` wraps every method of the world and of its renderers with a call counter and an inclusive timer (`traceMethods()`); the first eight durations of each are kept, so a first call and a repeat call can be told apart.
- Every figure is the **median of 3 runs**, baseline and branch interleaved (base, branch, base, branch, ...) so a load spike hits both. Spread is large because other agents shared the 4 cores; the call counts and the signatures are exact.
- Equality checks run on every probe: `treeSig` (hash of every planted tree: id, x, y, z) and `farSig` (hash of every regional far-tree instance matrix and color) are identical on base and branch in all 12 runs, and `sig` (structures and perimeter) too. So the planted woods and the regional trees are bit-for-bit the same.

## Boot stages on the mountain scene at Medium, before the change (median of 3, box load about 2)

| Stage | ms | Notes |
|---|---|---|
| Module load, store init, React mount (before `start` mark) | 840 to 1100 | not touched; mostly parse of the 8 MB unminified chunks here, far less minified on an M1 |
| `WorldScene` + `HomesteadWorld` constructor | 240 | `new ParcelTerrain`, farms, kit materials; terrain not built yet |
| `setQuality('medium')` (the whole tier build) | 1780 | one long task; see its split below |
| ... `terrain.build` (samples every mesh node through `ParcelTerrain.sample`) | 970 | 55 percent of the tier build; pure noise evaluation, about 3.7 us per `natural()` call warm |
| ... `_plant` (trees, understory, shrubs, rocks, farms, far trees) | 495 | first of two |
| ... `_water`, `_buildRoads`, `_lotFeatures`, ridges, cover, atmosphere | 210 + 90 + 80 + rest | |
| `warmShaders` (issue the compile) | 320 here | the link itself is GPU-process work: 18 to 90 s under SwiftShader, not comparable |
| First tick: `cover.update` (163 ground-cover chunks) | 210 | under the loading screen (boot hold) |
| First tick: `syncProgress` -> `_syncPits` -> **a second full `_plant`** | 415 to 560 | **hotspot 1** |

## Hotspots found

| # | Hotspot | Evidence | Safe fix | Result |
|---|---|---|---|---|
| 1 | The first tick replants the whole woods again for nothing. `_syncPits` starts with `_pitKey = ''`, so the first call always passes the "nothing changed" check, re-sets zero pits, and calls `_plant` (trees, understory, shrubs, rocks, farms, far trees: 440 to 560 ms) on a world with no pit before or after. | `world._plant x2` in the boot scenario, and the second call's duration equals `_syncPits` first call (415 to 560 ms); `_plant x7` in the replant scenario. | `_plant` after `_syncPits` only when a pit existed before or exists now. Everything else in `_syncPits` still runs. | **-420 to -560 ms on the first frame, one fewer replant in every game start.** `treeSig`/`farSig` unchanged. |
| 2 | The regional far trees (`FarTreeRenderer.build`, a 480 u ring of about 4,800 samples, 4 height reads each) are rebuilt on every replant (a building placed, a pit, a fence), though they depend only on the tier, the land owned, the drive and yard, the camp clearing and the farm trees. | `farTrees.build x7`, 120 to 190 ms each, in the replant scenario (853 ms total). | Key the build on exactly those inputs (`_farBuilt` in `HomesteadWorld._plant`) and skip it when none changed. | Replant scenario: 853 ms -> 126 ms total (1 build instead of 7); each later replant 330 -> 200 ms. `farSig` identical. |
| 3 | `terrain.build` (970 ms), `setQuality`'s biggest piece. | Samples about 90,000 mesh nodes (`ParcelTerrain.natural`: lot relief noise, regional field, cover noise, 4 lot-slope probes). | **Not fixed.** An exact-key memo of `natural()` was tried and dropped (below); a worker or time-slicing changes the order of boot work and is a bigger change. | Backlog. |
| 4 | Every `_plant` re-plans the 25,000-point shrub grid and re-samples `natural()` there (190 to 250 ms per replant). | `_plantShrubs` 190 to 250 ms per call. | **Not fixed** (same reason as 3). | Backlog. |
| 5 | A building placed during play replants the whole woods (about 200 ms on this box after fix 2, about 450 ms before). | `_plant` per call in the replant scenario. | Partly fixed by 2. An incremental replant (only trees near the footprint) would remove the rest. | Backlog. |

### Tried and dropped: an exact memo of `ParcelTerrain.natural`

A direct-mapped memo (`Float64Array`, 2^17 slots, exact keys, invalidated when the camp clearing changes) returned identical numbers and cut later replants by 25 to 45 percent, but it costs 5 MB per `ParcelTerrain`, and the sim keeps two more of them (`sim/roadState.ts`, `sim/terrainState.ts`). `perfBudget` measured the mountain heap at 108.7 / 92.8 / 125.5 MB (Medium / Low / High) against limits of 97 / 80 / 112: over budget. Budgets are never raised, so the memo was removed. If it comes back it has to be allocated only for the world's own terrain and sized under 1.5 MB.

## Before and after (median of 3 interleaved runs; box load 2.0 to 2.6 during these runs)

CPU on the path to the first frame, boot scenario (constructor + tier build + first tick + first `syncProgress`):

| | run 1 | run 2 | run 3 | median |
|---|---|---|---|---|
| main (instrumented, no fix) | 2537 | 3266 | 2746 | **2746 ms** |
| branch | 2239 | 2598 | 2111 | **2239 ms** (-507 ms, -18 percent) |

Per stage (median of 3, ms; calls in brackets):

| Stage | main | branch |
|---|---|---|
| `_plant`, boot scenario | 1011 (2 calls) | 498 (1) |
| `farTrees.build`, boot | 358 (2) | 170 (1) |
| `_plantShrubs`, boot | 375 (2) | 192 (1) |
| first `syncProgress` / `_syncPits` | 491 | 0 |
| `setQuality` (unchanged, noise only) | 1778 | 1856 |
| `terrain.build` (unchanged, noise only) | 966 | 1040 |
| `_plant`, replant scenario | 2440 (7) | 1652 (6) |
| `farTrees.build`, replant | 853 (7) | 126 (1) |
| each replant after the first, replant scenario | 300 to 380 | 180 to 250 |

## perfBudget, main against the branch (mountain showcase, `&lowrender`, scene-graph census; minified production builds)

Medium, three runs each (`node scripts/perfBudget.mjs --scenes mountain --tiers medium --dist <dir>`, box load 1.8 to 2.3):

| | draw calls | triangles | shadow tris | casters | heap (MB, after GC) | loadMs |
|---|---|---|---|---|---|---|
| main run 1 / 2 / 3 | 380 / 380 / 380 | 741,700 / 741,606 / 741,656 | 238,002 | 301 | 95.00 / 95.31 / 95.43 | 60,744 / 44,049 / 47,783 |
| branch run 1 / 2 / 3 | 382 / 382 / 382 | 742,318 / 742,304 / 742,242 | 238,002 | 301 | 93.57 / 93.72 / 93.77 | 53,211 / 47,334 / 47,622 |

Low and High (one run each): Low main 374 calls, 506,717 tris, 0 shadow, 77.75 MB, 35.9 s; branch 376, 507,421, 0, 77.28 MB, 33.2 s. High main 380, 1,040,686, 289,438 shadow tris, 303 casters, 110.51 MB, 60.5 s; branch 382, 1,041,092, 289,438, 303, 110.16 MB, 54.2 s. Every branch row is `ok` against `scripts/perfBudget.json` (untouched); main itself reports `OVER BUDGET: loadMs 60744 > 60000` at Medium and 60475 at High on this loaded software-GL box, which is why `loadMs` here says nothing about a 10 percent CPU change.

What the branch changes in the census, honestly:
- **Heap: no change** (lower by 0.4 to 1.4 MB, within the 1.7 MB run-to-run spread). The first branch build, with the `natural` memo, measured +13.7 MB and was rejected for that reason.
- **Draw calls +2, triangles about +700 on the lowrender census.** A bisect with unminified builds (Medium, one run each): pit fix + memo 380 calls; plus the far-tree skip 383. The census counts an `InstancedLodSet` only once its per-camera compaction has run; a far-tree set rebuilt at the end of the load (old behavior) is empty until the next render hook, a set that was not rebuilt keeps the compaction of the last render. The set data is identical (`farSig` equal), so this is how the lowrender census reads the same scene, not extra geometry. In a real rendered frame (`loadProbe`, 3 frames, 2 runs each) the drawn scene is the same size but not identical in count: **392 calls (main, 2 of 2; an earlier unminified run also 392) against 393 (branch, 2 of 2) with equal triangles (966,169 / 966,131 main, 966,169 branch)**, and 276 live shader programs against 280. With only the far-tree skip switched off the frame still shows 393 calls and 276 programs, so the +1 call comes from the first-tick replant being gone and the +4 programs from the far-tree sets staying alive (their warmed shader variants are no longer disposed and recompiled on the first frame; that is the likely, unmeasured, reason). I could not attribute the +1 call to one object: the early census differs by +-1 between identical runs (393/394 and 394/393 in two base-versus-branch pairs), so there is wall-clock jitter in the scene (wildlife, deliveries) on top.
- All of the above stays inside the budget limits (calls 430, medium heap 97, low 80, high 112).

## Test and check status of the final tree

`npm run lint`, `tsc -b`, `npm run build` clean. Vitest in groups, all green: smoke + manual + unitsLint (29), `src/game` (2,831), `src/engine` (365), `src/ui` + `src/store` (209), `src/sim` a-c (578), d-g (1,405, 2 skipped), h-o (1,039), p-q (293), r (590), s incl. `src/sim/soak` (664, 1 skipped), t-z (659), `scripts` (338, 49 skipped slow harnesses). No sim file was touched.

## What could not be measured on this box

- **GPU work and driver shader linking.** `warmShaders` issues the compile; the link itself ran 18 to 90 s here under SwiftShader (frame 1 at 22 to 28 s), where ANGLE/Metal on an M1 Pro takes a few seconds in parallel. 276 to 280 programs at Medium is a lot, and which materials make them is untouched (`loadProbe` now prints `programNames`, backlog).
- **Absolute time to first frame on the owner's machine.** Expect the JS stages above at about a fifth to a quarter of these numbers; the saved 0.4 to 0.55 s here is therefore roughly 0.1 s there. The relative saving (about 18 percent of the CPU before the first frame, 85 percent of the far-tree work during replants) is what carries over.
- **Module load and parse before the first mark** (840 to 1,100 ms here), IndexedDB save reads of a large save, and anything after the first frame that is GPU-bound.
- **Medium only.** Low skips shadows and post; High adds AO. The fixes are tier-independent (the far-tree key includes the tier), but only Medium was timed.
- Timings are medians of 3 on a shared 4-core machine (load average 2 to 7 during the runs); the spread inside a column is often +-30 percent, so the table is trustworthy for the call counts and signatures, for the removed work (a stage that now has 0 or 1 calls instead of 2 or 7), and only roughly for milliseconds.

## Tooling added

`scripts/loadProbe.mjs`: `--early` (read the marks and the trace as soon as the showcase is built, no final render, 2 to 4 minutes instead of 5 to 10), `--frames N`, `bootMarks`, `bt` (method trace), `treeSig`, `farSig`, `census`, `sceneTop`, `programNames`. `game/bootStages.ts`: `bootMark`, `traceMethods` (the latter only does anything with `?boottrace`). Example: `node scripts/loadProbe.mjs --early --q 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&boottrace' --out boot.json` against a `vite build --minify false` build.
