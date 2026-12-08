# Forest clearing lot (design note)

Status: built on `claude/lots-3`, stacked on `claude/lots-2` (#628). Owner brief: a lot that is an open glade ringed by dense forest.

## What it is
`LotKind` `forest_clearing` (`src/sim/lots.ts`): a flat meadow floor about 100 m across, a small creek across its south side (always water, never a lake), and a rim of forested hills all round it. The rim is lowest toward the road, so the drive does not climb a hill.

## Rules it follows
- Pure seeded height function, `campAt` on the north side of the glade (the rim is the north wind break), `LotField.open` (new, derived, not saved): 1 in the glade, 0 under the trees. The terrain's timber cover reads it: dense woods outside, none inside (`ParcelTerrain._lotCover`).
- Offered in Appalachia, the Pacific Northwest and the North Woods, on a forty only (like the other room-hungry kinds). Not in the Mountain West: there the trees are sparse conifer and a glade is no feature.
- Listing: timber is at least 1.3 (heavy), soil is never deep (little ground for a field), water is a creek. Groundwater factor 0.7 (shallow, near the creek).
- Short sightlines come from the trees; the wind shelter from the rim. No new mechanic: climate, siting and listing read the same stats as every other kind.
- Save: `Site.lot.kind` gains an id; pass-through migration step, no back-fill (v140, renumber at merge).

## Visual fixes in the same change
- Plateau wall: a sheer face (cliff drops 80 percent of the height in a narrow band), a scree apron below it, vertical striations and fluting in the terrain shader on faces steeper than about 65 degrees (horizontal bedding fades there, so the wall no longer reads as a terrace).
- North scarp on a ridge or bench: a narrower face (about 1.2 units, was 2.8) so it is a wall and not a broad ramp.
- Crossing eye frames in `scripts/sitingShots.mjs` choose the road point with the clearest line to the deck.
