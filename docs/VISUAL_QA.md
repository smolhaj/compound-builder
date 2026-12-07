# Visual QA: what is generated, what the player places, and the integrity gate

Everything on screen is procedural (no external assets). This page says which parts the game draws by itself, which the player chooses, and how
the **visual integrity gate** (three layers) protects each. Owner ask (2026-12-07): make sure the procedural graphics APPEAR CORRECTLY, with game
logic that ensures it, across region x season x weather x time of day x quality tier x building state x slope.

## Generated for the player (no input from them)

| What | Where it comes from | Protected by |
|---|---|---|
| Terrain, hills, benches, the creek, ponds and lakes of the lot | `game/parcel/parcelTerrain.ts` from the listing's seed, region and lot archetype (`sim/lotListing.ts`) | layer 1b scene problems (structure in water / off the lot), `game/audit/worldGeometry.test.ts` (flipped normals, seams), pixel gate frames (bare lot) |
| Forests, single trees, shrubs, ground cover | `game/parcel/parcelTrees.ts`, `engine/world/trees/`, `engine/world/ground/` (instanced, wind, season color) | `placement.test.ts` (no tree in a building or on a wall line, crowns over roofs), layer 3 (blob / placeholder checks) |
| Rivers, creek crossings, culverts, bridges | parcel creek + `game/region/roadWorks.ts` | `sceneAudit.test.ts` culvert test, `strayThings` (nothing in the water) |
| County road, the drive, the road bed and its cut and fill | `game/region/countyRoad.ts`, `sim/roadState.ts`, `game/region/access.ts` | `roadBed.test.ts` (bounce, grade, surface vs ground), `wallsOnRoads` |
| Neighbors' farmsteads, fences along the line, road traffic and passers-by | `game/region/neighbors.ts`, `engine/world/houses/regionalFarmsteads.ts`, `game/region/lineFences.ts`, `sim/roadTraffic.ts` | `scene problems` (nothing of ours on theirs), layer 3 frames show them |
| Sky, sun, moon, stars, clouds, fog, weather, seasons, the light rig, color grade | `engine/world/WorldScene.ts`, `sky/`, `weather/`, `season/`, `post/` | layer 1c (`engine/world/sky/skyIntegrity.test.ts`: every hour x weather kind, every climate x day), layer 3 sky checks |
| Wildlife and livestock, guard dogs, road deer | `game/wildlife/`, `game/livestock/`, `game/paths/groundMovers.ts` | `strayThings` (none in water, in a building, off the map, NaN), `animalModels.test.ts` |
| Utilities (water, power, septic): auto-wired within `AUTO_REACH`, **no pipes or cables are drawn** | `sim/utilities.ts` | nothing to draw, so nothing to mis-draw; the starter planner keeps pieces within reach (layer 1b) |
| Footpaths: routed from where people actually walk, stairs on steep ground, worn paths | `game/paths/` | `drapeLayers.test.ts` (layers lie on the ground), `pathStairs.test.ts` |
| Auto-dressed interiors and yard props (furniture, beds, shelves, the woodpile, toys) | `game/buildkit/interior.ts`, `cozyDress.ts`, `game/lived/` | `geometryAudit.test.ts` (furniture inside walls), the per-piece sweep (layer 1a), `lived` plan tests |
| Graded pads, retaining walls, footings and stem walls under every building | `game/buildkit/padRules.ts`, `footing.ts`, `game/terrain/RetainWalls.ts` | layer 1b (no building buried in or hovering over its pad, no pad on the road bank), `retainWalls.test.ts` |
| Lit windows at night, lamps, hearth glow | `game/atmosphere/nightLife.ts`, `setWindowGlow` | `nightWindows.test.ts`, layer 3 night frames (not pure black, not a bright sky) |
| Weathering, aging, snow on roofs, overgrowth, raid damage and repair states | `game/atmosphere/`, `sim/raidDamage.ts` | layer 3 "damaged" frame, layer 1a stage sweep |

## Chosen by the player

Buildings and which kind goes where (the Build tab), wall runs and fences (`planRun`), gates and gate houses, towers, fields and gardens, bunkers
and domes, land purchases (the land ladder), and the order things are built in. Every one of these goes through the same placement rules
(`siteProblem`, `padClash`, `routeProblem`), which refuse an illegal spot instead of drawing it: `placementProblem` (footprint on water, off the
lot, on the drive), `padOverBlocked` (the graded apron over the road), `routeProblem` for wall runs.

