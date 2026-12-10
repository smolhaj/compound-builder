# Construction stages (look only)

The shell already shows a build by stage (`buildkit/shell.ts` `layerFractions` / `showStage`: lime plan, stakes, foundation, deck, frame, rafters, roof, walls, openings, finish; the lime plan and scaffold layers). Stage and fraction come from the sim (`Structure.stage`, `done / stage hours`), so the estimate on the card ("ready about May 22", `sim/homeEta.ts`) and the picture agree.

This layer adds life on the site, with no rule change and no save change:

- **Lumber stack** (`buildkit/siteDress.ts`): from the first supplied stage, one stack by a side wall; its courses (1 to 6) follow the share of the job's person-hours still to do; gone in the last strokes of the finish.
- **Ladder**: leans on the left wall from framing through the siding (until 90 percent of it).
- **Workers**: `sim/siteHands.ts` counts people with task `build` on the structure plus a hired crew of four in its weekday hours; at most four are drawn. They stand on the working faces; from the roof stage the first goes up the ladder. 0.28 tall, so a person for scale.
- **Cost**: one wood mesh and one vertex-colored crew mesh per site (`SITE_MESH_CAP = 2`), rebuilt only when the stage key changes, shadow casters. A test caps meshes and triangles. Finished buildings carry nothing.
- A work lamp on a tripod (emissive, no light source) stands by the lumber and glows at night.
- The tube scaffold comes down when the roofing starts.
- Perimeter runs already draw by progress; their crews are not dressed yet (BACKLOG).

Frames: `node scripts/stageShots.mjs --out /tmp/claude-0/stages` (not committed).
