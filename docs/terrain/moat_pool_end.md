# Moat pool ends (moatpool-40)

Problem: the moat's water edge reads as a blocky stepped line at aerial and low range, worst where the line steps down fast (pool drops) and where the water ends at the bridge gap or a rock cut. The terrain mesh is 0.5 u per cell on Medium; the dug batter is 1 : 2.4, so a drop that the bed makes over 0.44 u is one cell and aliases to a notch in the waterline.

Done (render and terrain only, no state):
1. Drops are longer: `MOAT.stepHalf` 0.22 to 0.5 u (shortened per break where a pool is short, `breakHalf`), and the water surface follows the same smooth bed curve plus its lift (`waterBed(s) + lift`) instead of a steeper ramp, so the width at the waterline does not change across a drop.
2. A gap in the moat (the bridge): the dig eases out over `MOAT.gateRamp` (1 u) inside the gap's edge instead of ending in a wall; the water closes in the same rounded cap a rock cut gets at both ends of every gap.

Not done: refined cells along the moat (tensor axes make that cost whole rows); see BACKLOG.
