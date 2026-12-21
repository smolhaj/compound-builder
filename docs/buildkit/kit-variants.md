# Build kit variants (look only)

Branch `claude/kitvar-1`. No sim change and no save bump: a building's variant is derived, never stored.

- `buildkit/variants.ts` (pure): `kitLook(kind, seed, region)` returns a stable `KitLook` from the builder seed (a hash of the placed id and the parcel) and the region (`BuildOpts.region`, set by HomesteadWorld). Kinds: timber cabin, log house, farmhouse, cottage, guest house, Mom's house, barn, sheep barn, coop, outhouse, workshop. Era per kind (rustic, old, mid, new) plus the region's palette choose cladding, roof, trim and door colors.
- `buildkit/variantGeo.ts`: dormers (gable or shed), barn cupola, gable vents, rafter tails and brackets, door hood, porch posts (square, chamfer, turned, log) and railings (picket, cross, rail), window muntins, pediment heads, shutters and flower boxes (only where the neighbor openings leave room), chimney body (straight, slim, shouldered) and cap (crown, hood, pots), stovepipe caps.
- `shell.ts` `applyLook` scales rise, eave and gable overhang and swaps cladding, roof and trim; it falls back to the kind's own shell if the spec would stop validating. A chosen finish wins (`followFinish`), and the chimney, posts and trim follow it.
- Cost: all geometry merges into existing layer x material meshes (a few extra: crop, wood_dark, log_end, brick); nothing is built on Low.
- Fieldstone texture scale 0.14 to 0.25 (BACKLOG).
- Not done: gambrel, hip and saltbox roofs (the shell is two symmetric slabs), lean-tos (they would leave the footprint), housing styles taking a finish.

## Other regions (kitregions-1)
- Bug fixed: `HomesteadWorld` passed the climate id (`desert_southwest`, `great_plains`, `pacific_northwest`) as the kit region, which is not a `RegionId`, so the desert, plains and Pacific Northwest silently used the Mountain West palette. It now passes `regionId` (the site's own region).
- `scripts/kitvarShots.mjs` stages each frame group (house row, barn row, the four close-up houses) on its own flat, dry, tree-clear spot: candidate origins are scored for trees, slope, drive and creek over the footprint (camera included), the rest of the trees in the footprint are felled (no stumps; stands in for a cleared yard), a scale figure stands in front of the named houses, and the camera is searched (raise, then turn) until its ray to the target is clear of terrain, crowns and buildings. Regions: any region id, or `coastal` (the PNW lake-cove lot).
- Shake roofs read as rust-orange in the frames (tan tabs plus a little silver); the tabs are now a weathered brown-grey (materials.ts `paintShake`).
- Bracket eaves (kitregions-2): the knee brace was a 45 degree bar rising outward from under the eave, but the roof slopes down going out, so the tips came up through the roof and showed as short cream or dark sticks on top of it. Each brace now runs from the wall a little below the eave to the soffit near the eave's end, under the roof plane.
- Shaded walls read teal: a vertical face gets half the hemisphere's sky (light blue) and half its ground (saturated grass green 0x4a7c3f), which on a cream wall is teal. The hemisphere ground is now a less saturated 0x60704e (WorldScene day regime and the initial light).
