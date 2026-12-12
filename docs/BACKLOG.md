# Backlog: the living list of things that could be better

**Rule (owner, 2026-12-08, recursive improvement):** whenever you work on the game and notice something that could be better, do not walk past it. Small and safe: fix it in your change and say so. Larger or out of scope: add ONE line here (what, where, how it was seen, rough size S/M/L) in the same change. The coordinator reads this file, starts follow-up work from the top, and moves finished items to **Done**. Keep lines short and specific. Never log an item only in chat.

Format: `- [S|M|L] what is wrong or could be better (where; how it was seen)`

## Visuals and graphics
- [S] Night readability (nightpass-1): the rally post named in the brief is not on main (it lives on claude/commsplan-1, lived/LivedLayer); when that lands give its board a pale retroreflective face (a 'lamp'-class or a bright, rough 'matte' panel) so it reads at night. Other white wall finishes (lap_white, plaster) still glare in moonlight; the trim and frame materials now dim at night (materials.ts setWindowGlow), wall finishes could take the same dim
- [S] Clip audit sees an item's bounding box, not its true shape: tilted parts (stair stringers, rails, a turned armchair) are checked by their axis-aligned box in the part's frame, so very close layouts can be flagged or passed wrongly; split such parts into smaller boxes if a false report appears (buildkit/interior.ts piece())
- [M] Clip audit covers `piece()` and `wallRun()` only: furniture added with raw `parts.add` boxes (shelves, rails, vigas, floor patches) and the dome, tower and fortification builders' own geometry are not recorded; record those too (buildkit/shell.ts Parts.add, domeBuildings.ts)
- [S] Site dressing: the carrier's walk keeps one ground height (the lower end of its path) so on a steep slope its feet float a little at the high end; step the root y along the path in the vertex patch from a per-vertex slope (siteDress.ts, runSitePlan heightAt); the ladder is still thin from eye level
- [S] QA: Vite for screenshot runs ignores file changes (`vite.shots.config.ts` watch off), so a second run after an edit needs a fresh server; `renderFull` rebuilt buildings at stage 0 on every tier switch before this change (fixed in setQuality)
- [S] Housing styles (stone house, lodge, container house) still cannot take a wall finish (sim/finishes.ts FINISHABLE); chimney, porch posts and trim now follow a chosen finish (kit variants)
- [S] Night aerial at about 2 AM (day 90) is a uniform deep blue: the compound reads only as dark shapes, no lit windows or lamps visible from above
- [M] Wildfire cabin roofs read snow-white at night (gfx; bloom from the fire line behind the cabin is the best guess, unconfirmed)
- [M] Ruin stubs still near-black and small from above (RaidDamageRenderer; disaster frames)
- [M] Smoke plumes keep round bokeh-like outlines near the lens (FireFx, Atmosphere)
- [S] Pale blown-out ground patch beside a burning cabin (fire point light)
- [M] Flood water reads grey, not brown, at eye level (FloodPlane)
- [S] Wildfire at night: cabin and barn roofs are now slate with a faint pale rim after the bloom fix (cause confirmed: the fire line's bloom veil, `nobloom` probe frame); the barn roof still reads a little pale-blue from the grade floor (scripts/disvisShots.mjs `--probe`)
- [S] Ruin wrecks are now readable from above but still small and blue-black at night (RaidDamageRenderer burnPieces, drawn 2.2x); a faint moon rim or ember glow on the heap would finish it
- [S] Smoke near the lens is a feathered smudge now, but close puffs are still round soft discs at the top corners (bfire-night-close); a view-dependent stretch or a second sprite would break the disc. Dark wildfire smoke at distance shows teal-green rims on its darkest puffs (wildfire-day-roof)
- [S] Flood at eye level is taupe-brown now, still muted under the rain haze and the pale wet ground showing through the shallows; a deeper silt tint at depth would read browner (FloodPlane)
- [M] Resting animals: black cow tumbles head-down on very steep ground; contact shadows under lying animals are faint (LivestockRenderer)
- [S] Raid cutscene (2026-12-11 scene set, scripts/cutSceneSet.mjs): a frozen or crouching defender can stand with the back and rifle inside the house wall (the blue ring cuts through the log wall; day burial set, 'Elena can't move' frame); defenders in a panic or on a 'cover' event are not pushed off building boxes the way raiders are pushed out of scrub (BattleRenderer _clearOfCover, sim/cutNav.ts keepPush)
- [S] Raid cutscene house assault (hostage scene, day, a3_hostage frames at 124 s and 170 s of playback): a thin square grey post still stands in front of the cutaway house, low in the lens, and a tall beige pole at the right edge; it is NOT a camera-obstacle box (claude/cutfix-2 added the camp's string-light and clothesline posts to the obstacles and made `interiorShot.ts` score eyes by `surfaceCover`, and the frames did not change) and a 21 x 13 ray grid from the camera found nothing within 1.4 units, so it is a prop farther out (candidates: the camp tent's stove pipe or ridge pole in campGeometry.ts, the gate-house camera pole); find it with a scene traversal at that pose and add it to cameraObstacles.ts
- [S] Raid cutscene house assault (hostage scene, day, hostage5 frames 24 and 42): a translucent light-blue slab floats outside the foundation wall (cutaway glass seen from outside); a raider at the right edge stands with his body through the cutaway wall; fire sprites are cut off at the top of the frame
- [S] Raid cutscene night frames are a strong monochrome blue with teal ground and pink raider rings (burial_night, 2:19 AM); readable, no orange band at 11 PM or 2 AM, but the ground reads teal rather than moonlit grass
- [S] Raid cutscene burial fill (day, a3_burial and dbg_bur3 frames): claude/cutfix-2 poses each spade's blade in the mound edge with the shaft running to the digger's hand and hides the fallen at the start of the fill (the victim unit reads `gone` from battle second 134.86), but a lying figure with a pale head and sleeve still shows at the end of the mound for the whole fill and after it, and two spade shafts still cross over one digger in 3 of 4 fill frames; find what draws that figure (not the victim unit, only h_p2 is dead) and why Elena's spade is posed at Maya (props/AftermathProps.ts, BattleRenderer 'grave')
- [S] Raid cutscene vigil at the wall (burial_night6 f29): when the raker stands under the palisade walkway every vigil candidate is covered by the deck, so the director falls back to a deck-filled picture; add a candidate from the yard side at ground level or cut to the grave
- [M] Raid cutscene: the questioning of a prisoner is a Hud conversation (aftermathPrisonerShots.mjs), not a 3D scene; no cutscene camera shows the prisoner or the questioners
- [S] Siting gallery: a few 'ok' ghost frames still read red (mislabeled spots)
- [S] Fortress showcase (scripts/showcase/fortress.mjs): the Sightlines 'night' mode draws nothing visible in an aerial frame (13-sightlines-night is identical to the plain night frame); the 'road' mode floods the whole compound blue so the walls cannot be read (check overlay colors and the night source)
- [S] Fortress showcase: a tower with floodlights (watchtower_flood) shows no beam or lit pool at night in peace time (lights only on a threat); a one-line Blueprint or tower-card note, or a dim standby glow, would make the gate read at night
- [S] Fortress showcase: Weak spots overlay shows nothing on the cleared showcase ring (0 spots; correct) but there is no legend or 'no weak spots' line, so the empty frame reads as broken
- [M] Fortress showcase: the wall-top patrol deck has no walker on it in peace time (watch task puts people on tower posts only; the battle stands guards on the deck), so a person-on-the-wall frame needs a raid; add deck posts for the watch task or a QA hook to stand an agent on the deck
- [S] Fortress showcase: Blueprint labels cover most of the compound in the aerial frame (nine labels on a 150 ft ring); a compact mode (names only until hover) would keep the plan readable
- [S] Fortress showcase: the moat placed across the access road reads as a river at aerial distance (dark water band with a covered bridge); a moat that wraps the wall for a stretch would read as a defense
- [M] Fortress showcase: the staged night-raid cutscene on a far-from-the-road compound stays in the 'At the gate' scene for 100+ seconds of playback with the director camera deep in forest at the property gate (no wall or compound in frame); frame the establishing shot on the compound wall when the gate is more than ~20 units from the camp (director.ts), see scripts/showcase/fortress.mjs raidFrames
- [S] Fortress showcase: the moat ring is now drawn in wet pieces either side of the rock cut (2026-12-10, terrain-1) and `waterClips` reports the run that crosses it; the showcase line itself should still route round the cut (scripts/shotSets.mjs moatBridge) so the audit is clean
- [S] Fortress showcase: the moat ring clears the corner towers (4.7 units off the wall) so it sits 7 units out all round; towers could stand inside the line, or the moat could pull in where no tower is
- [M] Fortress showcase raid frame: a staged night raid on the loaded fortress page logged THREE.BufferGeometryUtils.mergeGeometries failed 'index attribute exists among all geometries, or in none' five times at load (a mixed indexed and non-indexed geometry in one merge); find which builder emits it
- [S] Room kits, second pass (2026-12-10): a cottage or a guest house still takes one kit or none (stone house, guest house none); give the small homes their own kit plans (a kitchenette built into the plan) instead of packing round the base furniture (buildkit/furnishDress.ts `COMPACT_ITEMS`, seen in the kit-by-home counts)
- [S] Lots: person too small in harness eye frames (plateau and canyon walls: embankment look reduced by the 2026-12-08 sheer-face pass, see DECISIONS)
- [S] Lots QA: the eye frames of ridge, island and some hillside lots land with the crest or a grass hump in the lens and the person out of view (scripts/sitingShots.mjs eyeAt; seen in the 2026-12-08 28-scene sweep); pick the eye spot by line of sight to the person, as the crossing frame now does
- [S] Lots QA: the siting aerials crop out the landform for mesa, saddle and ridge (the camera hugs the compound); use scripts/lotShots.mjs wide frames for landform checks, or add a wide frame to sitingShots
- [S] Lots: bench, gorge and canyon crossings are sometimes a culvert or low-water ford, so the crossing eye frame shows a plain road and no deck (sitingShots lookCrossing); pick scenes whose plan has a bridge
- [S] Lots: faces now have a wall strip (game/terrain/CliffWalls, 2026-12-10); the terrain mesh under it is still a ramp, so a camera INSIDE the rock (walk camera at a face foot) sees the ramp from behind the wall; keep the walk camera out of cliff ground
- [S] Mountain West crop fields (wheat/hay blocks and pivot circles) still read pale gray-cream from the air in July; tune the crop palette in cropCalendar.ts (the ground tint itself is fixed)
- [S] Eye-level road frames have no person in view (the family stays at camp, 25+ units from the county road); add a QA hook to stand a figure on the shoulder
- [S] Lots QA: in dense forest (forest clearing in Appalachia, a ford crossing) no road point has a clear line to the crossing, so the crossing eye frame still has a trunk in the lens; hide trees within a few units of the camera in the QA pose, or raise the eye
- [M] Forest clearing (Appalachia, seed 2): a pale vertical slab shows at the far west edge of the aerial where the creek leaves the lot (the lot field meets the region's own terrain at the home-rect edge); check the seam in the aerial at x below 0
- [S] Damage looks: quake cracks read as a thin pale line (can pass for a downspout) on dark siding; widen them or add fallen plaster (game/props/structureDamage.ts cracks; seen in damage frames)
- [S] Damage looks: outbuildings with no door mesh (barn) get no forced or boarded door state, only homes do (structureDamage.ts doorDamage; door frame of the barn)
- [S] Damage looks: the forced-door leaf is hard to read at eye level from the usual camera; no door damage is stored in the sim, so it is inferred from a poor glass job plus open raid damage (sim/damageLooks.ts); store a door flag on the raid result if it should be exact
- [M] Burned wreck is a near-black silhouette at night (damage wreck frames, 1512x860); the charred heap needs a faint moon rim or ember glow (props/RaidDamageRenderer.ts burnPieces, same as the older ruin-stubs item)
- [S] QA hudHidden still shows the top and bottom bars in harness frames (store.hudHidden only hides the side panels); add a full HUD hide to the QA hook
- [M] Dome interiors at night (showcase glass dome): the pool of a lit lamp washes the ground to flat cream near the camera and the dome centre blows out from above (see showcase frames 01 and 04 night); lamp point-light intensity or falloff under a dome needs a cap (game/lightPool.ts, fx/domeInteriorPlan lamps)
- [M] Glass dome plant yard (showcase frame 09): from a low angle on a slope the yard's concrete wall bottom hangs in the air at the downhill corner (pad is graded to the dome, the yard wall is not skirted to the terrain)
- [M] Arcology 30 cells on a hillside (showcase frames 21, 22): the ground inside the shell is an unflattened mound that hides the homes from an eye-level camera; grade the interior to the pad like the glass tier or warn at siting
- [S] Dome link tunnel has no visible portal from a high angle (showcase frame 13): only the airlock sleeve inside the shell shows; a small earth-set portal mound or headwall outside each dome end would let the player see where the tunnel leaves
- [S] Dome day lamp posts have bright cream heads that dominate eye-level frames under a glass dome (showcase frames 04, 06); dim or shrink them by day
- [S] Showcase harness: a glass dome staged with every structure finished still shows the permit card ("dome glass 18 permit has 120 days left: rush it") in What to do now (showcase frames 15 and 16); the staging hack should clear the permit state too (QA only)

- [M] Showcase homestead (scripts/showcase/homestead.mjs): on a graded cabin pad the stair/retaining-wall pieces beside the porch show as a stack of gray blocks standing apart from the deck and ending above the grass (seen in cutaway, x-ray and eye frames 04, 07 to 09)
- [S] Showcase homestead: the cabin's outside windows read as pale cold white and not a warm lit glow at night (frames 13, 15) while the cutaway interior is lit warm; check `setWindowGlow` is driven in `?lowrender` request-only frames and when the family is home
- [S] Showcase homestead: the spring box (a shop good, `stock.spring_box`) has no drawn piece, so it cannot appear in any frame; a small stone box with a lid at the spring would show it
- [S] Showcase homestead: the Hazards overlay is a near-uniform yellow wash over the clearing, so the cabin gets no marker and the safe and risky ground are hard to tell apart at aerial range; the green ring shows only on the garden
- [S] Showcase homestead: the cutaway of the log cabin shows a blue-topped dark box against the front wall (about the size of a door) that reads as neither a counter nor a window; identify it in `cabinGeometry.ts`
- [M] A moat drawn over an existing structure is accepted: in the fortress showcase the floodlight tower stands 6 units from the gate, inside the 8-unit moat arc, and the moat water shows as a flat pale-blue patch under its foot (placement of the moat tool should refuse or skirt structures; seen in rcam 02-floodlight-tower-night; the showcase also lays the covered bridge before it has a moat to cross)
- [S] Raid lead-in wide shots from the raiders' side keep the compound tiny when the crew is far (more than 3.6 wall-radii out); a second picture of the compound for far crews (director.ts wide lead-in)
- The yard pickup and the delivery truck are still plain white boxes (they now park clear of buildings and porches: `FleetCtx.solid`, `DeliveryTruck.setSolid`); give them more shape (cab detail, bed, mirrors). Small.
- Path stairs on a worn or laid trail still read as a bare stone flight on open grass (no cheek walls, no handrail, no worn ribbon leading to it); a short lead-in of bare earth at both ends would seat it (seen 2026-12-10 while fixing the stray slab flights; small).

- Night: a few near-camera broadleaf crowns still show pale snow-like patches on summer nights even after the forest nightDim 0.62 (frame 23 left edge, ranch showcase); needs a look at which light (moon directional vs sky fill vs bloom clamp) drives them. Fire pit ground pool now reads small and dim, a touch lavender in its core; tune the pool texture color against the night grade. (night-2, about half a day)
- [S] Cabin village showcase (scripts/showcase/cabinVillage.mjs, frame 01b): the split-rail yard gate on the county drive reads from outside as a dark navy slab beside the road, not a gate; check the gate leaf material and a gate-on-a-drive close-up
- [S] Cabin village showcase (frame 05): a meeting hall staked beside the starter camp has the camp's lumber stack, crate and pole against its porch; the camp props are not cleared or avoided when a building is placed next to them
- [S] Cabin village / any building at night (frames 14, 16): cabins with furnished bunks show no lit windows and no interior light when nobody is inside, so a village reads as black boxes at night; consider a faint lamp-lit window on furnished, occupied-by-schedule homes
- [S] Cabin village showcase (frame 05): a flat grey gravel patch at the left edge beside the meeting hall reads as a floating plane (the end of the county drive spur); check its drape and where the drive stops
- [S] Showcase eye frames: the QA figure (qaFigure) is a legless capsule; a person for scale in eye-level frames would read better with the walking figure kit
- [S] Collision sweep (claude/collide-1): willow and sage clumps on the creek bank hang their crowns over the water and through the creek fence bars (ozarks3 creek eye frame); trim the crown radius or keep willows 0.6 u off a fence line (`_plantShrubs` in HomesteadWorld)
- [S] Collision sweep: crowded herds overlap each other's bodies in the camp (a cow through a cow in pnw7 camp frame); `spreadGoals` only separates goals, not walking animals; add a body-to-body push in LivestockRenderer
- [S] Collision sweep: the QA eye camera (`openSpotNear`) can park inside a willow clump (pnw7 creek frame, a green quad fills the lens); the walk camera has the same risk, check `treeClearance` for shrubs too
- [S] Collision sweep: `collideShots.mjs` winter look sets season and snow mode but not the weather outputs, so frames show bare trees on green ground; copy the TARGET table from regionSweep.mjs
- [M] Collision sweep: the audit harness has no livestock or wildlife (no stock), so animals against camp props, props and fences are checked by frames only; build a stocked harness world and add the animal checks to `collideAudit.ts`
- [S] Collision sweep: trails drawn as a faint desire line are allowed up to the sim's 0.85 grade with no stair; a visible desire line on a 40 degree face may want a switchback or a hidden state (`pathsTooSteep` in collideAudit.ts)

- [S] Collision sweep: roadBed.test.ts fails only under AUDIT_FULL on appalachia#0 seed 11 (county road grade 0.38 at z -39.8, limit 0.27; outside the parcel, not touched by the collide-1 change); regrade the county road approach there

- [M] Suburban lot showcase (scripts/showcase/suburbanLot.mjs): no street, curb, sidewalk, mailbox or lot-line props exist, so a flat lot reads as a big rural lawn with a county gravel drive; a suburban lot kit (street edge, sidewalk, driveway apron, mailbox) would make this showcase read as suburban
- [S] Showcases place the first building beside the starter camp (tents, lumber, crates) because placement searches from the camp; a way to clear or relocate the camp when the first real home is finished would clean every compound frame
- [S] Lake water in the coastal showcase (frames 01, 03) renders as a pale grey-white sheet with blotchy cloud reflections that reads like ice in summer; check the water material at the medium look tier
- [S] Tunnel showcase (tunnelBunker.mjs): the PNW hillside lot is dense conifer forest, so ground-level and low-angle frames of the lodge and the high portal end up inside foliage; clearing the woods in the compound footprint (or a canopy-aware tour camera) would fix it
- [M] Coastal showcase (scripts/showcase/coastalCompound.mjs, frames 03 to 06): the marina and the 2-slip dock stake on the beach with their piers lying on the grass a few units short of the water, and no boat shows in the slips (stock jon_boat 2, skiff 3 set); the second dock found no spot at all. The waterside placement search accepts a pier whose wet end is not over water; check PlacementTool waterside rules and boatsAtDock drawing
- [S] Coastal showcase: lake_cove has no sea, only a lake; a real coastal lot (tidal flat, surf, a sea-wall profile) does not exist, so the concrete wall stands in for a sea wall
- [S] Round white-disc smoke puffs at night (cabin hall frame 14b, coastal and suburban chimneys) read as discs, not smoke; the night glow outline on the hall's edges is the shared issue another agent is fixing
- [M] Rock tunnel portals on an oblique face (hillside lotseed 8, the mountain showcase's lot): the only bore the land allows runs nearly along the foot of a 3 u face (square 0.4 and 0.04 at its ends), so the stone headwall is a small box standing in front of the face with an earth mound beside it; a real portal needs a cutting that opens the face square to the axis (terrain carve) or a skew portal; the planner now prefers a square bore and the strip is cut from the headwall, but an oblique-only lot still reads boxy (scripts/showcase/tunnelBunker.mjs --query ...lotseed=8)
- [S] (partly fixed in terrain-2: rounded shoulders, meadow-green sod) The earth mound banked over a bore's open end (game/perimeter/boreGeometry.ts MOUND) is a flat, lighter yellow-green wedge that does not match the terrain colour; texture it from the ground or fade its edge
- [S] People art (docs/art/people.md): no dedicated bend-to-pick-up pose (KNEEL plus lean is used); long hair and scarves do not move in wind; clothing has no per-job coat shapes (coat length is still a color cut at the hem); UI portraits for the people rows do not exist (the figure kit could draw a head-and-shoulders icon from the near LOD)
- [S] People art: shadows. Figures cast none (rule 6); a soft blob or a one-quad shadow proxy per near figure would ground them at noon, only if the shadow-triangle headroom allows (0.3 percent on Medium)

## UI and UX
- [M] Furnishing sets are packed automatically; there is no click-to-place furniture editor, and no sets for outbuildings (workshop bench, barn stalls) yet (sim/furnishSets.ts, buildkit/furnishDress.ts)
- [S] Blueprint overlay labels overlap each other and the What to Do Now card at 1280x800 on the fortified showcase (Gate, Tower 7, Orchard, Tower 4); the label now reads 12 px, so the layout step needs to avoid the HUD rects and stack harder (HUD sweep 2, frame 85)
- [S] Shop icon art prints 8 px words (MIX, BOLTS) inside the SVG; draw a mark instead of text (HUD sweep 2, frames 79 to 81)
- [S] The raid card at the gate is 670 px tall at 1280x800 and its bottom edge touches the bottom bar's group labels; fold the 'If you hide' box behind a click or cap the card height (HUD sweep 2, frame 99)
- [S] Top bar: the bar is pinned for the widest it has been, so it sits left of center in calm states and moves once when a new chip (debt) first appears at a wider size; reserve the debt chip slot or center on the full-width plan (HUD polish frames, 1512x860)
- [S] A decision card docked beside an open drawer can cover the What to Do Now card at 1280 (a modal over a side card); dock below it or slide the side card away while a decision is up (HUD polish, frame 2-card-with-build-drawer)
- [M] Charter step 3 at 1280x800 and 1512x860: 'How it plays' (Surprise, Scenario, Free build) sits under the fold behind the 'Scroll for more' fade; the money box fills the screen. Collapse the money sources or move the mode choice up
- [S] 'Free build' disaster trigger and other QA tools must never show for a normal player (check after #629)
- [S] Folded Family line gets dense in a deep crisis; consider ranking clauses
- [M] Placement tooltip 'Good ground / Exposed / Shaded' was never seen in a frame (harness hides tooltips)
- [S] Defense headline score does not move with gun fouling; decide whether it should
- [M] Per-person quick task menu (haul, build here, rest, guard) does not exist; People rows only open the full panel (quick-UI pass)
- [S] Remember last choices (shop tab, order quantities, Quick-buy kit) per device; only the last drawer is remembered today

- [S] `gameStore.daily()` logs "Could not service the generator: ..." whenever any roster op returns a refusal (seen reading the quick task menu code); the line should name the real op or not log at all
- [S] Quick task menu: a click on a person in a Walk/Fly camera and a hover hint ("click to give a task") are not done

## Sim and balance (owner decisions needed)
- [M] Raid report text and breakdown count deaths the Standard small-family rule then cancels (card text says 'N killed', rows say 'Killed: no one'; sim/battle.ts deadHome, raidCutscene.ts raidReport, raidBreakdown.ts)
- [M] Combined balance pass (reviewSim and soak on main) after the depth PRs merge: report numbers, no target
- [S] Armory, kids/pets and animals part 2 gaps are tracked in their draft PRs
- Terrain hazards: the Hazards overlay tint is computed from the lot field but the drawn ground (parcel grading, county bed) differs slightly, so the amber wash can sit on a graded meadow rather than the steep ground beside it; sample ParcelTerrain heights for the tint. Also no slump scar or fallen rock props are drawn after a hazard (the building goes back to a stage and the log says so). (terrain hazards, 2026-12-09)

- [S] Ice and grid-down prep: the storm gives only one game day to answer the cards; a longer forecast lead (2 days) or answering during the first storm day would feel fairer (sim/weatherThreats.ts AHEAD)
- [M] Ice and grid-down prep: no CO risk from a generator run indoors, and no spoiled-freezer line tied to the fuel answer; both would deepen the choices
- [M] Fire aftermath: permanent relocation (sell the burned land, buy another lot) is not built; "rent in town" stands in. Needs an owner call on a land-sale mechanic (seen in `docs/depth/fire_aftermath.md`). Also: flood, quake and ice aftermath chains are not done.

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

## Prepper research gaps (owner questions, from docs/research/prepper_tenets_gap.md, 2026-12-11)
- [M] Toilet and trash plan when septic or water is out (two-bucket or latrine fallback, trash, flies, handwashing): sanitation.ts only models privy-near-well; owner to decide if wanted
- [S] Family comms and check-in plan for absent people (out-of-area contact, rally spot, handheld fallback): radio.ts brings news in but nothing sets how the family reaches its own; owner to decide
- [M] Voluntary "dry run" (cut power or water for a day, then an after-action list): prepper sources most agree on practice drills, game only has lesson cards after a failure; owner to decide
- [M] Readiness that counts skills, not just goods: quick-buy kits can read as ready with nobody able to use a ham rig or medical kit (shopQuickBuy.ts, operational.ts); owner to decide
- [M] Carrying capacity and conditioning: a 40 lb bug-out bag ignores age and health, and there is no long-run fitness (daily.ts fitness() is per-duty only); owner to decide
- [S] Weather: no window frost or fogged glass yet (frost exists on ground and trim only); a frost mask on lit window glass would finish winter nights (buildkit window material, Atmosphere frost)
- [S] Weather: heat shimmer is a ground mirage only (no refraction pass); a screen-space ripple at High tier would sell it from the air
- [S] Weather QA: the eye 'person' in weatherVisShots is a blue capsule (qaFigure); a real figure would show scale in rain gear

- [S] Night: cream trim still reads as a bright outline against dark walls in moonlight (buildkit/materials.ts 'trim'); give the trim a night dim like VEG_NIGHT in the wear shader

- [S] (fixed in terrain-2: the grit specks were the source) Snow fields keep rows of dark oval dots at eye level (not the litter, stones or normal map: all three ruled out; likely a terrain albedo detail, see snow-day-eye frames); and the heat-wave ground mirage is too faint to see at eye level (weatherVisShots heat)

- [M] Waste plan cues (2026-12-11, sanitation): no in-world prop yet for a compost bin, burn barrel or trash pit beside the privy, and creek distance is not part of the privy-to-water risk (only wells); see docs/sanitation/waste_plan.md

- [S] Family plan rally post: reads dim at night (the orange board is lit only by moon and ambient, from above it is a tiny dark dot); a faint emissive on the board or a reflective strip would make it find-able (game/lived/propGeometry.ts rally; seen in rally-*-night frames)
- [S] Family plan card: with no weekender the 'if it hit now' distance is a fixed 12 miles; use the nearest neighbor or the town distance (ui/CommsPlanCard.tsx)
- [S] Family plan: kids at school and workers on weekdays are only modeled as away in the weekender; a plain homestead's day-job workers (`task` 'job') are not on the roster or recalled (sim/commsPlan.ts awayRoster)
- [S] Family plan: no practice drill (prepper advice is to rehearse yearly); an owner call whether a yearly drill should shave gather time (docs/comms/family_plan.md)
- [S] Raid cutscene wake (a2_burial set, 2026-12-11): the tail caption 'The last two men leave the fence together. Neither turns around.' comes back between the wake's narration lines and over the questioning scene (the plan's tail pool, not the wake's); show nothing, or the last narration, when no wake line is current (sim/siege.ts sceneCaption, CutsceneOverlay)
- [S] Raid cutscene white-flag scene by day (a2_flagday set): for the first 3 s the envoy and his crew are two specks behind a bush, 20+ units out; the compound gate is still not in frame in the gate shots (director.ts gate shot for `envoy`)

## Done
- [S] (done 2026-12-11, claude/cutfix-2) Raid cutscene white-flag 'At the gate' scene: the gate and sign the caption names are 100+ units away and not in frame for the first 40 s (one raider half behind a bush); the exchange at the gate is a wide of two specks until the envoy arrives; keep the compound gate in frame (director.ts gate lead-in)
- [S] (done 2026-12-11, claude/cutfix-2) Raid cutscene captions: a spoken line stays on screen 14 s with its speakers out of frame (flag scene, 'Take it, Mack'); the defender lines pool in sim/raidDialogue.ts still has night-only words ('Headlights at the mailbox') in the day approach pool
- [S] (done 2026-12-11, claude/cutfix-2) Weathering: the farmhouse and barn roofs show large saturated orange rust blotches from the yard camera at 11 AM (cutscene frames); read as paint spills, tone down the rust patch contrast (buildkit roof weathering)
- [S] (done 2026-12-11, claude/cutfix-2) Raid cutscene white-flag 'At the gate' scene (flag_bluff, night 11 PM, f0 and f4): the caption is the assault's 'A squad swings wide along the fence toward the back of the house' for a scene about the envoy at the gate, and the picture is a wide of the yard with defenders tiny and no envoy in frame (sim/siege.ts sceneCaption for kind 'gate', director gate shot)
- Laptop-safe defaults, town watch, saves robustness, cutscene dialogue pass, onboarding, Field Guide plain language, interiors, UI polish at laptop sizes, memory diet, disaster visuals 3 and 4, plateau and valley lots
- [S] Raid cutscene, day lead-in shot 3 ("The assault") faces a distant mountain with a tiny raider at the far left and no compound in view; keep the wall or gate in frame for every lead-in cut (found 2026-12-10 in rcam retake).
- [S] (done 2026-12-10, claude/glow-1) Farmhouse window glow was a QA-harness artifact: `renderFull('medium')` flips the detail tier and rebuilds every building, which starts on the unlit base glow material until the next frame's Atmosphere pass; fixed by `Atmosphere.relamp` in `_rebuild`, and the night scripts should load with `&looktier=medium` (see `scripts/night-glow.mjs`)
- [S] Orchard and shrub crowns read pale lavender-white blobs at night from above and at eye level (summer, clear; orchard blossom or fruit cards keep their own color and the aerial fill lift floods them); see `trees/treeGeometry.ts` blossom cards, scale them by the night weight
- [S] (done 2026-12-10, claude/glow-1) The pale blobs were the willow and sage `ShrubField` clumps (hiding `willow_lod1` removed them), not blossom cards; `createVegetationMaterial({ nightDim })` now dims them to half color in the dark (`VEG_NIGHT`, written by `WorldScene.updateDayNight`)
- [S] (done 2026-12-10, claude/glow-1) Cabin village had no glow mesh; each cabin now has a lamp pane and a ground pool, lit when someone housed there is up (`BUNKHOUSES` in Atmosphere)
- [S] Night frames 18 and 23 (night-glow.mjs): the fire pit's ground pool reads as a wide lavender-white disc (the additive pool plus bloom), not warm orange; try a warmer pool tint or a lower bloom share in `props/firePit.ts`
- [S] Night frames 16 and 23 (summer): upper crowns of the near broadleaf trees at the left edge show white snow-like caps in a summer night (moon on the top cards or a stale snow uniform); check `seaSnowMul` and the moon gain on `forest_broad_lod0`
- [S] Cabin village eye frame from the green (night-glow.mjs 20): the camera sits above the near cabin's roof and its roofs fill the lower third; `eye()` picks an open spot but not a clear line, so QA frames need a lower, farther eye or a different bearing
- [S] Orchard saplings read as bare sticks in a summer night frame next to the cabin village (night-glow.mjs 21): the sim date, not the QA season, drives the orchard's leaf look; QA scripts should also set the game clock day


- [S] People idle variety: standing people now glance about (head only); no walking-between-tasks or posture shifts yet, they need new figure poses in the kit (FamilyRenderer idle gaze, game/people). Small to medium.- [M] Barnyard pen at night: 15 to 20 animals rest in packed rows and overlap bodies into a heap (ranch showcase night-pen frames, before and after this change); rest slots need a bigger pen or a cap per building (livestock/livestockPlan.ts `restSlots`).
- [S] Pasture needs a gate in its fence to get a herd (Shift-click with the fence tool); a fence with no gate stays empty. Add a hint in the fence tool or a default gate for split-rail rings (PerimeterTool).
- [S] Harness: `qa.renderFull` does not draw LivestockRenderer bodies (only their contact shadows); use `qa.renderNow` for animal frames (scripts/night-ranch.mjs and clipShots.mjs use renderFull).

- [M] Kit variants: no gambrel, hip or saltbox roofs and no lean-to outbuildings (shell.ts builds two symmetric slabs; lean-tos would leave the footprint); the placement ghost shows the default look, not the building's own variant
- [S] Night: cream `trim` (0xe9e2cf) on houses reads as bright white outlines (window frames, rakes, corner boards) against dark walls in moonlight (kitvar row-night frame, mountain_west); the colored trims (trim_green, trim_dark) do not. Check the moon value and bloom on the `trim` material, or tone the cream down at night (buildkit/materials.ts, atmosphere/weathering.ts).
- [S] Lived yard props look stray at close range: a blue slab with a brown board against the left wall of the farmhouse (kitvar close-dormer-above) and a loose grey block in the front-right yard on a slope (close-turned). Both are livedPlan props (game/lived/livedPlan.ts, propGeometry.ts), not kit parts; identify the kinds (lumber/woodstack with tarp, eggcrate, doormat?) and seat them on the slope.
- [S] Graded pads on slopes leave a long grey concrete lip lying on the grass in front of a house or barn, reading as a loose beam (kitregions ozarks close-turned, close-shutters; pnw close-turned; hill_country close-cupola): check the pad skirt / retaining edge (game/terrain, site grading) and sink or hide it.
- [S] PNW forest floor reads as bright green and dark brown blotches on open ground (kitregions pnw frames); soften the forest-floor splat.
- [M] Lot variety (2026-12-10): new lot kinds with gullies (a dry draw cut across a bench) and farm ponds with banks need new height functions in sim/lots.ts and a listing/manual entry each; this pass added wall strips, talus and outcrops only
- [S] Practice runs (sim/drills.ts): the drill is a card button with no scene (nobody is seen running a fire drill); a drill banner and people walking to a muster point would sell it, but needs a cutscene-light director; the autopilot suggestion is a log line only
- [M] Readiness readout does not yet cover every owned good (water filters with nobody who knows them, tools, vehicles with no driver, the radio on a dead battery); add rows to ROWS in sim/drills.ts as the skills system grows

- [S] Tunnel portal mound (terrain-2): still a single uniform green sod with a hard silhouette where its rows stop at the hill; it has none of the terrain's light and dark blotching; blend its ends into the slope and vertex-tint it from the ground colour (boreGeometry.ts mound; seen 05c above-portal frame)
- [S] Cliff strip ends taper over 5 segments (CliffWalls TAPER_SEGS), which at 0.35-0.8 u cells is a short run; a longer ramp-out needs the face list to keep going past the cut (cliffFaces.ts)
