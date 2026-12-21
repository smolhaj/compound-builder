# Farmland 83 (render only)

Problem (region sweep 76, ranked 2): neighbor farmland read flat. Crop fields were one colour each, the ground round a neighbor's farmstead was a bare meadow plane, the desert farm view an empty beige plane, the Rust Belt farm a vast bare green slope, and the PNW farm had a blue and yellow slab (the tarps).

## What changed
- **Terrain shader, crop block** (`TerrainRenderer.ts`): every field gets its own tint and soft patches (low-frequency noise keyed by the field hash), then marks by how it is worked. `cropCalendar.cropTexture(id)` gives each slot a kind (uniform `uCropK`):
  - hay / meadow (hay, alfalfa, grass seed): wide mown bands (alternate passes light and dark) and a narrow swath row on every second pass;
  - row crops (corn, soy, wheat, cotton, vegetables, silage): a lighter, trodden headland strip inside the edge, tramlines every 12 units, a wet low corner;
  - pasture and range: dung / worn patches, scuffed edges, and in dry regions scrub dots, gravel flecks and a dry wash band;
  - fallow: disc-pass bands and crusted patches;
  - pivot circles also carry tower wheel-track rings every 16 units.
  Marks fade out with the existing `rowsK` distance fade (150 to 520 units), so far fields stay clean and cost nothing extra.
- **Farmstead dressing** (`regionalFarmsteads.fieldDress`): a paddock fence round the home field (board, wire or low stone by region, open at the lane side), a hedgerow or tree line outside it, round bales in the hay regions. Desert has no crop fields, so it gets 30 scrub clumps, an irrigated alfalfa strip with a head ditch and a sandy meandering wash. All instanced boxes and domes through `RegionalProps` (no new draw calls); `RegionalProps.shrub` is new.
- **PNW tarps**: weathered gray-green and gray drapes over the top of the straw stacks instead of a white or bright blue slab.

No state, no sim rule, no save bump. Frames stay in `/tmp/claude-0/farmland83/` (not committed).

## Cost
`scripts/perfBudget.mjs --scenes mountain --tiers medium,high` main vs branch: medium calls 359 to 360, triangles 742,570 to 748,270, shadow triangles 238,674 to 238,674, heap 95.54 to 93.98 MB; high calls 358 to 360, triangles 1,041,566 to 1,047,266, shadow triangles 290,110 to 290,110, heap 111.72 to 110.32 MB. The fence is a new non-casting `thin` shape (a first version cast shadows and went over the shadow-triangle budget), and `RegionalProps.finish` now releases its Matrix4 lists after the instance buffers are built (that is the heap saving). `loadMs` is over 60 s on main and branch alike on this loaded box.
