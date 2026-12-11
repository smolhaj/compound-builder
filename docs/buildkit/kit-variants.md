# Build kit variants (look only)

Branch `claude/kitvar-1`. No sim change and no save bump: a building's variant is derived, never stored.

- `buildkit/variants.ts` (pure): `kitLook(kind, seed, region)` returns a stable `KitLook` from the builder seed (a hash of the placed id and the parcel) and the region (`BuildOpts.region`, set by HomesteadWorld). Kinds: timber cabin, log house, farmhouse, cottage, guest house, Mom's house, barn, sheep barn, coop, outhouse, workshop. Era per kind (rustic, old, mid, new) plus the region's palette choose cladding, roof, trim and door colors.
- `buildkit/variantGeo.ts`: dormers (gable or shed), barn cupola, gable vents, rafter tails and brackets, door hood, porch posts (square, chamfer, turned, log) and railings (picket, cross, rail), window muntins, pediment heads, shutters and flower boxes (only where the neighbor openings leave room), chimney body (straight, slim, shouldered) and cap (crown, hood, pots), stovepipe caps.
- `shell.ts` `applyLook` scales rise, eave and gable overhang and swaps cladding, roof and trim; it falls back to the kind's own shell if the spec would stop validating. A chosen finish wins (`followFinish`), and the chimney, posts and trim follow it.
- Cost: all geometry merges into existing layer x material meshes (a few extra: crop, wood_dark, log_end, brick); nothing is built on Low.
- Fieldstone texture scale 0.14 to 0.25 (BACKLOG).
- Not done: gambrel, hip and saltbox roofs (the shell is two symmetric slabs), lean-tos (they would leave the footprint), housing styles taking a finish.
