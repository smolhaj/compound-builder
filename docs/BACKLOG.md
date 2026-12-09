# Backlog: the living list of things that could be better

**Rule (owner, 2026-12-08, recursive improvement):** whenever you work on the game and notice something that could be better, do not walk past it. Small and safe: fix it in your change and say so. Larger or out of scope: add ONE line here (what, where, how it was seen, rough size S/M/L) in the same change. The coordinator reads this file, starts follow-up work from the top, and moves finished items to **Done**. Keep lines short and specific. Never log an item only in chat.

Format: `- [S|M|L] what is wrong or could be better (where; how it was seen)`

## Visuals and graphics
- [S] Fieldstone wall texture reads as small pebbles on a cottage (TEX_WORLD fieldstone 0.14 in buildkit/materials.ts); try 0.25 and compare (seen in buildkit looks frames)
- [S] Blueprint labels are longer now (gate kit, tower reach): Gate and Gate garage labels touch in the aerial view (blueprintPlan.ts declutter widths)
- [S] Wall finishes stop at the shell: chimney, porch posts and trim keep the original materials, and housing styles (stone house, lodge, container house) cannot take a finish (sim/finishes.ts FINISHABLE)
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

## UI and UX
- [M] Furnishing sets are packed automatically; there is no click-to-place furniture editor, and no sets for outbuildings (workshop bench, barn stalls) yet (sim/furnishSets.ts, buildkit/furnishDress.ts)
- [S] Family tab strip wraps to three lines at 1280 with '? Guide' alone on the last
- [S] 'Free build' disaster trigger and other QA tools must never show for a normal player (check after #629)
- [S] Folded Family line gets dense in a deep crisis; consider ranking clauses
- [M] Placement tooltip 'Good ground / Exposed / Shaded' was never seen in a frame (harness hides tooltips)
- [S] Defense headline score does not move with gun fouling; decide whether it should

## Sim and balance (owner decisions needed)
- [M] Raid report text and breakdown count deaths the Standard small-family rule then cancels (card text says 'N killed', rows say 'Killed: no one'; sim/battle.ts deadHome, raidCutscene.ts raidReport, raidBreakdown.ts)
- [M] Combined balance pass (reviewSim and soak on main) after the depth PRs merge: report numbers, no target
- [S] Armory, kids/pets and animals part 2 gaps are tracked in their draft PRs

## Performance
- [M] step() structure-clones the whole state on every quarter-hour sub-step; measure with simBench and cut it (speed 3 and 4)
- [S] Heap: remaining typed-array cost is Float32 positions (about 10.8 MB), UV sets, shader strings
- [S] Real M1 Chrome numbers are needed (checklist: docs/perf/MAC_CHROME_CHECKLIST.md once merged)

## Tests and tooling
- [M] breakins.test.ts and gateLoop.test.ts take 120 to 200 s and falsely time out under load (cost fix in flight)
- [S] Lock queue: agents' long background jobs can hold /tmp/cb.lock after a timeout; kill the node child by PID

## Repo
- [L] Repo is about 1 GB on GitHub because history keeps old QA frames; a history rewrite (git filter-repo) after open PRs merge, run by the owner
- [S] About 600 stale claude/* branches; owner deletes (list in the owner's hands)

## Done
- Laptop-safe defaults, town watch, saves robustness, cutscene dialogue pass, onboarding, Field Guide plain language, interiors, UI polish at laptop sizes, memory diet, disaster visuals 3 and 4, plateau and valley lots
