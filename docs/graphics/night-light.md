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
