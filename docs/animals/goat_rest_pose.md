# Goat lie-down pose (animals and farm life, pass 2)

Scope of this pass: view layer only. No sim change, no save change, no perf budget change (same bones, same instanced batches).

## Finding
The lie-down pose (`restPose.ts`, `lie` bias on the leg bones) was shot in the real world for the first time. Cows, sheep and pigs lie plausibly. The goat did not: it reused the sheep's angles (`REST_HOOFED`), but its cannon bones are long and its joints sit differently. Measured with the shader's skeleton maths at lie = 1: the forehooves ended 0.57 m ahead of the chest at ground level, the hind lower leg stayed at standing height, and `lieDrop` (taken from the lowest point, the forehoof) was about zero, so the goat hovered at standing height with legs trailing like a leap.

## Change
- `REST_GOAT` in `restPose.ts`: fore `[0.2, 1.8, -3, 0.2]`, hind `[0.7, -1.8, 1.2, 0.2]`. Found by a grid search that seats the hoof tips at belly height under the barrel (fore hoof z 0.22, hind z -0.29 in goat metres, belly bottom 0.363 m).
- `restFeet.test.ts`: posed lower-leg z of sheep, goat and pig must stay within the body span.
- `scripts/restPoseShots.mjs`: forces the lie pose per kind, shoots three bearings with a person for scale, and keeps other animals out of the lens.

## Not done (follow-ups)
Hay, slaughter and butchering as visible chores, predators at the fence, dog work, horses. Some goats stay standing under a forced lie in the QA script (the sim's per-frame update decays `lie` for moving animals); the real game path is unchanged. One goat frame still has the camera inside a goat's head.
