# Raids 135: cutscene quality bar, part 2

Presentation and placement only: no raid outcome, balance, sound or save change. Builds on `raids_119.md`.

- **Ladders** (`sim/cutLive.ts`, `sim/cutNav.ts`, `game/battle/SceneProps.ts`, `lieClear.ts`): a defender's ladder leaned on the point he stands on, so its rails came up through the planks and he rose through them. It now leans on the platform's open edge, and he climbs to its head at full height, then steps across (`move.top`), the same on the way down. A ladder whose climber is down is laid where there is room (`ladderFall`: along the wall, or out into the yard, slid a step when the foot is taken), and is taken away when there is none.
- **Bodies**: a figure going down turns to the nearest heading clear of walls, other bodies and ladder feet (`lieYaw`). The dead lie still: they used to fall into the standing pose, whose idle motions raised an arm.
- **Grab** (`cutNav.ts`): the captive used to run off at once and the captor had to run him down. They now stand with their hands up (`freeze.by`) until he has them. The director shows him coming (`_seizeShot`), then the pair close (`_pairShot`, nearest angle first, over the scrub when they stand in it), and the lens walks with them (`Shot.follow`).
- **Fortress** (`Director.gate`, `_gateShot`): with a ring of 14 units or more, every third lead-in cut, the first included, is the road gate with its garage and court. The alarm no longer puts the family's porch over the lead-in's caption.
- **Marks** (`scripts/raidMarksShots.mjs`): scorch, pocks, rubble, collapse and burn photographed on the day, at night, and as the real clock runs the repairs. A damage's heading is taken from the stretch of wall it is on, not the one whose middle is nearest.
- **Not verified**: the gate garage and motor court in a raid frame (the harness site builds neither), and the grab at night.
