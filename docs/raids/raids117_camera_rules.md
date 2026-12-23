# Raids 117: camera rules for the quiet and fight scenes

Presentation only. No combat rule, balance or save change (`raidBalance` output compared with `cmp` against main).

## Rules added to the pure camera operator (`src/game/battle/director.ts`, tests in `game/battle/*.test.ts`)
- **Pixel floor for the crew, day and night** (`minSubjectPx`): raiders 28, gate 26, wide 28 px on a 720-line picture by day; 18, 16, 18 by night (it used to be 26, 24, 24 by day and none at night). The search relaxes to 80 percent before it goes to 55 percent and then to nothing.
- **A grab frames captor and captive together** (`captorFar`, `capturePlace`): when the sim puts the captor more than 3.5 units from the man he takes, the renderer sets the captive at the captor's elbow when the `hostage` event fires (a presentation position only) and the cut is on the captor with the captive.
- **White flag**: an over-the-shoulder wall shot is only used when the envoy is within 22 units of the defender (`envoyWallPool`); otherwise the cut is the envoy and his crew.
- **Idle wall shots are short** (`WALL_IDLE_HOLD`): a defender with no raider within 26 units is shown for 3.4 s, not 5 to 9 s.
- **Steep lens and roof cover**: shots about people may look down at most 48 degrees (vigil 62, for the scrub clump case) and a close, shoulder or vigil shot may have at most 22 percent of the picture taken by a roof or deck (`lookPitch`, `MAX_PITCH`, `MAX_TIGHT_SURFACE_COVER`).
- **Standing spots**: two raiders standing on one spot are set a shoulder apart (`standApart`), and a guard sent to stand beside a man lying by a wall takes the nearest spot that stands clear of the wall (`clearSpotAround`); the questioning spot keeps 0.45 units clear of every box.
- A person flush against a wall (not inside its footprint) is no longer treated as indoors by the camera (`_indoors`), so a wounded person who crawled to the barn wall is a subject.
