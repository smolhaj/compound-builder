# Night raid readability (raidnight68)

Presentation only: no sim rule, no state field, no save bump, no new real lights, no new shadow casters, no new draw calls.

## What was wrong (QA 39, first hour 52, PRs 755, 758, 764, 775)
1. The Night fires interlude ("They have pulled back" orders card) read as a lit evening while the clock said 2:19 AM and the scenes before and after were dark blue.
2. The raid scout was black clothes on a dark field: only his ring and the moon rim marked him.
3. The Watch prompt at night was a near-black lawn.

## Findings
- The orange was not `horizonFire` seen from the fire's side. `horizonFire` and the fire haze are the same number everywhere in one night (`oasisGrade.gradeDelta`: presence times dusk). What changed between a scene and the orders card was `inside` and `safety` of the oasis grade: the cutscene camera at the house, with the battle stopped (`safety` recovers when `battle.playing` is false), is "inside a held place", which adds the amber cast, `warmAdd`, a gold haze and keeps less of the night's blue shift (`nightKeep`). That is right for a player standing in a safe yard and wrong inside a raid cutscene, where one night must be one grade.
- Fix: while the cutscene player is active the oasis `inside` is capped at 0.15 (`CUTSCENE_OASIS_INSIDE` in `GameCanvas.tsx`). Peacetime and normal play are untouched (collapse 0 gives the same grade; outside the cutscene `inside` is unchanged).

## Changes
- Scout (`BattleRenderer.dressRaider`): at night a slate shirt, charcoal pants and a dark slate cap instead of near-black, so the moon rim and the ring outline a figure with a body. Day colors unchanged.
- Watch prompt: `cutsceneLift` 0.55 in the prompt phase (the scene lift is 1). Same uniform multiplies as the scenes use; nothing new is drawn.

## Not changed on purpose
nightFill, nightDim, window glow, rim color and strength, lantern lights, ring colors.
