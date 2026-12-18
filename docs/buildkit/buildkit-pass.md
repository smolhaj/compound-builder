# Building and base design pass

Branch `claude/buildkit-1`. Three parts, all cosmetic or tiny; no new numeric systems, no save bump (new `Structure` fields are optional, the repo's usual "optional, so no save bump").

## 1. Finishes (wall and roof looks)
- `sim/finishes.ts` (pure): wall finishes board and batten, lap siding, painted lap, log, stone, stucco, cedar shake; roof finishes standing-seam metal, asphalt shingle, cedar shake, sod. `Structure.finish?: { wall?, roof? }`. Pure look: price, hours, fire, cover, heat do not change (housing styles keep their own numbers).
- Which pieces take it: houses (cabin, log house, cottage, guest house, mom's house, farmhouse, modular home) and wooden outbuildings (outhouse, coop, sheep barn, barn, schoolroom, grain mill, trade post, meeting hall, clinic). Housing styles with their own material (stone house, adobe, lodge, container) do not.
- Geometry: `buildGabled` swaps `spec.outer` / `spec.roof` for shared kit materials (no new geometry, no new draw calls: one mesh per layer x material as before). Three new procedural normal-mapped materials: `stucco`, `sod`, `shake`.
- Offered at placement (a card with swatches drawn from the materials' own textures) and on the selected building (change later, free: it is paint and siding, not a build stage). The Build menu card lists the finishes a piece can take.

## 2. Furnishing sets
- `sim/furnishSets.ts` (pure): four sets for homes: Dining and pantry, Bedroom, Sitting room, Workroom. `Structure.furnish?: string[]`. Beds and the stove already come with the house and are what the sim counts; sets add the rest and do not change sleeping capacity.
- A set costs one bundle of lumber from stock (existing material and price). Tie-in: each installed set gives a tenth of a strain point of comfort for the main home, four sets together 0.4, inside the existing comfort piece cap (`PIECES_MAX`). Owner can retune.
- Geometry: `game/buildkit/furnishDress.ts` packs each set against a free wall of the shell, avoiding furniture, partitions, door and floor-hatch clearances; a set that does not fit is left out and the panel says so from a pure area estimate. Pieces live in the `interior` layer, so they show in cutaway and x-ray.

## 3. Fortification looks
- Blueprint overlay marks read the sim: plain walls show material, how much of a crew they stop and any top add-ons; gates show the kit on the drive (intercom, motor, double gate, gate house); towers show reach, floodlight, gun or turret.
- Catalog: wall and tower cards already list tiers; the eye-test frames compare them.

## Method
Frames from `scripts/buildkitShots.mjs` (day and night, eye level and above, a person for scale, 1280x800 and 1512x860), all opened; frames stay in /tmp/claude-0/buildkit/ (not committed).
