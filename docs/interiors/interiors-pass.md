# Interiors pass: eye-level, cutaway, x-ray, night

Area: the modular build kit (`src/game/buildkit/`): rooms, furniture, lived-in clutter, weathering, stages, damage and the look of a house in the V views.

Method (no new mechanics, no state fields, no save bump):
1. `scripts/interiorShots.mjs` frames one furnished house per kind at eye level, in cutaway and x-ray, day and night (1280x800).
2. Open every frame; list what is wrong (camera inside geometry, floating or clipped furniture, person scale at doors, interiors that disagree with the sim: beds, stove, stored food).
3. Fix small defects in the kit; add procedural detail only as merged geometry inside the perf budget (`npm run perf:budget` numbers are not raised).
4. Record what was and was not verified in the PR.

## Baseline findings (farmhouse, 5 frames opened, day only)
- Cutaway (high and low): ground floor is furnished and reads well (stove, pantry shelf, table, sofa, rug, bookcase, bed, stairs). The stone chimney stack runs off the top of the frame as a bare column once the roof is cut away; minor.
- X-ray: upstairs beds and bunks show, ground-floor furniture is washed out by the ghosted walls; readable.
- Eye level: no camera inside geometry. The default camp pickup sits against the porch steps and fills the foreground in the front and cutaway-low frames (test layout, not a kit defect). No person is in any of these frames, so person scale at doors is NOT yet checked.
- Night frames and the person-at-door frames were not captured (the shared GL lock queue never reached this job; the first run's browser died before the night shot).

## Changes
- Cutaway view now hides the chimney layer with the roof (verified: the bare column is gone in farmhouse cutaway-high).
- Farmhouse: pantry shelf (drawn from stored food), dishes, cutting board and bread on the counter, slept-in bed, slippers and laundry basket upstairs (pantry and counter verified in cutaway-high; upstairs items not confirmed in an opened frame).
- Blue prop at the upper right of cutaway-high: a family member seen from above (blue top, skin-colored head), not a stray prop.
- Pickup against the porch steps: the camp fleet's truck parks at the camp; the test house sits 3 units from camp, so this is test layout, not a clipping bug.
- X-ray ground floor is still washed out: the upper floor is a 'loft'-layer mesh that is not ghosted; a tried fix on `bldg_deck_floorboards` did nothing, was reverted. Open.
- Windows are dark at night in the full view because nobody is in the room in the test (room lamp follows nightLife); the cutaway night frame shows the lamps lit.
- The farmhouse night-eye / night-cutaway frames crashed the software-GL browser twice; not captured.
