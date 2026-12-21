# Crop block 60: the pale gray-cream field block

Render only. No sim rule, no save change, no new draw call or caster; `scripts/perfBudget.json` untouched.

**Symptom** (BACKLOG, lots-4 fields-c, scatter54): from the air on `seed=9&region=mountain_west&lot=bench&lotseed=11` one striped field block (about 150 u from camp, on the `terrain` mesh) reads gray-cream next to gold wheat, in every harness "season".

**What it was**
1. The harness: `scripts/scatterShots.mjs` set `clock.startDoy`, but the terrain draws `worldStore.dayOfYear` (the paused clock never syncs it), so every frame was the new game's April 15 (snow line 62 u, `cold` 0.79) with crop slots mid-ease. `setDayOfYear` (snaps the season) plus about 50 drawn frames fixes the tooling.
2. The color: painting each `uCropC` slot a pure color (alfalfa red, wheat blue, range yellow, fallow magenta) showed the block is slot 3, summer fallow. `fallow` sat at linear 0.46 0.36 0.23 all year: brighter and less saturated than wheat (0.60 0.41 0.12), so haze and sun make it gray-cream. Plains aerials show the same pale block.

**Fix** (`engine/world/terrain/cropCalendar.ts`): fallow keeps its winter ends and is disced brown 0.30 0.21 0.12 from late May to mid-August. Test: `cropCalendar.test.ts`.

**Probing tip**: `uFarm` and `uPivot` are rewritten each frame, so toggling them proves nothing; paint the slots instead.
