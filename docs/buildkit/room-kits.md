# Room kits by use, and building age (branch `claude/roomsage-1`)

Look only. No new sim rule, no save bump (`Structure.furnish` already holds set ids; age is derived).

## 1. Room kits
- Six kits join the four generic furnishing sets (`sim/furnishSetDefs.ts`): **Kitchen** (counter run with sink, icebox, jar shelves, work island and stools), **Bunk room** (two bunk beds, trunk, rug), **Workshop** (bench with vise, pegboard tool wall, table saw, stool), **Sick room** (two cots, washstand, supply cabinet, exam lamp and tray), **Gun room** (two steel racks, ammo-can rack, cleaning bench), **Schoolroom corner** (chalkboard on the wall, teacher's table, two school desks).
- Same price and comfort as a set: one bundle of lumber from stock, a tenth of a strain point for the main home under the existing cap (`SET_COST`, `SET_COMFORT`, `SET_COMFORT_MAX` in `sim/furnishSets.ts`). No new number.
- Geometry in `game/buildkit/furnishDress.ts` (`KIT_ITEMS`): the same packer as the sets (against a free wall, clear of the house's own furniture, door zones, partitions and floor hatches); pieces are interior-layer pieces, so they show in cutaway and x-ray. Furniture comes from `Furniture.*` and the bunker kit (`cot`, `gunRack`, `examGear`).
- **Furnish what fits** picks by job: `sim/roomJobs.ts` ranks the ten by what the home is for (a kitchen always; the bunk room first when there are more people than beds, plus a bonus in a guest house or modular home; the schoolroom corner when children live there and no schoolroom stands; the sick room when someone is hurt; the gun room only when the place owns guns; the workshop when no workshop or forge stands). `autoFurnish` installs in that order until floor or lumber runs out. The card lists "This home suggests: ...".
- Honest limit: kits are packed against free wall runs only, so a small or full home takes few (a farmhouse takes the dining set; a lodge takes most). Noted in BACKLOG.

## 2. Building age
- `sim/buildingAge.ts` (pure): new / lived-in / worn from the same years the shader weathering already uses (`game/atmosphere/aging.ts` `structureAge`: moss, rust, fade, graying, grime stay as they are) plus the repairs still owed (a year and a half each, three for a lost roof). Thresholds 2 and 8 years. Land that came with the place carries its built year. No new state.
- New in the geometry (only the gabled shells; `agesLook`): wall patches in one vertex-colored kit material `age_wear` (`game/buildkit/ageDecals.ts`: grime at the foot; worn adds moss, faded chalky patches and rust streaks under eaves and sills); the fascia, gutter and porch beam sag (more when worn); worn also has a few roof sheets in a second metal. Extra meshes: at most two (walls patches, roof patch sheets), none on a new building (a test caps it). The world redraws a building only when its tier changes (`looksKey` carries it).
- The selected building's Look and furnishing section shows "Age: Worn: 12 years old, repairs owed".
