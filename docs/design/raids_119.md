# Raids 119: defense and raid leftovers

Presentation and placement only. No state, no balance, no save bump; raid outcomes are untouched.

## Raid cutscene
- Wake opening: the wake's first beat names mourners still walking in. The director deferred the cut and let the assault's last wall shot run on (about 5 s, the fallen a speck at the fence). It now cuts at once to the fallen with the mourners on their way (`_loose` vigil).
- Hostage grab: in the live player `cutNav` turns a grab into a `hostage` event when the captor reaches the captive, and sends `taken` only when the captive has run to the end of his route, out of the picture, so the pair cut never fired. The director now cuts on `hostage`.
- Night silver sheen, far crew in the first seconds of the white flag, fortress staging: see the PR text (frames and what was found).

## Fortress planner
- Inner ring in a dense hamlet: `avoidRects` merges boxes that overlap or touch into the box round them before it routes (`mergeOverlapping`). Before, 284 of 400 dense random hamlets made the router give up; now none do.
- A retaining wall under the lane pad is not done (needs the pad planner, terrain mesh and wall mesh to take a lane pad): BACKLOG.
