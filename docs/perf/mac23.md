# Mac 23: shader programs and first-frame links, no visual change (claude/mac-23)

Goal: cut the shader programs the mountain scene compiles at Medium (276 to 282 in `boot14.md`) and the links that land on the first visible frames, on the owner's 2021 14-inch MacBook Pro (M1 Pro, Chrome), **without changing a pixel, a sim result, a save or a perf budget**. This box has 4 shared cores and software GL (SwiftShader): **program counts and link calls are exact; milliseconds, GPU time and driver link cost are not measurable here** (see the end).

## How it was measured

- `scripts/programCensus.mjs`: loads the mountain showcase at Medium, renders, and lists `renderer.info.programs` with each program's cache key and name (grouped by material family; the key decodes into the render target's color space, tone mapping, environment, point-light count, fog and shadow flags: see `getProgramCacheKeyParameters` in three).
- `scripts/linkTrace.mjs`: wraps `WebGLRenderingContext.linkProgram` from page start and counts the links before each boot mark (`window.__bootMarks`), plus every `renderer.compile` / `render` that added programs (point lights, environment, render target at the time). A link is what costs startup time and hitches on a real GPU.
- `scripts/lazyPrograms.mjs`: changes one thing at a time after boot (rain, storm, snow, night, dawn, cutaway, X-ray, underground) and lists the programs each one compiled for the first time.
- `scripts/drawCallDump.mjs` and the `byGroup` / `byMat` lists of the census: where the draw calls go.
- Pixel proof: `scripts/macFrames.mjs` (five stills on the mountain showcase at Medium, same seed, camera and hour) and `scripts/macRaid.mjs` (the raid movie harness trimmed to PNGs of frames 12, 30 and 60 of a night cutscene), compared by `scripts/pngDiff.py` and `scripts/pngDiff3.py`. Both run the unminified dev server of the tree under test, base at `origin/main` against the branch.

## What was wrong (found with the census)

Per material the mountain scene held up to four programs:

| | render target | tone mapping | environment | point lights | who made it |
|---|---|---|---|---|---|
| A | canvas (sRGB) | ACES | none | 1 | boot warm-up (`warmShaders`) |
| B | HDR target (linear) | none | none | 15 | the first real frames |
| C | canvas (sRGB) | ACES | yes | 19 | the second warm-up (showcase) |
| D | HDR target (linear) | none | yes | 19 | the frames after the sky bakes its environment |

1. **The warm-up compiled for the wrong target.** At Medium and High every frame draws into the composer's HDR target (linear, no tone mapping); `renderer.compile` with no target links the canvas variant (sRGB, ACES). 134 of 280 programs on the mountain scene (45 of 114 in a new game) were never drawn with, and the first frame linked the right ones again.
2. **The warm-up counted 11 point lights, the frame 15.** The raid layer (`BattleRenderer`: 14 lights parked at zero intensity) was built after the warm-up and the four tunnel lights on the first tick. A different light count keys every lit program again.
3. **Every animal species had its own program** (`animal_<species>`) although all run the same shader text (bones, breeds and poses are uniforms): 33 programs for animals and vehicles.
4. **The forest and the shrubs each had their own vegetation program** because the night dim (0.62 and 0.5) was a literal in the shader source and in the cache key.
5. **The first environment bake recompiles every lit material mid-play.** `WorldScene.updateDayNight` starts with `_lastEnvUpdateHour = -999`, so `dh = min(dh, 24 - dh)` is negative and the first bake only happens at the first weather or tint change (fixed afterwards by Env 25: the bake now happens at boot, see DECISIONS 2026-12-19). The lazy probe saw 27 programs appear at the first `rain` step.

## What changed

| Change | Where | Effect |
|---|---|---|
| Warm-up compiles into the composer's read buffer | `WorldScene.compileForFrame`, `bootStages.warmShaders` | no canvas-variant programs at Medium and High (Low still compiles for the canvas, which is what it draws to) |
| Raid layer and tunnel lights exist before the warm-up | `GameCanvas` (`new BattleRenderer` moved up), `HomesteadWorld._ensureTunnelLights` | the warm-up sees the 15 lights every frame has; same lights, same zero intensity, so no pixel changes |
| One program for all animals | `animalMaterial.ts` key `animal_x` / `animal_n` (the `USE_EXTRA` define) | 33 programs to 5 for animals and vehicles |
| One vegetation program per kind | `treeGeometry.ts`: `uVegDim` uniform | forest and shrubs share; 20 to 10 for trees and vegetation |
| Environment variant linked after the loading screen | `bootStages.warmLater`, `WorldScene.compileForFrame({ env: true })` with a stand-in PMREM of the same layout | the first weather change no longer recompiles every lit material at once; linked on an idle moment 1.5 s after the first frame (the browser links on its compile threads) |

