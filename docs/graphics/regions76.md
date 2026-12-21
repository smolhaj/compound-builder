# Region sweep 76 (render only)

Goal: look at every region the way an art director would, at the same five views and three looks, and fix what is small and safe.

- Script: `scripts/regionSweep76.mjs` (`--regions a,b --looks noon,dusk,winter --views aerial,eye,farm,water,forest --size 1280x800`). Seasons go through `seasonQa.setSeasonDay` (day 196 for summer noon and dusk, day 20 for the winter day), which reads the drawn season back and throws on a mismatch.
- Views: home aerial; eye level with a family member for scale; the first neighbor farmstead (crop or pasture); the creek; the forest edge (first ring where forest cover rises from under 0.3 to over 0.45, camera on the open side).
- Frames and a contact sheet per region stay in `/tmp/claude-0/regions76/` (not committed, repo size rule).
- No art change shipped: tweaks to the desert `forest` tint (`regionalLandscape.ts`) and the summer corn canopy (`cropCalendar.ts`) were shot before and after and made no visible difference, so they were reverted. The dark olive stains under the desert mesquite stands and the neon Plains pivot circle come from another source (ground shade decal or the pivot branch of the field shader); see `docs/BACKLOG.md`.

## Region paint 79 (follow-up)
The ground shade blobs (Hill Country) and olive stains (desert) were the terrain shader's far-canopy tint (`fo`), found by painting it magenta. It is now weak and tight-edged near and mid range. The black poles were the desert scrub yucca stalk (bark flag); now straw. Pivot circles carry soft sectors, blotches and warmth. Frames in `/tmp/claude-0/regionpaint79/` (not committed).
- crownfix80 (2026-12-21): shore-willow winter fronds, Ozarks pine and the far pine shell, thin-snow cover curve and the sweep's trunk hiding; frames in /tmp/claude-0/crownfix80 (not committed).
- palette85 (2026-12-21): Mountain West dry ramp (day 150 to 190, 0.6) and gray-tan winter sage, PNW bare willow thickets (twig brown, no snow cap), Ozarks dormant straw under the far canopy darker, North Woods meadow dulling 0.45; `regionSweep76.mjs --hide sage,willow,cover` hides a layer to tell which layer a colour belongs to (the green dots in the Mountain West snow were the sage clumps). No Deep South region exists in this build, so the longleaf item has no frame. Frames in /tmp/claude-0/palette85 (not committed).
