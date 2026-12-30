# Lean start 182: where the memory at boot goes, and 8 MB of it back

`scripts/perfBudget.mjs` reads `usedJSHeapSize` after forced major collections, less the arrays of the baked building batches. In Chromium that number holds the V8 heap
(objects, strings, compiled code), the script source text and every typed array still held by JavaScript. It does not hold textures, canvas pixels or GPU buffers.
The scenes run with `?clean&lowrender`: no HUD is drawn and nothing is uploaded, so an array that is let go "after the upload" does not show in the number.

## What it was made of (mountain, Low, a heap snapshot at the script's settle point, 81.3 MB raw)

| Part | Before | After | What it is |
|---|---|---|---|
| Typed arrays | 26.6 | 20.3 | geometry (positions 9.5 of it), instance matrices, the terrain mesh 5.6; 2.8 / 2.1 are the building batches, taken off by the script |
| Machine code | 13.5 | 13.6 | what the browser compiles for functions that ran often while the world was built; not ours to free |
| Bytecode, feedback, tables, scopes | 13.5 | 13.4 | the same functions' other halves, and each module's own top level |
| Script source | 7.2 | 6.5 | one byte a character (`latin1Output`) |
| Strings | 3.9 | 3.8 | the game's words and property names |
| Objects, arrays, maps, numbers, closures | 13.4 | 12.1 | game state, three.js objects, trees |
| The rest of the browser's own | 2.6 | 2.6 | DOM, WebGL wrappers |

## What was done, by size

1. **Kit geometry keeps each corner once** (`engine/world/geometry/weldExact.ts`, about 3 MB with the trees, people and traffic): the kit builds triangle soup, six corners a flat
   quad of which four differ. The world now indexes a building or wall run as it takes it in (`weldKit`): vertices equal bit for bit in every attribute are merged, triangles and
   their order stay, so the picture is the same and draw ranges counted in the old vertices still hold. The builders still return soup, which the audits read.
   A building batch takes indexed and plain sources together.
2. **The terrain keeps what it reads** (1.4 MB at Low, more above): a height grid nothing read, the build's node tables (a leaf's corners are read back off the index) and
   32-bit cell numbers are gone; normals are 16-bit.
3. **Low no longer keeps the full-density forest** (1.2 MB) only to answer for a tree marked on a higher tier: `TreeIndex` plans it when such a tree is first asked for.
4. **Panels load when they are first shown** (0.65 MB of source and what V8 keeps for it): the drawers, shop, new-game screen, save window, raid and disaster cards (`ui/lazyPiece.ts`,
   `ui/windowPieces.ts`, `ui/hud/drawers/pieces.ts`). A drawer's button warms it as the pointer arrives; the raid and disaster cards come in when the county leaves peace; the
   new-game screen comes in with the title when there is no save. A closed drawer that was never opened is no longer rendered every tick.
5. **Water, roads, overlays** (about 1.5 MB): the lakes' flow field is let go after the shore is planted; the county road's bed is one object for the sim and the world; roads keep
   normals and colors at 16 bits; the sightline grid, the weeds and the rings under fighters are allocated on first use; one table of tree cells serves the walkers and the router.

## Results

Budget script, both builds on the same shared box (`usedJSHeapSize`, MB). The box was too busy for three runs of each: every reading taken is listed.

| Scene | Tier | Before | After | Limit | Room now |
|---|---|---|---|---|---|
| mountain | low | 78.3 / 78.8 / 78.5 | 70.4 / 69.9 | 79 | 8.6 |
| mountain | medium | 93.0 / 93.0 | 82.0 | 94 | 12.0 |
| felt_quake | low | 78.8 / 78.5 | 69.8 | 79 | 9.2 |
| felt_quake | medium | 93.0 / 92.8 | 82.9 | 94 | 11.1 |
| dome_glass | low | 81.3 / 81.6 | 73.0 | 83 | 10.0 |
| dome_glass | medium | 96.8 / 96.6 | 85.7 | 99 | 13.3 |
| dome_arcology | low | 83.5 / 84.1 | 75.3 | 85 | 9.7 |
| dome_arcology | medium | 99.4 / 99.6 | 88.4 | 102 | 13.6 |

Draw calls and triangles move by one or two calls and under 400 triangles from run to run in both builds. No limit was raised.

## What is left, and what a feature may spend

Largest single things in the mountain scene at Low after this change (MB):

| MB | What | Could it go? |
|---|---|---|
| 27 | compiled code and its tables | only by running less code while the world is built |
| 5.9 | game and three.js source in the start chunks (sim 2.6, world 2.0, three 0.7, store 0.5) | the raid player and cutscene code is about 0.15 of it; 26 QA scripts reach into it, so it stayed |
| 3.8 | words | the long text modules (encounters, raid lines) could load by kind; the sim asks for them in the middle of a tick |
| 2.2 | terrain mesh at Low (5.7 + 1.8 at Medium) | no: the grading and the height function read it |
| 1.8 | walls and fences | |
| 0.9 | orchard blossom, four colors of about 0.23 each, drawn only in spring | yes: build it in spring |
| 0.7 | field walls of the neighbors, 9,584 stones | colors to bytes, 0.08 |
| 0.8 | instance room for the three detail levels of each forest set | yes: size each level to what it can draw |
| 1.2 | crops, hedges in the garden plots | |

Spending guide: a new module costs about 1.5 times its minified size once it is loaded, a plain merged mesh 23 bytes a corner (15 without `uv`), a kept `Float32Array` its length times four.
Put a new panel in a piece, not in an `import` at the top of `Hud.tsx` or `App.tsx`: `scripts/lazyBoundaries.test.ts` fails when one of the late modules is reachable from the start.

How to look again: `node scripts/heapProbe.mjs --scene mountain --tier low`.
