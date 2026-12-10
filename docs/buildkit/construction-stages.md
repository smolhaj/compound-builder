# Construction stages (look only)

The shell already shows a build by stage (`buildkit/shell.ts` `layerFractions` / `showStage`: lime plan, stakes, foundation, deck, frame, rafters, roof, walls, openings, finish; the lime plan and scaffold layers). Stage and fraction come from the sim (`Structure.stage`, `done / stage hours`), so the estimate on the card ("ready about May 22", `sim/homeEta.ts`) and the picture agree.

This layer adds life on the site, with no rule change and no save change:

- **Lumber stack** (`buildkit/siteDress.ts`): from the first supplied stage, one stack by a side wall; its courses (1 to 6) follow the share of the job's person-hours still to do; gone in the last strokes of the finish.
- **Ladder**: leans on the left wall from framing through the siding (until 90 percent of it).
- **Workers**: `sim/siteHands.ts` counts people with task `build` on the structure plus a hired crew of four in its weekday hours; at most four are drawn. They stand on the working faces; from the roof stage the first goes up the ladder. 0.28 tall, so a person for scale.
- **Cost**: one wood mesh and one vertex-colored crew mesh per site (`SITE_MESH_CAP = 2`), rebuilt only when the stage key changes, shadow casters. A test caps meshes and triangles. Finished buildings carry nothing.
- A work lamp on a tripod (emissive, no light source) stands by the lumber and glows at night.
- The tube scaffold comes down when the roofing starts.
- **Animation** (no extra draw calls, no per-frame CPU work): the crew mesh carries a vertex patch with one shared time uniform. The tool arm (hammer, shovel) swings, and the second hand walks along the right wall from the lumber stack toward the front and back (legs swing, it turns at each end and pauses). The lumber lies along the right wall, clear of it. The shadow moves with it (a custom depth material). `setSiteClock(t)` fixes the clock for a repeatable frame.
- **Roof trim**: the dark ridge cap, gutters and downspouts (the roof layer's chimney-cap material) appear with the openings in the siding stage, never with the rafters or the first sheets (they were a dark ridge board standing clear of the gable and a pole hanging at the eave).
- **Perimeter runs** under construction (`runSitePlan`, `perimeterGeometry.ts`): at the working end a mason works facing the wall and a carrier walks the flank from a stack of cut stone (stone wall) or timber (fences, palisade) to the end; earthworks get two diggers. A stone wall is raised in steps: the last five bays stand lower and step up to the finished part, with no coping or post until topped out, and the end pillar is as high as the course there. Same three-mesh cap.

Frames: `node scripts/stageShots.mjs --out /tmp/claude-0/stages` (not committed).
