# Raid and cutscene visual polish

Area: `src/game/battle/` (BattleRenderer, director, InvasionFx, SceneProps, AftermathProps). View layer only; no sim or save changes.

Method: render a full night raid and aftermath with `scripts/raidMovie.mjs` at 1280x800, open the frames, list defects, fix the small and safe ones, list the rest as follow-ups.

Conflict check with PR #600 (`claude/gfx-disaster-3`): it edits `engine/world/fx/FireFx.ts`, `game/fx/FireFront.ts`, `game/props/RaidDamageRenderer.ts`, `atmosphere/fireSources.ts`, sky and weather. This change stays inside `src/game/battle/` and does not edit those files.

Findings and fixes are recorded in the PR description.

## Findings (night ram raid, 1280x800, frames kept outside the repo)
Fixed:
- A tracer rod passing near the lens drew as a huge yellow slab: rod thickness now scales with distance to the camera (BattleRenderer).
- The pulsing red alarm light washed the house fight and the yard around the house red: intensity 6 to 2, range 14 to 9 (BattleRenderer).
- Truck headlamps blew out the ground and bushes and drew a hard gray beam wedge: spot intensity 70 to 36, beam opacity 0.085 to 0.022 (InvasionFx).

Follow-ups (not fixed):
- A raider's head fills the bottom-left corner of some fight frames; the director's figure-in-lens check only tests the view axis (director.ts, ACTOR_LENS_R).
- The wide approach shots show raiders as tiny red markers on empty field.
- A faint headlamp beam wedge and bush glare still show when the camera is next to the truck.
- A large red blood disc sits at the base of the house wall during the house fight.
- The final scene frames show an empty fence for several seconds.
- Aftermath scenes (burial, cleanup, questioning, hostages) were not rendered in this pass.

## Round 2
Fixed:
- The figure-in-lens test in `director.ts` now tests a cone that widens with the field of view, not only the view axis (a raider's head filled a picture corner).
- The night wide shot used the whole-fight view from the house, so a far crew was a few red specks. The crew-centred wide shot (daylight only before) now also runs at night. Re-rendered: the crew reads as a line of figures with rings.
- The "red disc at the house wall" was not blood: it was a raider's distance marker (pip) scaled up and seen by the cutaway camera. The code said markers start at 14 units but used 6; now 14.

Not done:
- Burial, cleanup, wake, questioning, hostage, white-flag and parley scenes were not rendered. `scripts/dramaShots.mjs` no longer stages a family death (it searches 500 days of one seed and finds none, `best` stays null); a seed sweep like `sim/raidDrama.test.ts` does would be needed.
- No daytime raid frames: the default raid movie finds no fire scene at hour 14 and the drama harness cannot stage one.

## Round 3 (daytime raid with a family death, seed 3 of the sweep, noon, 1280x800)
Seen and fine: daylight lighting and sky read well; the wake ("Ray doesn't get up") shows the body and a small blood pool at the wall; the aftermath card agrees with the replay here (Killed: Ray).
Defects (not fixed):
- Burial shots: while the captions say "Gabe and Wren dig the grave / They carry Ray to the grave / They lay Ray in the ground", the camera (kind `vigil`, no fallback logged) shows the house exterior for about 10 s with nobody in frame. The diggers are elsewhere; the vigil shot's subject is out of view or the shot picks the wrong place. Needs a look at the burial beats in `sim/raidDrama.ts` (diggers[0] vigil) and the vigil search in `director.ts`.
- Earlier night run: the report card said "2 killed" while the Killed row said "no one" (Standard drag-to-cover keeps the person alive; the card text and breakdown count replay deaths, `battle.ts` `deadHome` and `raidBreakdown.ts`). A sim/report decision, not changed.
- Possible sky/clock mismatch: a strong orange dusk band at 11 PM in one run.
Not rendered: cleanup (blood and repair), questioning, hostages, white-flag, parley.
