# Region sweep 76 (render only)

Goal: look at every region the way an art director would, at the same five views and three looks, and fix what is small and safe.

- Script: `scripts/regionSweep76.mjs` (`--regions a,b --looks noon,dusk,winter --views aerial,eye,farm,water,forest --size 1280x800`). Seasons go through `seasonQa.setSeasonDay` (day 196 for summer noon and dusk, day 20 for the winter day), which reads the drawn season back and throws on a mismatch.
- Views: home aerial; eye level with a family member for scale; the first neighbor farmstead (crop or pasture); the creek; the forest edge (first ring where forest cover rises from under 0.3 to over 0.45, camera on the open side).
- Frames and a contact sheet per region stay in `/tmp/claude-0/regions76/` (not committed, repo size rule).
- Changes in this PR (colors only, no sim or save change): desert woodland ground tint (`regionalLandscape.ts`, `forest` 0x6a6c48 to 0x84764c: the olive-gray stains under the mesquite stands read as hard-edged dark blots on tan sand) and summer corn canopy (`cropCalendar.ts`: days 172 to 238 darker, the Plains pivot circle read as a neon lawn).
