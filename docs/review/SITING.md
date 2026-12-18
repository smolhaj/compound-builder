# Siting: the starter compound and hand placement on real ground

Owner requirement (hard): placement with regard to terrain and geography must be physically possible and make sense, for the auto-sited starter
compound and for hand placement. The owner also likes a compound at the foot of a plateau or cliff (sheltered, backed by rock, open flat land in front).
Code: `src/sim/siting.ts` (pure rules), `src/sim/starterCompound.ts` (the search), `src/game/buildkit/kit.ts` (`placementProblem` asks the same rules
for a hand placement), tests `src/sim/siting.test.ts`, `src/sim/starterDeadEnds.test.ts`, probe `scripts/sitingProbe.test.ts` (`SITING=1`), gallery
`scripts/sitingShots.mjs`. Frames: `docs/review/siting/`.

## The rules (hard: a site that breaks one is never proposed or accepted)

| Rule | Meaning | Applies to |
|---|---|---|
| `flood_plain` | within 100 ft of water and less than 10 ft above its line | starter home, hand dwellings |
| `rockfall_zone` | a dwelling closer to a cliff base than half the face height (at least 32 ft); any building under ground that climbs 24 ft within 60 ft at over 70 percent | starter pieces, hand placement (not gardens, fields, wells, cellars, bunkers) |
| `drop_edge` | within 60 ft of the lip of a 30 ft drop | dwellings |
| `no_spur` | no drivable way from the yard: water or a cliff across it, or over 15 percent | starter home |
| `in_basin` | a closed bowl where water and cold air pool (85 percent of the compass rises 10 ft within 240 ft, no water near) | starter home |
| `hill_shade` | solar arrays and gardens in a hill's winter-noon shadow (not the utility solar farm: see below) | starter and hand |
| `north_facing` | a garden on a north-facing slope | starter and hand |
| privy | not uphill of the well | starter |
| yard fence | the yard rectangle is pulled in off water, cliffs and gullies deeper than 10 ft; pads keep off the road bank, drive and camp (the graded pad is tested, with 14 ft of margin) | starter |

`siteScore` (ranking only, among sites that pass): shelter from wind, a cliff at the back (north half, 3 to 10 u away, 1 u+ rise), flat dry ground
within 180 ft, a south-facing fall, a short spur, near water but not on the flood plain, not on a skyline or in a bowl. The starter scores
anchors within 14 u (280 ft) of the camp, lays the three best (5 u apart) and keeps the best complete plan, never fewer pieces for a nicer view.
The decision is cached per place and household. `legacy: true` reproduces the old rule (camp-side, flat, near the drive).
When nothing sound is within reach the proposal says so ("no clear, level ground ... that is also sound") and lays nothing; with a house already on
the land it says "no clear, level ground left by the house". Nothing is placed illegally.

## CI follow-up: the mountain showcase (`src/sim/showcase.test.ts`)

