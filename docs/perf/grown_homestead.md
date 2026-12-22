# Grown homestead: draw calls as a place grows

The perf budget (`scripts/perfBudget.json`) is measured on the mountain showcase, 15 finished buildings. Playthru 92 measured the census of a place that
grows: 239 draw calls at year 1 (10 structures), 444 at year 4, 511 to 631 at years 7 to 10 (35), 737 at year 13 (51) and 779 at year 16 (62, 22 people).

## The scene

`/?clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1` (`game/grownScene.ts`) lays about 60 finished structures of the
mix the playthrough built (houses, garden and field plots, orchard, barns, coop, workshop, mill, school, clinic ...) in a fixed spiral with the real placement
tool, a woven-wire fence round the yard, 22 people, the clock at year 15. `node scripts/perfBudget.mjs --scenes grown --tiers medium --print --cats` prints
the census with `byLabel` (draw calls by top-level object), `byLayer` (inside buildings, by kit layer) and `not batched` (why a visible building mesh is not in a
batch). `grown_nobatch` and `mountain_nobatch` are the same scenes with `&nobatch`, the "before" numbers from one build.

## Where the calls were

Buildings were 80 to 90 percent of the census: one mesh per layer x material, about 20 visible from across the yard, hardly any of it shared between buildings.
Fences, paths, props, people, trees, water, fx and post were a few dozen calls in all (people and trees are instanced).

## The cut: building batches (`game/buildkit/buildingBatch.ts`)

Once a place has 24 finished buildings (down to 18), the opaque static meshes of finished buildings are baked into one world-space mesh per material per 64-unit
cell. The source meshes stay where they are and move to a layer the camera does not draw (`visible` is untouched, so the far LOD, stages, views, lamps and wear
all keep working on them); a cell bakes again when a signature of what it depends on changes (a lamp or wear value, a layer hidden by the far LOD, the view, a
rebuild, a building finishing or going). Wear materials use a copy whose shader reads the building's origin and height from a per-vertex `aBd` (`batchMaterialOf`),
so the weathering and tint are the same. Transparent, instanced, moved, animated and x-rayed meshes never go in. `?nobatch` or `world.setBatching(false)` turns it off.
Below 24 buildings nothing changes (the mountain census is exactly as before).

Memory, warm-up and the rest of the calls (batch103, 2026-12-22):

- The baked copy no longer carries 28 bytes of wear and origin a vertex: one float `aSrc` indexes a shared float texture (`BATCH_TABLE` in `atmosphere/weathering.ts`, two texels a source: the packed wear, then the origin x, z and pad y; slots are handed out per cell and given back when the cell bakes again or goes). Indexed sources stay indexed. The baked copy of the grown scene went 67.7 MB (2.77 M vertices) to 43.8 MB (2.49 M); what remains is mostly the 12 byte float position, a lowrender-only reading (a drawn game frees the arrays after upload; `scripts/batchHeap.mjs` prints the split).
- The batch copies of wear materials are linked ahead: each one sits on a hidden one-triangle mesh (`BuildingBatch._warm`) that `renderer.compile` reaches at boot and that the world links with `WorldScene.compileObject` on an idle moment when a new material appears (only that object, not the scene again, which would link a second set of every light-count-keyed program). `scripts/batchHitch.mjs` times the first frames after batching turns on.
- The cell grid starts at the middle of the place when the batches turn on (a cell edge through the camp split the homestead into two sets of about 70 material meshes), and stays put while they stay on. Retaining walls of a cell merge into one mesh above 8 visible walls (`RetainWalls._merge`; the mountain showcase's five stay as they are).
- Grown scene at Medium: 1,437 calls without batches, 305 with the first batches, 200 now (Low 192, High 207); shadow casters 192 to 123; the mountain census is unchanged (362 / 362 at Medium, 361 / 362 at High).