## Program counts

Mountain showcase, Medium, after the scene settles (`programCensus.mjs`; family by cache key, so "other" holds the plain MeshStandard / sprite / points materials and their depth variants):

| Family | before | after |
|---|---|---|
| Plain materials, sprites, points, generic depth | 116 | 76 |
| Building kit materials (`kit_*`, wear, hearth, spill) | 42 | 22 |
| Animals and vehicles | 33 | 5 |
| Terrain, ground cover, ridges, snow drifts | 32 | 17 |
| Trees and vegetation (forest, shrubs, regional trees) | 20 | 10 |
| Post passes and PMREM | 11 | 11 |
| Shadow depth (custom) | 10 | 7 |
| FX (fire pit, felt, shell) | 8 | 4 |
| People figures | 4 | 2 |
| Water | 4 | 2 |
| **Total** | **280** | **156** |
| of which canvas variant (sRGB, ACES) | 134 | 1 |

The 156 are what is live a few frames after the showcase; the environment variant (about 42 more) is linked by `warmLater` a little later, so the end state is about 198 against 280. A new game (no showcase), links counted by `linkTrace.mjs` at Medium:

| Stage | before | after |
|---|---|---|
| Behind the loading screen (`warmShaders`) | 45 (all for the canvas, none used) | 46 (the frame's own) |
| First three frames | 69 | 21 |
| Idle, 1.5 s after the first frame (`warmLater`) | 0 | 42 |
| Total links | 114 | 109 |
| Links on the visible first frames | 69 | 21 |
| Links later mid-play at the first weather change | about 42 (a freeze) | 0 |

## Pre-warm list

- Behind the loading screen: every material in the scene graph, **hidden objects included** (three's `compile` walks every object, not only the visible ones: the raid layer, fire, rain and snow, flood and felt marks are in the list as soon as they exist), for the HDR target with the frame's own light count (the raid layer's and the tunnel lights are in the scene first).
- After the loading screen, idle: the environment variant of the same set.
- Not pre-warmed (BACKLOG): the shadow pass's depth programs and the post passes (about 20 links on the first frames), a fire at dusk and the first finished building light (they change the point-light count by one and so every lit program), the underground view's terrain variant, the animals and vehicles that only exist after the first tick.
- Tried and reverted: one real draw behind the loading screen to link the depth programs. It worked as a pre-warm (21 links on the first frames became about 9) but every Medium frame afterwards came out overexposed in both the dev-server raid frames and the mountain stills, with the composer pass and with a plain scene draw into the read buffer. The cause was not found; revealing hidden objects for the compile was tried too and dropped (see the DECISIONS row).

## Draw calls

Census of the mountain showcase at Medium: 393 before, 392 to 394 after (the early census differs by one between identical runs; the wildlife and deliveries move). `perfBudget.mjs` (scene graph census, `&lowrender`): **382 calls in all six runs** (three base, three branch), triangles 742,448 / 742,450 / 742,450 before and 742,450 / 742,450 / 742,438 after, shadow triangles 238,002 and 301 casters in all six. Where they go: each building is one call per layer and material (12 to 32 per building, 40 per camp and yard group, 35 for the seven yard vehicles' unmerged parts). The layers have to stay separate for the cutaway and far-LOD views, so **nothing was merged**: no safe cut was found that keeps the views. Candidates are in `docs/BACKLOG.md` (vehicle parts per material, camp and yard).

`perfBudget.mjs --scenes mountain --tiers medium`, minified builds, three runs each interleaved with other agents' jobs (box load 4 to 7):

| | calls | triangles | heap after GC (MB) | loadMs (JS boot only, software GL) |
|---|---|---|---|---|
| base | 382 / 382 / 382 | 742,448 / 742,450 / 742,450 | 92.75 / 93.30 / 93.27 (median 93.27) | 62,123 / 66,724 / 74,056 (median 66,724) |
| branch | 382 / 382 / 382 | 742,450 / 742,450 / 742,438 | 92.38 / 92.45 / 92.20 (median 92.38) | 52,217 / 51,759 / 39,382 (median 51,759) |

Heap is 0.9 MB lower (fewer programs and no stand-in env kept). `loadMs` is not comparable run to run on this box (the base runs all report OVER BUDGET at 62 to 74 s on the loaded machine, which is why the budget file's `loadMsFail` only catches a blow-up); no budget in `scripts/perfBudget.json` was touched.

## Pixel proof

The harness cannot be bit-exact: two runs of the **same** base build differ in 12 to 42 percent of the pixels of a still (campfire smoke, the walking family, wind in the trees, water) and in 32 to 42 percent of a raid frame, so "zero changed pixels" is not reachable here. The test used is: take base runs 1 and 2, keep the pixels where they agree exactly, and ask whether the branch differs from base 1 on those pixels more than a third base run does (`pngDiff3.py`). Same seed, hour, camera and quality, unminified dev builds, 1280x800 (raid 960x540).

Mountain stills (Medium, Showcase mountain, summer, clear), first column: base-vs-base noise on the whole frame; then the branch against base 1:

| Frame | pixels where base 1 and 2 agree | base 3 vs base 1 there: changed / max level | branch vs base 1 there: changed / max level | whole frame, base 2 vs 1 / branch vs 1 (max level) |
|---|---|---|---|---|
| 1 day, eye level, a person (10:00) | 87.6% | 7.99% / 142 | 3.32% / 147 | 12.4% (187) / 11.7% (188) |
| 2 aerial | 57.6% | 12.36% / 48 | 9.06% / 63 | 42.4% (137) / 32.4% (85) |
| 3 night (23:00) | 87.9% | 2.10% / 39 | 0.43% / 24 | 12.1% (61) / 5.0% (60) |
| 4 forest interior | 61.7% | 3.43% / 128 | 1.09% / 83 | 38.3% (207) / 21.0% (163) |
| 5 cabin cutaway (14:00) | 99.8% | 0.016% / 147 | 0.021% / 68 | 0.17% (164) / 0.17% (164) |

Raid cutscene (night, rain, the siege lead-in "Probing the line"), frames 12, 30, 60:

| Frame | pixels where base 1 and 2 agree | base 3 vs base 1 there | branch vs base 1 there | whole frame: base 2 vs 1 / branch vs 1 |
|---|---|---|---|---|
| 12 | 66.4% | 46.3% (max 103) | 6.90% (max 54) | 33.6% / 23.5% |
| 30 | 58.0% | 35.3% (max 87) | 4.96% (max 46) | 42.0% / 25.7% |
| 60 | 68.3% | 44.1% (max 105) | 4.16% (max 50) | 31.7% / 19.2% |

In every frame the branch differs from base 1 no more than a third run of base does, both in the fraction of pixels and in the largest level. Far from the animated regions (more than 4 px from any pixel where the two base runs disagree) the branch's remaining differences are 99 percent one level (frame 1 and 2: 18,744 of 20,512 and 31,518 of 33,144), the size of the run-to-run noise. I opened every branch frame (stills 1 to 5, raid 12, 30, 60) next to its base frame: no tint, brightness, shadow, material or geometry difference. Honest limits: this is a statistical test on a noisy harness, not a bit-exact one; the Low and High tiers were not framed (the program changes act at the target the tier draws into: Low is unchanged, High draws into the same HDR target as Medium); and no real-GPU frame was taken.

One earlier build (with a real draw behind the loading screen) failed this test at once (every frame overexposed, 100 percent of pixels changed): it was reverted, see above.

## Checks on the final head

`npm run lint`, `tsc`, build, `src/engine`, all of `src/game` (in groups), `src/ui`, `src/store`, smoke, manual, `src/sim` letter groups and `scripts`: see the PR description for the run on the head after merging `origin/main` last.

## What could not be measured here

- The cost of one link on the M1 (ANGLE on Metal) and how much of the 109 links the browser's parallel compile hides: under SwiftShader a link takes 0.2 to 2 s and the JS side issues it synchronously; only the counts (46 behind the loading screen, 21 on the first frames, 42 idle) and the share of programs that were never used (45 of 114, 134 of 280) are reliable.
- Whether the idle environment-variant link is visible as a hitch 1.5 s after the first frame on a real machine (about 40 programs issued in one idle callback: roughly 40 to 120 ms of JS on this box, less on an M1). If it is, it can be split across callbacks.
- The GPU saving from fewer programs resident (none expected: unused programs cost memory, not frame time).
- Draw calls and triangles are unchanged by construction (the census above); frame time is not measured (software GL).
