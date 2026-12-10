# Night light pass (visual only, no save bump)

Problem: night frames were a flat deep blue, home windows read as dark or cold-white glass, a fire pit threw a pool only a few feet wide, a burned wreck was a black cut-out.

Changes (no new real lights, no new draw calls, no budget change):
- Grade (`ColorGradingShader.ts`): the Purkinje blue shift now leaves bright, saturated orange pixels (lit panes, lamps, fire; gated on luminance so a red-painted wall in moonlight stays dark) their colour.
- Moon value (`nightAerial.ts`): eye-level lift 0.2 to 0.25; the moon directional gain from above 1.5k to 3.2k (form on roofs and ground); a slightly higher cool floor.
- Sky (`ProceduralSky.ts`): a wider teal fall-off up the dome and a low violet horizon band, so the night sky is a gradient.
- Windows (`materials.ts`): electric light is a deeper orange (and a bit stronger, 1.8), oil a bit stronger (1.5), spill pools match.
- Fire pit (`props/firePit.ts`): the existing point light reaches 3.2 (was 2.0) and is 30 percent brighter at night; the additive ground pool is 0.55 wide (was 0.34).
- Burned wreck (`RaidDamageRenderer.ts`): a faint warm charcoal self-light so the moon finds the stubs.

QA: `scripts/night-mini.mjs` (fast, one farmhouse, cottage, cabin village, fire pit) and `scripts/night-ranch.mjs` (the ranch showcase night frames plus a cabin village). Frames stay in /tmp, never in the repo.

## Glow follow-up (claude/glow-1, visual only)
- The farmhouse windows were lit all along in play. `scripts/night-mini.mjs` and `night-ranch.mjs` draw through `renderFull('medium')`, which crosses the detail-tier line and rebuilds every building; a rebuilt group starts on the unlit base window material and the next frame's Atmosphere pass lit it, after the screenshot. `Atmosphere.relamp` (called from `HomesteadWorld._rebuild`) now gives it its last lamp at once. QA scripts should also load with `&looktier=medium` so no rebuild happens (`scripts/night-glow.mjs`).
- Cabin village: one lamp pane and one ground pool per cabin, on the green side, in the same shared glow and spill materials as every home; `BUNKHOUSES` (Atmosphere) lights it when a person housed there is awake.

## Night 2 (claude/night-2, visual only)
- Tilled soil and crops keep a little moon value at night (`kitMaterial` soil / crop emissive, driven from `setWindowGlow`'s night factor), so a field plot or garden bed is dark soil, not a black hole beside the grass.
- Forest crowns (`ForestRenderer`) use the vegetation `nightDim` (0.62) the shrubs already had: the moon-facing tops of crowns no longer blow out into snow-like caps.
- Built fire pit ground pool (`props/builtFire.ts`): smaller (0.62 radius, was 0.9), warm orange-to-red falloff (`poolTexture`, shared with the camp fire pit) with a small hot core, lower opacity; the camp fire pit point light reaches 1.9 (was 3.2) and is a little weaker. Additive orange over blue moonlit ground had printed as a wide lavender-white disc.
- QA: `scripts/night-glow2.mjs` (a copy of night-glow with the night2 output dir).
