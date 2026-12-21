# Cliff walls, talus, outcrops and moats at a cut (design note)

Visual only: no sim or balance change, no save change. Branch `claude/terrain-1`.

## Problem
A lot's height field (`sim/lots.ts`) can fall 3 to 5 u in about 1.5 u (plateau and scarp walls, mesa and canyon walls). The terrain mesh has cells of 0.35 to 0.8 u, so it draws that as a steep ramp, not a face. The moat tool also digs through a face (`waterClips` did not look at cliff cuts).

## What is built
- `game/terrain/cliffFaces.ts` (pure): marching squares on "slope over 1.1" over the lot rect, keeping only the edges where the steep ground is uphill (the FOOT of a face), then for each end of a foot edge a climb up the gradient to the top of the face. Only narrow faces get a wall (run from foot to top under 2.8 u): a broad slope such as the canyon mouth's reads better as the shaded ground it is than as a slab (a first try gave it a monolith). Output: `CliffSeg` (foot edge, ground y at each end, top points, outward normal).
- `game/terrain/CliffWalls.ts`: one merged mesh per lot with vertex colors (no texture): a fixed row count per segment (6 / 9 / 12 by quality) so neighbors share their vertices, bedded ledges and roughness from world position only (no cracks) and a buried skirt under the foot (no cap: from above the wall is culled and the old ramp shows behind its lip). Cast shadows from Medium up.
- `HomesteadWorld._lotFeatures` (lots only): builds the wall, adds talus boulders along each foot (3 in 4 segments are skipped, fewer at low quality) and up to 7 stacked-slab outcrops on bare, gentle ground. Both go into the existing instanced `RockField`, seeded by the parcel seed.
- Moats: `ParcelTerrain.cliffAt` (slope over `CLIFF_CUT_SLOPE`). `game/terrain/moatCuts.ts` finds the stretches of a moat's center line whose ground, or a channel's width to either side, is a face, and the world draws the moat only in the wet pieces between them (run ids `<id>~<n>`). The sim run is untouched; `waterClips` reports `moat across a cliff cut` for it, so the planner (showcase scripts, the tool) can route round.

## Not built (see docs/BACKLOG.md)
New lot kinds with gullies, ponds and terraces need new height functions in `sim/lots.ts` (a sim change and save-listing change); the existing kinds already have terraces (cutbank hillside, bench), ponds (bluff, cove, bowl tarn) and creeks.

## Tests
`game/terrain/cliffFaces.test.ts` (faces found, orientation, determinism, the real lots), `moatCuts.test.ts`, `game/audit/cliffCuts.test.ts` (plateau lot: wall strips drawn, moat across the face flagged and drawn in pieces).
