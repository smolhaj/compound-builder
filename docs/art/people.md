# People art: the figure kit overhaul

Owner request (2026-12-11): people look like blocks and spheres; make them look human at every distance the camera can reach (aerial diorama down to walk-mode eye level and the raid close-ups), without raising any perf budget.

Constraints: procedural art only; real scale (adult about 0.275 world units, 5.5 ft; children and elders scale by build); no sound; no gameplay, balance or save change (a person's look comes from the id, age, sex and the existing traits through `roleWear.looksFor`, nothing new in state); US spelling and units.

## 1. Audit of the code before this change

| Piece | What it was |
|---|---|
| `engine/world/people/figureKit.ts` | One merged geometry of boxes, 6x4 spheres and tapered boxes (about 600 triangles with every optional part), drawn by one `InstancedMesh` per layer. A vertex shader pivots whole limbs about hip and shoulder from per-instance attributes (`aAnim` phase, amplitude, tool, pose; `aGear` hair, headwear, flags, build, head look, slope; `aShirt aPants aSkin aHair aPack aWear` colors). No elbows or knees, hands were boxes, the head a sphere, one painted face (dots) in the fragment shader. |
| Consumers | `game/people/FamilyRenderer.ts` (the household), `BunkerFolk.ts`, `DomeStaff.ts` (scenery), `game/battle/BattleRenderer.ts` (raid cutscene units: it also overwrites instance matrices for prone, ladder, lean, crouch and lying poses), `HomesteadWorld.scaleFigure` (the QA "person for scale": a blue capsule plus a sphere, two shadow casters, also placed permanently at the creek). All go through `FigureLayer.setWear / setPose / commit`. |
| Looks | `roleWear.ts` (`looksFor`, `wearForRole`, `dressForTask`): skin, hair color and style, beard, build from the seed, age and sex. Already the right source for "no new state". |
| Perf | `game/perfCensus.ts` counts every triangle of an instanced mesh times its instance count, including collapsed optional parts, so a heavier model costs the budget for every instance. Figures never cast shadows. |

## 2. Body and face parametrization

All measurements live in `figureDims.ts` (figure units, authored at 2x, drawn at `FIG_SCALE` 0.5):

- Height 0.549 (adult), head 0.077 tall (about 7 heads), shoulder pivots at x = +-0.066, hip joint 0.268, knee 0.150, ankle 0.034, elbow 0.094 below the shoulder, forearm 0.080, hand 0.056.
- Every limb is a smooth lofted tube (`figureGeometry.loft`: elliptical rings with their own radii, so a thigh tapers, a calf bulges, a forearm narrows to the wrist). Shoulders, knees and elbows get round joint caps so a bent limb has no gap.
- Head (about 7 heads tall, a little head-large so faces read at yard distance): a nine ring skull profile (jaw, cheek, brow, crown) with a modelled nose, ears, brow ridge and chin at the near LOD. Eye sockets, eyes (white, iris in five colors from the person's hash, pupil, lid), brows from the hair color, nostrils, lips and cheek warmth are painted in the fragment shader from the head's own coordinates, so they turn with the head.
- Hands: a flat palm, a thumb and four curled fingers at near, a mitten with a thumb at mid.
- Feet: a rounded low shoe with heel and toe; boots are the same shoe drawn taller by the shader.
- Hair (collapsed unless used): a skull shell with a hairline, a long fall, a bun, a tapered ponytail, a jaw beard with a mustache, plus the seven styles from `HAIR` and the five headwear kinds. Hair gets strand shading and a crown highlight.
- Clothing layers as separate parts: shirt torso with collar, sleeves ending at a cuff, trousers with hem and knee crease, belt, apron with a rounded plate, chest rig, radio, scarf, rucksack and day pack (rounded boxes), gloves tinted on the hands, mortarboard, umbrella, tools. Coat length and shorts stay a color cut in the shader.
- Build by `BUILD`: broad, slender (narrow shoulders, wider hips), elder (stooped, narrower), child (larger head, shorter legs; the caller still scales the whole figure).
- Small asymmetry: per-person idle phase, gesture kind, eye color, strand phase, fold phase (all from the instance hash).

## 3. LOD ladder and triangle budget

`FigureLayer` now owns three instanced meshes (near, mid, far) that share the layer's staged instance data; `commit` sorts the instances by distance from the camera (`setFigureCamera`, set once a frame in `GameCanvas`) into them. A mesh with no instances draws nothing (no draw call, no triangles in the census). At most `NEAR_CAP` (10) figures per layer draw at the near LOD, the nearest ones win.

| LOD | Used within (Medium, units) | Model | Budget (triangles, whole geometry with every optional part) |
|---|---|---|---|
| near | 5 (Low 3.5, High 7) | 8-sided tubes, modelled face, fingers, full hair and gear | 3600 (measured about 2600) |
| mid | 20 (Low 14, High 28) | 6-sided tubes, mitten hands, simple hair, gear without tools' fine detail | 1000 (measured about 950) |
| far | beyond | 4-sided tubes, no hands or face parts, hair cap, umbrella canopy | 260 (measured about 200) |

The old model was about 600 triangles for every instance at every distance. Aerial and yard crowds now cost the far and mid models, which are at or under that; only the few figures near the lens cost more. `FIGURE_TRI_BUDGET` in `figureDims.ts` holds the ceilings and `figureGeometry.test.ts` fails when a LOD goes over.

The shared vertex data (position, normal, part and limb code) is built once per LOD and shared by every layer; each layer adds only its instanced attributes, so the heap grows by the base geometries (a few hundred KB at most) and by nothing per figure.

## 4. Animation

Chosen approach: keep the GPU rig in the vertex shader (per-limb transforms from per-instance attributes). It instances in one draw call per LOD, needs no skeleton textures, costs no CPU per figure, and every existing pose and tool keeps working. Skinned or baked vertex animation would need per-instance bone data or textures and break the instancing of the raid cutscene's matrix overrides.

What changed in the rig:

- Hierarchical joints: legs are thigh (limb 1, hinge at the hip) and shin plus foot (limb 4, hinge at the knee, foot rolls at the ankle); arms are upper arm (limb 2, shoulder) and forearm plus hand (limb 3, elbow). Tools ride the forearm, so they follow the elbow.
- Gait: arm swing counter to the leg, knee flexion through the swing phase, foot roll (heel strike, toe off), pelvis drop to keep the planted foot down, hip sway over the planted foot, shoulders counter-twisting against the hips.
- Elbow flexion follows how far the arm is raised (a hanging arm is slightly bent, a raised one bends more); poses that need a specific fold (sitting, kneeling, crouching, cross-legged, carrying, aiming) set it outright.
- Idle: weight shift, head turns, hand gestures (wave, hand to head, folded arms, hands behind the back), breathing; unchanged and now also driven by the new joints.
- Bending to pick up is the existing KNEEL / CARRY pose pair plus the lean; a dedicated pose id is not added because no consumer sends one (listed in the backlog).

## 5. Materials and relief

One `MeshStandardMaterial` per layer, patched in `onBeforeCompile`, roughness 0.82, no textures. Detail comes from the fragment shader using the figure's own coordinates:

- cloth relief: soft drape folds on shirt and trousers, creases at the elbow, knee and waist, a fine weave, hair strands, all as a screen-derivative bump (no UVs, nothing stored), only within about 2.4 units of the camera;
- seams and cuffs, contact darkening toward the ground (a cheap stand-in for ambient occlusion), a belt, glove tint;
- skin tone variety comes from `roleWear` (ten tones); skin and hair color vary a little per person.

The procedural normal-map generator used for buildings (`engine/world/materials`) needs UVs; the figure has none, so the same idea is done analytically here.

## 6. Test plan

- `figureGeometry.test.ts`: triangle ceilings per LOD and ordering, unit normals, outward-facing faces on every closed part, left/right symmetry, adult height and heads-tall, hand reach, LOD sorting and near cap in `FigureLayer`, `lodForDistance` by tier.
- `figureKit.test.ts` (existing, updated for staged matrices): pitch and turn of a lying figure.
- Other suites that use the layers (`roleWear`, `scale`, `DomeStaff`, `BunkerFolk`, battle leak tests) keep passing.
- Perf: `node scripts/perfBudget.mjs --scenes mountain --tiers medium,high --print` before and after (section 7), `game/perfCensus` tests.
- Geometry clip audit: `npx vitest run src/game/buildkit/clipAudit.test.ts src/game/audit/placement.test.ts` and `node scripts/clipAudit.mjs` (people are not in the audit's piece set, so this checks that nothing else moved).
- Frames: `scripts/figureLab.mjs` (lineup of 12 roles, back and three-quarter views, walk, run, work, sitting, portraits, a crowd at three distances, the camp from the air and at eye level next to the scale figure, night, raid poses), before and after.

## 7. Results

Mountain showcase census (scripts/perfBudget.mjs --print), before / after: Medium 375 / 374 draw calls, 743,745 / 744,789 triangles, shadow triangles 238,658 / 238,374, casters 306 / 304, heap 93.58 / 94.18 MB; High 375 / 374, 1,040,837 / 1,041,801, 293,514 / 293,230, 308 / 306, 109.02 / 109.62 MB. No budget changed. Frame notes are in the PR description (frames are not committed).

## 8. Decisions and open items

- Art direction: calm stylized realism (smooth low-poly volumes, painterly flat colors with light relief), not photoreal faces. Safest default; no owner fork.
- The near cap and ranges are constants in `figureDims.ts`; a quality tier can change the ranges.
- Open: a dedicated bend-to-pick-up pose, long hair that moves in wind, and portraits for the UI (no consumer exists) are listed in `docs/BACKLOG.md`.

## 9. Geometry pass 3 (2026-12-12): lofted skins instead of shader tweaks

Draft PR 693 only touched the shader and was closed as not clearly better. This pass changes the meshes (`figureGeometry.ts`); the rig and the shader keep their part, limb and pivot contracts.

- Torso: one 12 ring loft from the hem to the neck base (hips, waist, ribcage, chest, shoulder girdle, trapezius slope). Bottom is open (the pelvis block closes it), a turned collar sits on the neck, a belt stands proud of the waist with a buckle plate.
- Arms: the deltoid cap now tops out below the girdle line and leans into the slope (the old cap stood above it and read as a pad), then a full upper arm, a forearm fullest under the elbow and a cuff band. Hands are 1.2x (was 1.4x) with shorter, more curled fingers.
- Legs: thigh with a seat and a taper, calf bulge behind, narrow ankle, trouser hem flare; the leg axis sits 3 mm (authored) inside the hip pivot so the thighs are not wider than the hips. Shoes have a heel, ankle opening, instep, ball and toe box.
- Head: a 13 ring skull for the near LOD (squarer chin, jaw angle, cheekbone ring, flat brow, rounder back), nose, brow, ears, chin ball. Mid and far keep the old 9 ring table.
- Hair: `hairShell` builds shells on the skull table, so they follow the head. Base cap (high hairline, sideburns to the ear, nape), a fringe shell (`P.FRINGE`) with a ragged rim, a horseshoe band (`P.HORSE`) for thin hair on some bald heads. Long hair, bun and ponytail are unchanged. The shader only gates the new parts by style and hash and moves them with the head.
- Budget: per LOD, ring lists are picked (`pick`), so mid keeps fewer rings on straight sections. Near 3,390 (ceiling 3,600), mid 995 (1,000), far 217 (260), all optional parts counted. Perf census on the mountain showcase equals main in calls, shadow triangles and casters; triangles are +800 Medium and +670 High.
- Lab: `scripts/figureLab.mjs <out> <tag> <port> quick <tier>` renders a lineup, two head close-ups, a walk row and a mid-range row.
- Still wrong: see BACKLOG (flat hands, rigid elbow and knee joints, painted face, small gain at mid range, fringe rim).

## 10. Geometry pass 4 (2026-12-12): skinned joints, real hands, a modeled face

Pass 3 left rigid tube limbs with a ball at every elbow and knee, flat board hands, a painted face and noisy elder hair. This pass fixes them in the geometry and the vertex shader; the pose system, part and limb ids and the LOD ladder are unchanged.

- **Joint weights without a skeleton.** The rig stays per limb in the vertex shader, but a vertex's share of each joint is now a smooth function of its rest height (`figureDims.ts`: `ELBOW_ZONE` 0.016, `KNEE_ZONE` 0.026, `SHOULDER_BLEND`, `HIP_BLEND`, `WRIST_BLEND`; `jointShare()` is the CPU mirror the tests use). The lower bone's share of the elbow or knee angle runs 0 above the zone, 0.5 at the joint, 1 below (angle blending about the joint axis, so there is no candy-wrapper collapse). The upper and lower arm, and the thigh and shin, now share one ring at the joint (same positions, same weight), so the skin is a single surface across a bent joint and the four joint balls are gone. Near gets rings at the joint and at plus and minus half the zone and the full zone (a curved bend), mid gets only the shared joint ring (a clean mitre, no extra triangles).
- Shoulder and hip: the top of the deltoid and of the thigh ramp from 0 to the full swing over a short zone, so the arm and leg grow out of the shoulder slope and the seat instead of turning as a rigid piece. The wrist ramps a small relaxed curl (0.14 rad, off when the hand holds a tool, a load, a rifle or reaches).
- **Hands** (near): the palm hangs facing the thigh (thin across x, wide across z, an old board hand faced forward), a thumb swept from the base of the palm forward and down so it splays, four fingers swept as one tube each through three phalanges (`sweep()`: rings perpendicular to a path) that curl in toward the palm, a little more toward the little finger. Mid: a mitten with a splayed thumb. The hand is about 0.06 long (the old one stood at about 0.09, bigger than a real hand).
- **Face** (near): a nose bridge between the brows, nostril wings, an upper and a fuller lower lip either side of the painted mouth line, and a heavy upper eyelid over each eye (about 160 triangles). The brow ridge is still one bar.
- **Elders**: stubble is no longer a gray shell (it hid the mouth and read as a mask on dark skin): the shell is dropped for stubble and the jaw, chin and upper lip are speckled on the skin in the hair's own color; a full beard keeps its shell. Hair strands and the hair bump fade where their phase would alias (the crown and distance), which removes the moire on white hair; pale hair albedo is pulled down so the form reads. Skin gets a softer roughness (face 0.5) so the nose, cheek and brow catch a highlight on the darkest tones.
- Pelvis block shortened (its bottom ring 0.034 under the hip, was 0.052): the stub under a seated figure is smaller.
- **Budget**: near 3,564 (ceiling 3,600), mid 989 (1,000), far 213 (260): no ceiling changed. Perf mountain census, main / branch: Medium 377 / 377 calls, 745,491 / 745,509 triangles, shadow triangles 238,350 / 238,350, casters 304 / 304, heap 94.97 / 94.77 MB; High 377 / 377, 1,042,135 / 1,042,325, 293,206 / 293,206, 306 / 306. `scripts/perfBudget.json` is untouched.
- Lab: `scripts/figureLab.mjs ... joints` renders bent elbows and knees, hands (side, front, walking, from 10 ft), a hand and an elbow and a knee at 6 inches, shoulders with arms raised, a seat and a hip; the camera now looks slightly down so ground cover stays out of the lens.
- Still wrong (see BACKLOG): the gain is at close range (under about 6 ft); at yard distance and from the air it is small. Painted coat cuts leave a thin seam and red wedge at the hip. The brow is a single bar and the face is still a mask-like set of plates, not a sculpt. White hair still shows vertical banding at the sides. A seated figure keeps a boxy pelvis. Hands do not grip tools (they curl the same relaxed way around a rifle, a hoe or a bucket handle).

## 11. Geometry pass 5 (2026-12-17): a gripping hand, a brow, a coat that hangs

Passes 3 and 4 left six defects (BACKLOG, section 10): hands that hang around tools, a one-bar brow, banded white hair, a boxy seated pelvis, a seam and red wedge at the hip of coats, and mannequins at yard range. This pass changes meshes and the vertex shader; no ceiling, budget or caster changed.

- **Grip (near and mid), zero extra triangles.** Every hand vertex carries a code in `aPL` above bit 11 (`figureDims.ts` `PL_HC`; `figureGeometry.ts` `tagHand`: part kind, ring, side index). The vertex shader (`GRIP_GLSL` in `figureKit.ts`) rebuilds a fist from the code when a hand holds something: the palm turns forward (wrist about 90 degrees, as a real hammer grip), the four fingers become tubes that wrap round a handle in a horizontal plane (index on top), the thumb crosses over them; the near mitten of the mid LOD becomes a fist block with a thumb. The relaxed and the gripped hand therefore share the same triangles and the same vertex order. The handle sits `GRIP_DX` inward and `GRIP_DZ` forward of the wrist line (`figureDims.ts`), so the axe, hoe, spade, hammer and spoon rods are authored there. Grip on: axe, hoe, hammer, spoon, spade in the +x hand; a rifle in both hands when aimed or at port arms. The wrist curl is off while holding (as before).
- **Brow and face (near).** The brow bar became an arched ridge over each eye (a swept tube, low and heavy at the nose, peaking above the iris, falling to the temple, following the skull curve): the face now has a brow line and an eye socket under it instead of one plate. A first try added cheek balls and a lower orbital rim; both read as lumps and dark slits and were removed.
- **Hair.** The vertex clumps are three bands that do not line up, weaker on pale hair; the strand shading (color) is broad strands of random brightness over a fine grain, weaker on pale hair; the bump is one smooth wandering sine (a stepped per-strand bump aliased to speckle). The shell puffs a little more at the sides. White hair no longer bands; it reads as a soft cap, which is its own limit (BACKLOG).
- **Coats.** The painted cut was a rest-height color cut on the thigh, which swung out from under the torso hem as a wedge, and the pelvis block had a thin seam. Now: the pelvis is always coat colored; a hip-length coat paints no thigh at all; a knee-length coat keeps the cut but its upper thigh swings only 45 percent; the trunk's hem flares (15 percent, plus a widened pelvis underside so the skirt is closed from below); a seated coat wearer paints the thigh as trousers from the seat; the belt paint is a band at the belt (it used to color the whole trunk below it, which showed through the flared skirt).
- **Seated pelvis.** When seated, the pelvis block's underside tucks up under the thighs (no boxy stub).
- **Yard range (no triangles).** In idle each person carries a different stance: a lean of the shoulder line, an opposite tilt of the hips, a sideways weight shift, a head roll, one softer knee, a different elbow bend and arm angle, a different foot-forward offset. Coat people have a hem. Gain at 15 to 40 ft is real but small: a static idle pose is still a rigid figure. Idle motion would do more (BACKLOG).
- **Budget.** Near 3,596 (ceiling 3,600; boot shafts lost their middle ring and caps and the radio is a plain box to pay for the brow, palm caps and the grip), mid 997 (1,000), far 213 (260). Perf mountain census, main / branch: Medium 377 / 377 calls, 745,775 / 745,475 triangles, shadow triangles 237,642 / 237,642, casters 301 / 301; High 377 / 377, 1,042,009 / 1,041,953, 292,498 / 292,498, 303 / 303. `scripts/perfBudget.json` untouched.
- Lab: `scripts/figureLab.mjs <out> <tag> <port> <sets> <tier>` gained `grip` (axe, hammer, hoe, spoon, rifle aimed and at port arms, hanging tools, a mid row), `faces` (nine inches, light to dark) and `hips` (standing, walking side and back, eight at a time).

## 12. Motion pass (2026-12-17): idle life, an eased gait blend, work and seat motion

Passes 3 to 5 made the bodies; a still body at yard range still reads as a rigid standing person. This pass is presentation only (no sim rules, no save bump, no triangles, no caster; shader program key `agent-figure-v17`): all of it is vertex shader math in `figureKit.ts` driven by the layer clock and a per-person hash (`aWear.w`), so there is no CPU cost per figure beyond one multiply-add in `setPose`.

- **Idle** (standing, not working; `agFree`): breathing at a person's own rate (the chest expands and rises about 1 cm, the shoulders and head ride up with it, deeper and faster running); a real **weight shift** every 8 to 14 s (`agWs`, a smoothed square wave: the body slides over one leg in about a second and a half, the unloaded knee softens with the thigh swung forward so the foot stays down, the hips ride up on the loaded side and the shoulders tilt back); **head glances** that hold a direction and then turn in about a third of a second (each person's own interval, 3 to 6 s, a third of the targets are back to the front; the old continuous sine head scan is gone); **hand fidgets** (a slow drift of both arms and elbows, a small wrist turn, in addition to the older wave, hand-to-head, folded arms and hands behind the back); a **blink** every 3 to 6 s (the face paint closes the eye to a lid crease for about a sixth of a second; sleepers stay closed). Every period has a per-person rate and phase, so a crowd never moves in step.
- **Gait blend.** Idle, walk and run are one continuous blend: the shader weight `agMv` is a smoothstep of the amplitude (it used to be a step at 0.01, so the standing stance popped to a walk), and `FigureLayer.setPose` eases the amplitude toward the caller's value (time constant 0.11 s) so a speed change from the sim ramps instead of jumping. A slot that is new, has moved more than 0.6 units since its last pose (a reused slot) or is on a scrubbed clock (`setTime`: cutscenes, the lab) snaps, so replays are exact. Walking additionally has a head nod per step and a head that counters the shoulders' twist (it keeps looking ahead), and a coat or gown **hem** that lags the legs and swings out at each stride (and stirs a little standing).
- **Work.** Chopping leans back on the lift, drops the knees and throws the body into the strike; hoeing, hammering (the reach pose with a tool) and stirring lean and flex the elbow in step with the arm; they were arm-only swings.
- **Seated.** A seated figure breathes, leans and shifts its weight slowly, moves its legs and hands a little, and keeps its glances.
- **Lab.** `figureLab.mjs <out> <tag> <port> motion medium` renders strips over a scrubbed clock (`MOTION=idle,idle-long,walk,run,blend,chop,hoe,stir,sit`), 12 frames each, `motion-<tag>-<name>-NN.png`; `bench` times a crowd of 80 re-posed and committed every frame (relative numbers on software GL).
- Limits: all of it is small by design (real standing people move little); at far LOD the figure is a few triangles and the motion is invisible; the run still carries its forearms straight out in front (older code, BACKLOG).
- **Budget and cost.** No geometry changed (near 3,596, mid 997, far 213). Perf mountain census, main / branch: Medium 377 / 377 calls, 745,678 / 745,934 triangles, shadow triangles 237,642 / 237,642, casters 301 / 301, heap 94.36 / 94.86 MB; High 377 / 376 calls, 1,042,658 / 1,043,182, 292,498 / 292,498, 303 / 303 (the triangle and heap differences are the scene's own run-to-run variation; the figure meshes are the same). `scripts/perfBudget.json` untouched. Crowd frame cost (`figureLab.mjs ... bench medium`, 80 figures re-posed and committed every frame, 10 near and 70 mid, software GL, two runs each): main 1,302 and 1,325 ms per frame, branch 1,302 and 1,321 ms; CPU for 80 `setPose` plus `commit` 0.2 to 0.3 ms on both. Software GL is fragment bound, so it hides vertex math; the added vertex work is about 60 ALU ops per figure vertex.

## 13. Motion pass 2 (2026-12-17): a run that pumps, people who look at and talk to each other, a seat that shifts, hair that swings

Pass 12 left five defects (BACKLOG): a run with forearms held out in front, random glances, talking pairs that ignore each other, a seated figure that hardly moves, hair and scarves that stay rigid. All five are presentation only (no sim rules, no save bump, no new triangles, no caster; program key `agent-figure-v18`; near 3,596, mid 997, far 213 unchanged).

- **Run.** From amplitude 0.55 to 0.85 the arm swing grows by 22 percent, the elbow goes to about 70 degrees to 85 degrees of bend (`1.2 + 0.25 * swing forward` rad, was a constant forward carry of 0.55 rad plus 0.5 elbow, which read as a push), the forearm no longer sits out in front, and the torso pitches forward (the existing run lean, 11 degrees). Arms swing opposite to the legs as before.
- **Hints between people (`FigureLayer._hints`, called from `commit`).** Reads only the poses the layer was given (matrix, amplitude, pose code, tool, caller look) and the layer clock; the same poses and clock give the same hints (`figureKit.test.ts`). A small spatial hash finds, for every idle person (standing, seated on a bench, lawn or crossed legs; not working, not holding a tool, no caller `look`), the nearest other upright person within 20 ft. The result is eased per slot (0.3 s) and packed into the spare bits of `aWear.y` above the shorts bit (the shader has no attribute left: a 16th attribute failed to link): head aim in the person's own frame (6 bits), a weight (4), a body turn (6) and a talk phase (6).
- **Glances.** `agGl` is the old glance with a chance (60 percent times the weight) that a glance holds on the neighbor instead of a random side. With nobody near it is the old random glance exactly. A person at work (chop, hoe, stir, hang, reach, pail) keeps 15 percent of the random glance and the head pitches down 0.2 rad over chop, hoe and stir (looking at the work in front).
- **Talking pairs.** Two idle people within 6 ft turn the body toward each other (45 percent of the angle, at most 0.5 rad, grown from the hips up so the feet stay planted), and take turns: one speaker at a time for about 6.5 s (a smoothed square wave from the layer clock, the lower slot index first). The speaker gestures (the +x hand lifts and the elbow bends with a small wrist turn, the other arm moves a little, the head bobs); the listener nods now and then. The old random idle hand gestures pause while a pair talks.
- **Seated.** Every so often (9 to 16 s per person) a lean forward (0.26 rad), a slow cross and uncross of one leg over the other (thigh lifts, knee folds, the leg yaws about the hip toward the other knee; chair poses), a slow turn of the upper body (0.22 rad), on top of the breathing, glances, hand and leg drift of pass 12.
- **Hair and scarves.** Long hair, ponytail, bun and scarf are cloth: the free end lags the head (a glance swings it the other way, from the difference of the glance at now and 0.16 s ago), swings at each stride (more when running), stirs in a breath of air; weights grow toward the free end, squared. No new triangles; collapsed parts do nothing.
- **Lab.** `figureLab.mjs ... motion` gained `run2` (side view at a full run), `talk` (a pair 4 ft apart, angled to the camera), `look` (three idle people 8 ft apart), `sit-long` (a seat over 40 s), `hair-back` and `hair-walk` (long hair and a ponytail with scarves from behind, idle and walking) and `hair-turn`; `hair`, `scarf` options set a hair style and a scarf on lab people.
- **Limits.** The slow seat and glance behavior is judged from 12 frame strips, not video. A hand to the head or a raised arm in the random idle gestures can still reach above the head. The run's forward hand still reaches about chin height at its peak.
- **Budget and cost.** Geometry unchanged. Perf mountain census, main / branch: Medium 377 / 377 calls, 745,878 / 745,912 triangles, shadow triangles 237,642 / 237,642, casters 301 / 301, heap 94.5 / 95.1 MB; High 376 / 377, 1,042,774 / 1,043,204, 292,498 / 292,498, 303 / 303. `scripts/perfBudget.json` untouched. Crowd frame cost (`bench`, 80 figures, software GL): main 1,307 and 1,357 ms per frame, branch 1,346 and 1,365 (within run noise); CPU for 80 `setPose` plus `commit` 0.2 ms main, 0.3 ms branch (the hint pass: one spatial hash and a 3x3 cell search per idle person).

## 14. Motion pass 3 (2026-12-17): a seat with feet on the floor and hands on the lap, glances that respect walls, a head on the work, a climb that is continuous

Presentation only (no sim rules, no save bump, no triangles, no caster; program key `agent-figure-v19`; near 3,596, mid 997, far 213 unchanged).

- **Seated legs.** The thigh angle was a fixed 1.45 rad with a 1.45 rad knee. The kit sits the hips at `SEAT_Y` and the shin reaches the floor only just (the budget from hip to ankle is 0.1355 authored units, the thigh drops 0.014 at 1.45 rad and the shin the rest), so the pose is at the geometric limit: a bigger thigh angle would lift the feet, a smaller one sinks them. The new pose lets a relaxed sitter slide a foot forward: the thigh drops by up to 0.07 rad (slowly, per person and per leg, one leg 45 percent of the other) and the knee is solved from the thigh and shin lengths so the foot still lands on the floor (`agBenS`, `acos` of the remaining drop over the shin). A crossed leg now lifts the thigh by 0.34 rad (was 0.22) and folds the knee by 0.5 (was 0.35) with 0.4 rad of yaw (was 0.5), so the crossing thigh clears the other one at the knee and no longer grazes it.
- **Seated hands.** Hands rest on the lap (arm 0.1 rad forward, elbow 1.0), on both knees (0.4 forward, elbow 0.65) or one of each, by person (`aWear.w`). They were held at chest height (arm 0.4 forward, elbow 1.1). In the lab strip the hands now sit on the thigh line (frames `sit-long`).
- **Glances and walls.** `FigureLayer.sightBlocked(x0, z0, x1, z1)` is an optional wall test. The hint pass asks it for the chosen neighbor about every half second per person and partner (cached) and drops the neighbor when it says blocked, so nobody turns head or body toward a person behind a wall (the head then does its ordinary random glances). The game world supplies it (`HomesteadWorld.sightBlocked`: samples every 0.1 unit between the two people; thin building colliders under 0.07 wide, so walls and shelves but not tables or beds; perimeter walls; retaining walls) and `FamilyRenderer` uses the same test for its own nearest-person head turn, and no longer turns a worker's head toward a neighbor at all (`goal.work`).
- **Work look-at.** A working figure faces its work (the goal's `face`), so its head's forward is the work point; what was missing is the pitch. The nod added in pass 13 (head down 0.2 rad over chop, hoe, stir) now also covers digging (75 percent), a tool in the reach pose (hammering, 70 percent) and the pail (50 percent), and a person hanging laundry looks up (minus 40 percent).
- **Wall-top guard.** `FamilyRenderer` now keeps an eased `up` per figure: it climbs toward the goal's raised stand (the wall deck, a tower) over the last 1.5 units of the walk and comes down the same way, at 0.6 units per second (about stair pace), instead of popping up on arrival; a guard already on the deck moving to a goal within 6 units stays up. Not done: the walker still takes the ground route to the wall and climbs at the wall line, not up the real stair (`sim/walkway.ts` `walkwayAccess`); routing via the stair is in BACKLOG.
- **Audit.** `src/game/buildkit/seatedClip.test.ts` puts a seated person (two thighs, shins, torso as boxes in the BENCH pose) at every seat a home offers (`userData.seats`, every furnishing variant) and checks them against every other piece and wall at the clip audit's tolerance (3 cm). The legs are asserted: three seats (a sofa and a cabin chair 1.7 in taller than the kit's seat) are named in `SEATED_OK`. The chest is reported, not asserted: 80 overlaps, mostly an armchair back (up to 0.027 units, 6 in) and the table edge at the dining seats (BACKLOG).
- **Lab and frames.** `figureLab.mjs ... motion` sets `sit-long`, `look`, `talk`, `run2` before and after; `scripts/seatedShots.mjs` puts the BENCH pose at the seats of a finished farmhouse and log house.