## The starter compound: a whole first layout the player did not draw

`sim/starterCompound.ts` (`planStarter`) proposes a house sized to the family, a well, a privy, power, a garden, a cellar and a fenced yard, each
sited with the **same rules as hand placement** and kept within the utilities' reach. "Place all" lays it. It is the one place the game composes
a layout by itself, so it is the most important thing the gate checks: layer 1b proves, on every region, lot archetype and several seeds, that
the proposal is complete (a house is proposed or a reason is given for every dropped piece), legal (every piece passes `siteProblem` and
`padClash`), non-overlapping, closed (the drawn fence is a loop except at its gate and the creek), and that the laid scene has no problem.

## The gate

### Layer 1: pure logic in `npm test` (no GPU)

| File | What it sweeps | Time |
|---|---|---|
| `src/game/audit/visualKit.test.ts` | every kit piece (about 99, all non-dome plus the sized domes at four sizes) x 7 construction stages x 2 seeds: finite, inside footprint plus overhang, per-category height cap (SCALE v2), lowest point touching the pad (not floating, not sunk), stage 0 shows stakes and the finished piece shows geometry, layer-mesh and triangle budgets, and **every material id the pieces draw resolves** to a finite, in-range, non-magenta material | about 25 s |
| `src/game/integrity/integrity.test.ts` | the runtime validator (below) | under 1 s |
| `src/game/audit/visualPlacement.test.ts` | seed 5 (not used by `sceneAudit.test.ts`) x every region x 2 listings, and every lot archetype x every lot-bearing region at relief 6: the starter proposal complete, legal, non-overlapping, fence closed, scene problems | about 2 min of test time (parallel across files) |
| `src/engine/world/sky/skyIntegrity.test.ts` | every hour (48 half-hours) x every weather kind through the world's own `phaseWeights`, `blendSkyPalettes` and `_applyWeatherToSky`: finite, in range, never black or blown out, a clear noon sky is blue-led, haze never turns lavender, light rig continuous and never zero; every climate x day of the year: season parameters finite, 0 to 1, no contradictions (bloom under snow) | under 1 s |
| `scripts/visualGateCore.test.ts` | the pixel checks of layer 3 on synthetic images (black, white, flat, lavender sky, magenta, blob, no horizon, noise, night) | under 1 s |

The older audits stay the deep checks and are not duplicated: `geometryAudit.test.ts`, `kitGeometryAudit.test.ts`, `perimeter/auditKit`,
`audit/worldGeometry.test.ts`, `placement.test.ts`, `roadBed.test.ts`, `nightWindows.test.ts`, `sim/sceneAudit.test.ts`. `AUDIT_FULL=1` widens them.

### Layer 2: the runtime validator (`src/game/integrity/integrity.ts`)

Runs **once when a piece is built** (`buildLayers`), never per frame, and repairs rather than draws garbage:

- a NaN, Infinity or absurd (over 400 u) vertex is pulled onto the geometry's first good vertex, which collapses the triangles that used it to an invisible hole instead of a spike across the screen (`repairGroup`);
- an unknown kit material id falls back to a plain gray-brown material instead of throwing in the middle of building the world (`kitMaterial`).

Each repair is filed in a bounded log (at most 48 distinct entries, each with a count, the rest only counted): `window.__cb.qa.integrity.entries`.
No standing memory beyond that log and no per-frame cost. The pixel gate reads this log after every frame and fails on any entry.
Not yet auto-repaired (left to the placement rules, which refuse the spot before anything is drawn): floating pieces and overlapping props.

### Layer 3: pixel smoke gate (`scripts/visualGate.mjs`, opt-in)

```
flock /tmp/cb.lock node scripts/visualGate.mjs --quick                  # 1 region, 5 frames
flock /tmp/cb.lock node scripts/visualGate.mjs --out shots/visual-gate  # 4 regions x 11 frames = 44
npm run visual:gate -- --regions desert --only summer-h12              # filter
```

Per region: bare lot (summer noon eye level, winter snow from above), a finished compound (spring morning partly cloudy, summer noon eye and
aerial, summer dusk, fall overcast, winter snow, summer night, fall rain), and the same compound after a raid (damaged). Software GL,
`?lowrender`, `renderFull`, one region per page. Each frame is checked by `scripts/visualGateCore.mjs`:

