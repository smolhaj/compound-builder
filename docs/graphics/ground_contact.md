# Ground contact (hover63)

Problem (frame reviews): parts of drawn things hover over the grass although the piece as a whole is seated. The wooden stair at the deck corner of the container house stopped a hand above ground that fell away from its pad; a grey slab with four pegs near the dome plant yard stood proud of the terrain; stray pale slabs, steps and flagstones ringed the joiner's RV pad (retaining wall, stairs and landing walk planned for a 17 ft vehicle).

Not fixed: the dome plant-yard slab (see docs/BACKLOG.md for what was ruled out). The culvert headwall at the embankment was tried and reverted because it changed nothing in the frame.

What was added (render and placement only; no state, no save):
1. `Parts.foot(what, x, z, y)` (buildkit/shell.ts): a builder declares the ground-contact points of parts that are meant to stand on the ground (a stair's foot). They ride on `group.userData.feet`.
2. `src/game/audit/groundContact.ts` + `groundContact.test.ts`: `floatingPieces` finds every drawn piece (building, wall run, camp, any other group of meshes) whose lowest points stand more than `FLOAT_TOL` (0.05 u, 1 ft) over the drawn ground; `floatingFeet` checks each declared foot against `groundAt`. Light planes (`spill_glow`) are not solid. Worlds: the mountain showcase lot and the classic Ozarks lot with the late-game kinds plus the homes with stairs and rigs staked round the camp; and a row of container houses and two lodges on two sloping lots. Allowed to leave the ground: `FLOAT_OK` (wall runs, buried bunkers, the camp yard up to 0.07 u), each with its reason.
3. `deckStair` (container house and lodge) reads the footing function (`BuildOpts.footing`): where the ground at the foot falls below the pad the flight goes on down to meet it (up to 14 ft, sampling the lowest ground within a hand), and a paver landing lies at the foot. The container's steel terrace stair follows the ground the same way and gets stringers. `deckStairFeet` puts the stair feet in the footing key, so the building is drawn again when grading under a foot changes.
4. The joiner RV and travel trailer are wheeled vehicles on a gravel pad: they join `WALLLESS` (sim/retainPlan.ts), so their pad is graded gently and no wall, stair or flagstone landing is drawn round them.

Measured: before the change a container house on a graded pad had its deck stair foot 0.068 u (16 in) over the drawn ground and its terrace stair foot 0.143 u (34 in); after, both are within 0.03 u. The lodge landing sat 0.6 u past the foot of the plinth lodge's stair; it now lies at the foot.
