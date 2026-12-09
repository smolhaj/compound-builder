# Backlog: the living list of things that could be better

**Rule (owner, 2026-12-08, recursive improvement):** whenever you work on the game and notice something that could be better, do not walk past it. Small and safe: fix it in your change and say so. Larger or out of scope: add ONE line here (what, where, how it was seen, rough size S/M/L) in the same change. The coordinator reads this file, starts follow-up work from the top, and moves finished items to **Done**. Keep lines short and specific. Never log an item only in chat.

Format: `- [S|M|L] what is wrong or could be better (where; how it was seen)`

## Visuals and graphics
- [S] Fieldstone wall texture reads as small pebbles on a cottage (TEX_WORLD fieldstone 0.14 in buildkit/materials.ts); try 0.25 and compare (seen in buildkit looks frames)
- [S] Blueprint labels are longer now (gate kit, tower reach): Gate and Gate garage labels touch in the aerial view (blueprintPlan.ts declutter widths)
- [S] Wall finishes stop at the shell: chimney, porch posts and trim keep the original materials, and housing styles (stone house, lodge, container house) cannot take a finish (sim/finishes.ts FINISHABLE)
- [S] Eye-level frames show a pale flat road slab with a ragged top edge and no verge at the lower right (county road mesh near the camera; seen on every week-1 and day-90 eye frame, 1280x800 Mountain West)
- [S] Night aerial at about 2 AM (day 90) is a uniform deep blue: the compound reads only as dark shapes, no lit windows or lamps visible from above
- [S] Console warning on the first frame of every new game: WebGL INVALID_VALUE texSubImage2D no pixels (a texture uploaded before it is drawn; harmless on screen; found in the 2026-12-07 bot run and still present)
- [M] Wildfire cabin roofs read snow-white at night (gfx; bloom from the fire line behind the cabin is the best guess, unconfirmed)
- [M] Ruin stubs still near-black and small from above (RaidDamageRenderer; disaster frames)
- [M] Smoke plumes keep round bokeh-like outlines near the lens (FireFx, Atmosphere)
- [S] Pale blown-out ground patch beside a burning cabin (fire point light)
- [M] Flood water reads grey, not brown, at eye level (FloodPlane)
- [M] Resting animals: black cow tumbles head-down on very steep ground; contact shadows under lying animals are faint (LivestockRenderer)
- [M] Raid cutscene: burial and cleanup shots frame an empty house exterior; check in a real game whether diggers really never reach the grave (director.ts, sim/raidDrama.ts)
- [M] Raid cutscene: cleanup, questioning, hostage, white-flag and parley scenes were never rendered or checked
- [S] Raid wide shots: raiders are tiny; one night render showed a strong orange band at 11 PM (possible sky/hour mismatch)
- [S] Lots: wall decals and soft 'embankment' look on plateau and canyon walls; person too small in harness eye frames
- [S] Siting gallery: a few 'ok' ghost frames still read red (mislabeled spots)
- Ranch showcase (scripts/showcase/ranch.mjs, seen 2026-12-09): on the Upper Midwest classic lot the camp straddles a creek with woods to the west; a pasture drawn west of the barn lands in dense forest, so the eye-level herd frame is a trunk and shade with no animals in view and the herd is not visible from above either. Pasture placement should pick open ground (small) and the script should cull trees inside a drawn pasture (medium).
- Ranch showcase: no cats exist in the game (only dogs); a barn cat on the coop/barn would finish the farm picture (medium, needs a design decision).
- Ranch showcase: trade post, grain mill and garage read as small red sheds at county-road distance and a vehicle (pickup) is not visibly parked at the farmhouse in the frames; check prop scale and vehicle placement (small).
- Ranch showcase: spring frame trees are bare and brown in the first aerial (day 110) while the summer frames are fully leafed; check the leaf-out curve for the Upper Midwest (small).

## UI and UX
- [M] Furnishing sets are packed automatically; there is no click-to-place furniture editor, and no sets for outbuildings (workshop bench, barn stalls) yet (sim/furnishSets.ts, buildkit/furnishDress.ts)
- [M] Charter step 3 at 1280x800 and 1512x860: 'How it plays' (Surprise, Scenario, Free build) sits under the fold behind the 'Scroll for more' fade; the money box fills the screen. Collapse the money sources or move the mode choice up
- [S] Top bar jumps in width as chips change (for example 'No water yet' to 'Source OK', alarms adding an x and a warning icon), so the whole bar re-centers and the speed buttons move under the pointer
- [S] Projects drawer opens scrolled down to the selected project, so the pace summary and the first rows sit under the header; open at the top unless the player clicked a project
- [S] Esc in the Field Guide or Build search needs three presses to close after typing a search (clear, blur, close); consider closing on the second
- [S] Family tab strip wraps to three lines at 1280 with '? Guide' alone on the last
- [S] 'Free build' disaster trigger and other QA tools must never show for a normal player (check after #629)
- [S] Folded Family line gets dense in a deep crisis; consider ranking clauses
- [M] Placement tooltip 'Good ground / Exposed / Shaded' was never seen in a frame (harness hides tooltips)
- [S] Defense headline score does not move with gun fouling; decide whether it should

## Sim and balance (owner decisions needed)
- [M] Raid report text and breakdown count deaths the Standard small-family rule then cancels (card text says 'N killed', rows say 'Killed: no one'; sim/battle.ts deadHome, raidCutscene.ts raidReport, raidBreakdown.ts)
- [M] Combined balance pass (reviewSim and soak on main) after the depth PRs merge: report numbers, no target
- [S] Armory, kids/pets and animals part 2 gaps are tracked in their draft PRs
- Terrain hazards: the Hazards overlay tint is computed from the lot field but the drawn ground (parcel grading, county bed) differs slightly, so the amber wash can sit on a graded meadow rather than the steep ground beside it; sample ParcelTerrain heights for the tint. Also no slump scar or fallen rock props are drawn after a hazard (the building goes back to a stage and the log says so). (terrain hazards, 2026-12-09)

## Performance
- [M] step() structure-clones the whole state on every quarter-hour sub-step; measure with simBench and cut it (speed 3 and 4)
- [S] Heap: remaining typed-array cost is Float32 positions (about 10.8 MB), UV sets, shader strings
- [S] Real M1 Chrome numbers are needed (checklist: docs/perf/MAC_CHROME_CHECKLIST.md once merged)

## Tests and tooling
- [M] breakins.test.ts and gateLoop.test.ts take 120 to 200 s and falsely time out under load (cost fix in flight)
- [S] Lock queue: agents' long background jobs can hold /tmp/cb.lock after a timeout; kill the node child by PID
- Ranch showcase run exceeded the 1500 s timeout on a loaded box (about 100 s per frame under swiftshader); run with `timeout 3000` or use `--only`.

## Repo
- [L] Repo is about 1 GB on GitHub because history keeps old QA frames; a history rewrite (git filter-repo) after open PRs merge, run by the owner
- [S] About 600 stale claude/* branches; owner deletes (list in the owner's hands)

## Done
- Laptop-safe defaults, town watch, saves robustness, cutscene dialogue pass, onboarding, Field Guide plain language, interiors, UI polish at laptop sizes, memory diet, disaster visuals 3 and 4, plateau and valley lots