not NaN, not one flat color, mean luminance in a per-time-of-day band (not crushed, not blown), crushed and blown shares, a clear daytime
sky that is blue-led and never lavender, a night sky that is dark, a horizon (sky band differs from ground band), no magenta region, no flat
placeholder gray, no single flat color filling over 45% of the frame (80% at night, in fog and snow), edge density neither empty nor noise;
plus the runtime integrity log and console errors. The report (`report.md`, `report.json`, all PNGs) names every failing frame and why. It is
**not** part of `npm test` and **not** a CI job (the perf-budget job is untouched): run it before a visual change merges, or add it to the
manual Actions workflow if the owner wants.

## Terrain sense (placement must be physically possible and make sense)

`src/game/audit/terrainSense.ts` is a read-only audit (pure, no GPU) over a `Scene` from `sim/sceneAudit.ts`; `terrainSense.test.ts` runs it across
region x lot kind x seed for the starter compound plus a hand-built hamlet, and on the 14 steep lots (about 1 min of test time). The siting agent
(claude/siting-1) can import the same `terrainSense` and `SENSE` tolerances. Together with `sceneProblems` (water, off-lot, road cut and fill, buried or
hovering pad, door onto a cliff, fence through the creek) it covers: nothing on water or in the creek bed; slope under the footprint within the
piece's tolerance; the pad edge meets the drawn ground (buried by more than 3 ft, or hovering more than 10 ft beyond what the stem-wall footing
carries, without a retaining wall, is a violation); wall and fence runs follow the ground (no post in water, no step steeper than 110 %, no span
over a gully deeper than 12 ft); the drive within 30 % and every building within 440 ft of it; nothing under a cliff (ground rising 30 ft within 60 ft
at over 80 %); nothing below the flood line next to the creek; solar not in the hill's winter-noon shade. It does not check "well near the lowland"
(left to the existing well rules).

### Siting defects found (for the siting agent; not fixed here, `KNOWN_SITING` in `terrainSense.test.ts` fails when one stops reproducing)

- Starter yard fence (`woven_wire` run) spans gullies 14 to 25 ft deep and climbs a cliff step: appalachia hillside seed 2 listing 0 (segments 1, 3, 4), north_woods bluff seed 2 listing 1, pnw steep hillside (segments 3, 4). The line is drawn straight across the dip with no post-to-ground step.
- A solar array or battery shed stands under a cliff (ground rising 33 to 92 ft within 60 ft): appalachia hillside seed 2 solar, north_woods steep bluff solar and battery shed. A hand-built sheep barn the same on hill_country listing 1.
- A farmhouse pad edge buried 3.3 ft by ground rising behind it with no retaining wall: upper_midwest classic 5 ac seed 2.
- The drive's ground profile reads 37 % (appalachia steep hillside) and 85 % (mountain_west steep hillside) near its join: possibly a bridge or culvert deck sampled as ground, so treat as "check by eye" before fixing.
- Starter cabin pad on the county road's cut or fill: mountain_west seed 5 mesa, appalachia seed 5 saddle (`visualPlacement.test.ts`).
- Not hit anywhere in the sweep: below the flood line, a post in water, no road within reach.

## Honest limits

- The pixel checks are coarse smoke detectors. They catch black, blown, flat, magenta, lavender and no-horizon frames; they do not judge beauty,
  a floating toy that is small, or a pale truck. Open the frames.
- Layer 1a bounds are ceilings (a tall category cap), not exact heights; the deep per-kind checks live in the older audits.
- Layer 1c checks the sky and light *palette functions*, not the shader output or the tone-mapped ground color; "ground never black or blown out"
  is covered as a rig floor and ceiling plus the pixel gate, not as a per-material calculation.
- Software GL differs from a real GPU (no real AO, slower shadows); the gate runs at Medium.
- The damage state is the raid damage the sim can apply; weathering and age tiers are material tints and are seen only in the frames, not in numbers.
- Findings the gate caught and did not fix are listed in `docs/DECISIONS.md` (2026-12-07 visual integrity gate) and in
  `KNOWN_OPEN` of `visualPlacement.test.ts`, which fails when an entry stops reproducing so the list can only shrink.
