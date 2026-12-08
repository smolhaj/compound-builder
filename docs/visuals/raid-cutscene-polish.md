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
