# The late game, years 5 to 20: findings and fixes

Area owner note, 2026-12-08. Measured first, then fixed. Standard only; the early game is untouched.

## What was measured

1. `scripts/reviewSim.test.ts` (`LONGREV=72 LONGREV_YEARS=20 LONGREV_STYLES=expert,average LONGREV_DIFFS=standard`, 3 shards). Only 6 of the 24 requested Standard games finished before the box time ran out; they are the sample below (small: read it as a direction, not a rate).
2. The refreshed baseline in `playtest-long.md` (30-year bot runs, Cozy, Standard and Hardcore, 2026-12-01).
3. The code of the late-game systems (`founded.ts`, `peaceProjects.ts`, `midGoals.ts`, `threats.ts`, `waves.ts`, `eraPressure.ts`, `lineage.ts`).
`scripts/soak.test.ts` was not re-run for this note: it checks invariants, not feel, and the soak suite already covers every save-version step (see `sim/soak/`).

## Numbers (Standard, 6 games, 20-year cap)

| Game | Bot | Lasted | People (peak) | Stage reached | Established | Founded | Raids | Cash peak / end |
|---|---|---|---|---|---|---|---|---|
| j1 | expert | wiped, year 10.7 | 16 | hamlet | no | no | 22 (all in years 7 to 10) | $186k / $5k |
| j4 | average | wiped, year 19.3 | 6 | homestead | year 11.3 | no | 1 (year 19) | $434k / $0 |
| j13 | expert | wiped, year 10.1 | 5 | homestead | no | no | 6 | $248k / $0 |
| j22 | average | wiped, year 3.8 | 4 | homestead | no | no | 0 | $312k / $1k |
| j7 | expert | wiped, year 3.1 | 4 | homestead | no | no | 6 | $287k / $51k |
| j16 | average | wiped, year 1.5 | 4 | homestead | no | no | 1 | $457k / $50k |

Findings:

* **Gate cards do not change with the years.** j4: 29, 21, 11, 13, 13, 14, 13, 11, 10, 18, 12, 13, 15, 11, 14, 16, 12, 12 gate cards a year, year 1 to year 18. Nothing scales and nothing thins.
* **Raids disappear for a place that survives.** j4 saw one raid in 19 years; the waves thin to three times the lull by year 3 (`WAVE.THIN`) and stay there. Raids that do come cluster in years 5 to 10 (j1: 7, 3, 6, 6 a year in years 7 to 10), so the middle game is tested and the late game is not.
* **Cash piles up and is spent in lumps.** j4 held $108k in year 1, $0 for years 2 to 8, then built to $434k by year 14 and was back to $0 by year 17 with the household flat at 3 to 5 people. `richDays` (days over $200k) was 1,033.
* **Population and stage stall.** j4 stayed `homestead` for 19 years with 3 to 5 people; only j1 reached `hamlet`.
* **Founded is almost unreachable.** In `playtest-long.md` no Standard run reached Founded (the cell is "-" in all four), and "Born here" is 0 in the Standard rows: the second generation almost never appears, and the Founded test needs two generations alive.
* **The goal card goes quiet after the peace-year projects.** `peaceProjects.ts` has nine one-time projects; `founded.ts` Established pays at year 12 and Founded at year 20. Between them (and in a run with the projects done) the card says nothing for up to 8 years.
* **Wipes dominate.** Every game in the sample ended in a wipe, mostly of a 3 to 5 person household. That is an early and mid game story (not changed here).

## What was added (small, opt-in, Standard only)

1. **Elder years** (`sim/elderYears.ts`, no save change): a fourth goal tier after Established, six projects built from existing systems (an heir born here and grown, a table of 8, a master at level 7, $25,000 sold on the routes, three rings of wall, five households that stand with you), each with dynasty points and a one-time perk. They show on the What-to-do card when at most two peace-year projects remain. Done ids are kept in `lineage.projects` (the peace-year array), so there is no new state.
2. **Late pressure** (`sim/eraPressure.ts`, no save change): on Standard, raid pressure grows 3 points a year from year 10, to a ceiling of 1.2. It multiplies the existing `raidPressure` used by the random visits; the wave clock keeps its schedule. Cozy and Hardcore are unchanged.

## Not done

* The wipes and the stalled stage. The expert bot is the likely limit here; it needs a play session, not a harness.
* Born-here children (the Founded blocker): courtship exists in `lineage.ts`; whether the rate is too low for a small household needs its own sweep.
* Fresh numbers after the change: the 20-year sweep takes more than an hour per game on a shared box.
