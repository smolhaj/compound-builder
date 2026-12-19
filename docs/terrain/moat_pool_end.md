# Moat pool ends (moatpool-40)

Problem: the moat's water edge reads as a blocky stepped line at aerial and low range, worst where the line steps down fast (pool drops) and where the water ends at the bridge gap or a rock cut. The terrain mesh is 0.5 u per cell on Medium; the dug batter is 1 : 2.4, so a drop that the bed makes over 0.44 u is one cell and aliases to a notch in the waterline.

Done (render and terrain only, no state):
1. Drops are longer: `MOAT.stepHalf` 0.22 to 0.5 u (shortened per break where a pool is short, `breakHalf`), and the water surface follows the same smooth bed curve plus its lift (`waterBed(s) + lift`) instead of a steeper ramp, so the width at the waterline does not change across a drop.
2. A gap in the moat (the bridge): the dig eases out over `MOAT.gateRamp` (1 u) inside the gap's edge instead of ending in a wall; the water closes in the same rounded cap a rock cut gets at both ends of every gap.

Not done: refined cells along the moat (tensor axes make that cost whole rows); see BACKLOG.

# Moat bridge 43: one pool under a covered bridge

Cause found by moatpool-40's ray probe: the ground falls about 0.7 u over the 3.5 u under a covered bridge, so `moatPools` (tol 0.16) cut the span into a chain of short steep pools. Options were (a) a minimum pool length (water over a bed that is not level), (b) a bridge site with under 0.2 u of fall (the player picks the site), (c) level the bed under the gap. Chosen: (c).

- `planMoatChannel(pts, natural, levelSpans)`: every sample within `w / 2 + MOAT.levelMargin` (0.5 u) of a covered gate's `at` takes the lowest natural bed in that range, so the span is one pool; the drops stand at its ends (the 1 u drop rounding of moatpool-40 is unchanged). The uphill end of the span is cut deeper by up to the fall across it.
- `HomesteadWorld.channelOf` passes the moat gates that a covered bridge covers (the complement of `openGates`, so the dry/wet logic, `moatHeight` gates, `MOAT.gateRamp` and a gap with no bridge are unchanged) and adds them to the channel cache key.
- The stone lip over a closing cap: radii scale with the water's own cap factor and the lip settles onto the ground as it narrows, instead of being cut off at the first cap station. Frame 06e1 (person on the bank) shows the same square lip end before and after, so the square end seen there comes from something else (a terrain rise over the lip plane or a creek/span skip); not found.

Probe (BEDPROBE in scripts/showcase/fortress.mjs): water 10.84 to 10.17 over the span before; 10.02 flat across it after.
