# Interiors pass: eye-level, cutaway, x-ray, night

Area: the modular build kit (`src/game/buildkit/`): rooms, furniture, lived-in clutter, weathering, stages, damage and the look of a house in the V views.

Method (no new mechanics, no state fields, no save bump):
1. `scripts/interiorShots.mjs` frames one furnished house per kind at eye level, in cutaway and x-ray, day and night (1280x800).
2. Open every frame; list what is wrong (camera inside geometry, floating or clipped furniture, person scale at doors, interiors that disagree with the sim: beds, stove, stored food).
3. Fix small defects in the kit; add procedural detail only as merged geometry inside the perf budget (`npm run perf:budget` numbers are not raised).
4. Record what was and was not verified in the PR.
