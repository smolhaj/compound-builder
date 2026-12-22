# Fortress siting (Fort 108)

Placement only. No state, no balance, no save bump. Every defense the planner laid before it still lays where the ground allows; what changed is where, and what is left out when there is no honest spot.

## The problem

PR 817 added `layDefenses` (opt-in `SWEEP_DEFENSE=1`) to the placement sweep. It lays the fortress (stone wall, four towers, gate garage, motor court, a second ring with a sally port) and a moat on top of a grown hamlet, then runs the scene audit. Over seeds 4, 9 and 11 (126 places) the unfixed planner made 232 findings in 92 places. The planner never asked the ground a question: `planFortress` / `planRings` pick tower, garage and court spots with `clearOf` (distance to buildings) and `wet` (the creek) only.

## Fixes at the root

1. **Ground rules for every piece.** `PropertyGeometry` gets `site` (the placement tool's `SiteQuery`), `water` (open water: lake or creek channel) and `bedDelta` (how far the road's bench moves the ground). `siteWhy` / `siteFit` (`sim/fortress.ts`) run `siteProblem` (water, slope, off the lot, road bank, fence, overlap) and `padClash`, then `gentlePadClash` (new, `buildkit/padRules.ts`): `padClash` skips the wall-less kinds on both sides (tower, gate garage, motor court), so a tower's 0.9 u skirt buried a forge and a court cut a step into its garage. The gate garage and the motor court stand across the drive by design: the drive's own lane is not "blocked" for them, but the road bench under the footprint must leave the ground within the hover tolerance of the floor (`road_bench`).
2. **Towers.** Outer ring: `towerSites` tries the corners, the mid-spans and a point every 3 u of wall, slides a failing site up to 3.2 u further in, and drops it only when nothing fits. Inner rings: same rule (`RingOptions.fits`), a point every 2.5 u. A tower keeps the same clear distance from every building as the outer ring's.
3. **Walls that meet water.** `planPropertyWall` and `planRings` bar every stretch of line that stands in open water (not only the creek line): `creek_bars` close the gap (a person cannot swim, wade or climb through, so the line stays closed), no post stands in the water. The sweep's own "no crossing" test accepts exactly this.
4. **Rings round domes and dense hamlets.** `buildingRects(s, { domes: true })` makes the compound ring and the inner rings bend round a dome shell. `avoidRects` could wind the outline round overlapping boxes without end (a plains place never came back: 20,000 points); `boxRoute` is one lap at most, collinear points are dropped, a size cap gives the outline up unchanged and `outlineCuts` tells `planRings` the ring would still cut a building, so a hamlet too dense for a ring gets fewer rings (the note already says so).
5. **Rock face.** A square ring that would stand on ground steeper than 200 percent draws its cliff sides in 1.5 u at a time when the result clears the cliff and every building; otherwise it is logged (`KNOWN_OPEN`, BACKLOG).
6. **Garage at the property line.** The garage's footprint ended 0.04 u past the wall line; where the core ring stands on the property line that was "off the lot". It stands 0.02 u inside.
7. **Harness moat.** `layDefenses`' moat hugs closer (5, 3.5, 2.5, 1.5 u) when its line would run along the county road or put a corner on the drive.

## Not done

See `docs/BACKLOG.md` lines tagged fort108.