The first push failed three showcase tests. What fired, and the fix:
- The north-star layout could not stake its **solar farm** anywhere inside the wall: `hill_shade` refused every spot (the whole yard lies in the
  mountain's December-noon shadow). The rule is meant for a household array or a garden, where the winter months are the ones that matter. A
  utility-size solar farm is open ground sited for the year's yield, and on a mountain lot nothing inside the wall escapes the solstice shadow, so
  `solar_farm` is now exempt from `hill_shade`. It was already exempt from the under-cliff rule as open ground. Household arrays (`solar_array`,
  `garage_solar`, `lodge_solar`) and gardens keep the rule.
- The two "nothing clashes" failures (1 ring, stone and concrete) were the orchard's and the solar farm's graded pads overlapping at different
  levels. The new under-cliff rule refuses the heated greenhouse at the foot of the rock face (105 refused tries; correct, it would stand in the
  rock-fall zone), so it lands elsewhere and the later pieces shift. The showcase's own spacing between staked pieces (1.0 u) was below the pad
  skirt it documents ("up to 1.2 u"), and it had passed by luck. `stakeInside` now keeps 1.2 u, as its comment says. No rule was loosened for this;
  the greenhouse refusal stands.

## Measured (software, headless; `SITING=1 npx vitest run scripts/sitingProbe.test.ts`)

- 69 lots (mountain_west, appalachia, pnw, north_woods x every lot kind x seeds 1, 2, 3, 40 acres): the old camp-side rule put the home on ground that
  breaks a rule on 19 (28 percent; mostly `no_spur` where a drive cannot reach it, plus `drop_edge`); the scored rule on 0. One lot has no sound site
  within reach and says so. The scored home moved a median 4.2 u (83 ft) from the old spot; 68 of 69 homes are more than 2 u from the old one.
- Cutbank hillside seed 2 (the foot-of-cliff case): home moved 6.5 u to a cliff-backed site, score 15.0 against 5.0.
- Terrain-sense gate (main's `terrainSense`): seven of the ten known siting findings no longer reproduce (yard fence over gullies and up a cliff
  step, solar / battery shed / sheep barn under a cliff, steep north_woods bluff under a cliff, steep pnw fence). Three stay in `KNOWN_SITING`
  (not siting choices of the starter): a farmhouse that came with the 5-acre upper_midwest lot has its pad edge buried 3.3 ft; the drive's profile
  reads 37 and 85 percent on two steep hillsides (the access plan's own ground, possibly a bridge deck sampled as ground).
  The cabin on the road cut on two seed-5 listings (`KNOWN_OPEN` in `visualPlacement.test.ts`) also remains.
- Timing: `planStarter` is 1.1 s CPU median for the old rule and 1.5 s for the scored rule (p90 1.6 and 2.8 s) on this machine, which ran at load
  11 to 25 with the ground memoised per call; the absolute numbers are inflated by the load (the old rule alone is above 1 s here), the cost
  ratio is about 1.4. The decision is cached per place and household, so the card pays it once when it opens and not again as pieces are dropped. The
  search is three layout runs plus a scan of about 250 candidate points (each a ground readout computed once). I did NOT reach "well under 1 s" on
  this machine; a quiet machine was not available. Optimisation left: skip a layout run when the best candidate's score is within a point of the camp's.
- Bots (`reviewSim.test.ts`, Standard, indices 1, 4, ..., 88 = 30 worlds, 5 years, `SITING_LEGACY=1` for the old rule): only the passive bot lays
  the starter (the expert bot builds its own and never calls it, so its 30 games are identical, alive 5.46 / 6.22 / 5.10 at year 1 / 3 / 5 for both).
  Passive: alive 3.93 / 4.15 / 1.93 for both rules (years 1 and 3 count the games still running); 27 of 30 games are identical, the other three
  differ only in cash (end money 310 k vs 341 k, 1.307 m vs 1.306 m, 81 k vs 82 k); wipe-outs 17 and 17. No worsening beyond noise; the headless bot
  world has no water and a flat query, so it can hardly show a siting effect. This is not evidence of better survival, only of no harm.

## Gallery (16 lots, legacy left and scored right; top: aerial, bottom: eye level with a person; software GL, drawn at Medium)

Files `docs/review/siting/<lot>.jpg` (2x2 sheets), plus three full-size scored aerials. Each frame opened. Ratings are for the scored placement.

| Lot | Rating | Why |
|---|---|---|
| moun-hillsidecut-2 | good | compound moved 6.5 u to the foot of the cut face: backed by rock, flat open ground in front, drive from the south. Eye frames show only grass and a tree trunk |
| moun-hillsidecut-4 | good | tucked under the cutbank, flat in front, drive straight. The barn and garden stand very close to the cliff foot (at the rule's margin); the yard fence is not drawn (later). Eye frames empty |
| moun-hillsidecut-1 | ok | moved 15.4 u (310 ft) to the foot of the cut, drive about 300 ft longer and winding. The eye frame is inside a wall (the gallery camera, not the siting): bad frame |
| pnw-gorge-1 | good | flat land set back from the stream and the gorge wall, fenced yard, drive short |
| pnw-hillside-1 | good | flat green meadow with a fenced yard; the old spot had no yard |
| moun-saddle-2 | good | moved 5 u onto the saddle's flat bench; the old spot sat on the shoulder (no_spur) |
| moun-bluff-2 | good | moved 10 u inland from the lake bank onto flat meadow; the old spot was near the lip |
| appa-ridge-1 | good | broad ridge top, flat, drive lays easily |
| moun-mesa-2 | ok | on the mesa top with the rim at some distance; sheltered by nothing, open |
| moun-hillside-2 | ok | gentle ground, south-facing, a little exposed |
| appa-hillside-2 | ok | open rolling meadow, no trees, no shelter (the lot has none to offer), flat enough |
| moun-island-1 | ok | the only dry flat ground, set back from the shore; small, wet all round |
| moun-bench-2 | ok | on the bench, stream behind, open in front; moved 5 u |
| appa-bench-1 | ok | flat bench by a stream; the yard fence runs close to the stream bank |
| moun-gorge-2 | ok | same spot as the old rule (it was already sound); the gorge wall is 15 u away, the creek near; eye frame has a tree in the lens |
| moun-ridge-2 | ok | same spot as the old rule; open ridge, flat; identical |

Honest limits of the frames: in many eye-level frames a tree trunk fills the lens or only grass shows (the harness camera is placed 9 u away at a
fixed offset, not framed to the compound), so those frames say little; the one frame inside geometry (hillsidecut-1) is a harness camera, not a
siting fault. Software GL steps the game down to Low, so frames were forced to Medium through `renderFull`.

## Honest limits

- On ordinary lots there is little sheltered flat ground; cliff-foot siting only happens where the lot generator makes a cliff with flat land below
  (the cutbank, gorge, bluff, mesa kinds). I do not claim the owner's favourite arrangement is common; it is the right pick wherever it exists.
- The search radius is 14 u from the camp; a better site farther away is not found. The camp is where the player or lot puts it.
- `legacy` still faces the new hand-placement rules (its pieces go through `placementProblem`), so it is "old anchor rule, new piece rules"; it is
  not byte-identical to the old game.
- Rules are tuned on the project's lot generators; a rule threshold (10 ft above water, 60 ft from a drop) is a judgement, not a survey.
- The `drop_edge` reach was shortened from 120 ft to 60 ft during this work: on island lots every flat site is within 120 ft of a bank.
- Walls and fences by hand are not checked (only the starter yard fence is pulled off gullies).

## Owner questions (propose only; nothing built)

1. Cutbank on more lot kinds (a ridge and a bench with a north scarp), so foot-of-cliff sites are common rather than a feature of four kinds?
2. A new plateau/butte-and-valley lot kind: a mesa wall with a flat valley floor in front as the default "sheltered" place?
3. Canyon mouth, river-bend meadow, lake cove, forest clearing, alpine bowl as further lot kinds; each has a different best site (the cove for
   water and shelter, the clearing for logs).
4. Should hand placement also refuse barns, wells, sheds and animal pens on bad ground (flood plain, drop lip)? Today only dwellings, solar and
   gardens are refused there, and every building is refused under a cliff.
5. Wall and fence runs over gullies by hand: refuse, or bridge them with posts and a sag?
6. Should the player see a siting score (a small "good ground / exposed / shaded" readout while placing), not only a refusal?
7. Is 14 u (280 ft) the right distance to move the compound from the camp, or should the camp itself move with it?

## Siting 2 (hand placement for every kind of piece)

Owner decision after the first PR: barns, wells, sheds and pens are refused on bad ground too. Rules by kind (`physicalProblem`):

| Kind | Refused |
|---|---|
| dwellings | flood plain, rock-fall zone, lip of a drop, under a cliff |
| barn, shed, garage, workshop, coop, sheep barn, greenhouse, other standing buildings | flood plain, lip, under a cliff |
| barnyard pen | flood plain, lip |
| well, septic field, privy | the flood zone only (`flood_foul`); low ground near water above the flood line is allowed |
| solar, garden | winter hill shade; garden also north-facing slope |
| fields, orchards, yards, cellars, bunkers, towers, ponds, docks, fire pit, porch | no flood-plain or lip rule (they may lie low or at a cliff's foot) |
| wall and fence runs | a note (not a refusal) when a straight segment spans a gully deeper than 12 ft |

The placing tooltip shows "Good ground", "Exposed" (on a rise or in a hollow) or "Shaded" (winter hill shade or a north-facing slope) under the placement note
when nothing refuses the spot. Limits: the gully check is a note only (the starter yard fence still avoids gullies by construction); the readout is a
heuristic, not a survey; the placing query previously had no latitude, which this change fixes for hand placement.

### Siting 2 follow-ups found while running the gates
- Starter and hamlet pieces that landed on a ledge where the ground rises behind them with no retaining wall are refused (`buried_pad`), and a solar array's whole rectangle (not one point) is checked for hill shade (over 5 percent of the winter noon light).
- `terrainSense.ts` compared a percent with a fraction (`pct > 0.6`, so any 1 percent of hill shade counted as a defect and the message printed "2000 %"). It now compares percent with percent (60 percent, the stated intent) and prints the real percent. This is a unit fix, not a looser limit than the documented one; household arrays are still held to the stricter 5 percent in the placement rule.
- One finding stays in `KNOWN_SITING` with its reason: a new_england greenhouse whose edge a neighbor's graded pad skirt raises by 3.3 ft (a pad-to-pad interaction in `padRules`; the natural ground there is below the floor).
- The scene-audit query now carries the region's latitude, as the placing tool does.
- Placement gallery (`scripts/placeReadoutShots.mjs`, frames kept out of git in /tmp/claude-0/siting/): ghost red where refused, green where the tool accepts. The first run labeled some spots "ok" from the siting rules alone and showed a red ghost where the tool refused for another reason (a neighbor's pad); the script now keeps only spots the tool itself shows green. The HUD tooltip text (the one-line ground readout) is not in the frames (the harness hides the HUD): it is verified by the `groundNote` unit tests and by reading the tool's `toolGround` in the script log (Good ground / Shaded entries).
