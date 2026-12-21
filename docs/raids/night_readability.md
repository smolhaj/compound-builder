# Night raid readability (raidnight68)

Presentation only: no sim rule, no state field, no save bump, no new real lights, no new shadow casters, no new draw calls.

## What was wrong (QA 39, first hour 52, PRs 755, 758, 764, 775)
1. The 2:22 AM "Night fires" card read as an orange dusk while the 2:15 AM frame was dark blue.
2. The raid scout was black clothes on a dark field.
3. The Watch prompt at night was a near-black lawn.

## Findings
- **The orange sky is `horizonFire`, and it is the same for the whole night.** Reproduced with `scripts/raidNightShots.mjs --disaster grid_down` (collapse 0.95): every eye-level frame from 2:15 AM to 3:40 AM has the same orange band (scene 1 wide shots, the house, the fence, the orders card, the 3:40 AM scene). The 2:15 AM prompt and the aerial shots look blue only because the camera is high and looking down, so no sky shows. There is no cut that changes the sky inside a night. Without a disaster (collapse 0) there is no band and the orders card is dark blue like the scenes. The oasis `inside` grade (warm inside a held place) was the other suspect; capping it during the cutscene changed no pixel (mean difference under 1.3 of 255), so that idea was dropped and no code for it ships.
- A strong orange sky still lowers contrast on the field at 2 AM. That is the burning-world look by design (`oasisGrade.gradeDelta`: presence times dusk), not changed here; see the backlog line.
- The scout was already outlined by his ring and the moon rim in the frames; his clothes were near-black (0x16181a) so the body carried no value.

## Changes
- Scout (`BattleRenderer.dressRaider`): at night a slate shirt, charcoal pants and a dark slate cap instead of near-black. Day colors unchanged.
- Watch prompt: `cutsceneLift` 0.55 in the prompt phase (the scene lift is 1), the same uniform multiplies the scenes use. Medium: mean luma of the lawn side of the frame 14 to 24 of 255 (still dark); High: 33 to 37.
- Tooling: `scripts/raidNightShots.mjs` (sparse stills of a night raid: draws only every N seconds with `skipDraw` between, plus the prompt, every scene start and the orders card; `--disaster <kind>`, `--query`, `--quality`, `--w`, `--h`).

## Not changed on purpose
nightFill, nightDim, window glow, rim color and strength, lantern lights, ring colors, the burning-world sky.
