# Raid and cutscene visual polish

Area: `src/game/battle/` (BattleRenderer, director, InvasionFx, SceneProps, AftermathProps). View layer only; no sim or save changes.

Method: render a full night raid and aftermath with `scripts/raidMovie.mjs` at 1280x800, open the frames, list defects, fix the small and safe ones, list the rest as follow-ups.

Conflict check with PR #600 (`claude/gfx-disaster-3`): it edits `engine/world/fx/FireFx.ts`, `game/fx/FireFront.ts`, `game/props/RaidDamageRenderer.ts`, `atmosphere/fireSources.ts`, sky and weather. This change stays inside `src/game/battle/` and does not edit those files.

Findings and fixes are recorded in the PR description.
