# Legacy projects: big works for a finished, wealthy place

Owner-approved 2026-12-29. Code: `src/sim/legacyWorks.ts` (rules), `src/game/buildkit/legacyBuildings.ts` (drawing), `src/ui/LegacyPanel.tsx` (Years > Works).

## What a rich place already has, and what it lacks

| System | What it does with money or years | Why it is not this |
|---|---|---|
| `peaceProjects.ts`, `midGoals.ts`, `elderYears.ts` | 21 goals read off things that stand anyway; each *pays* money or goods | They add cash, they do not take it |
| `richSinks.ts`, `idleCash.ts` | Clinic suite, mast, gate house, a second well, a solar farm, guards; $8k to $70k each, bought once, only before the hit | All power and safety; done by year 3 |
| `moneySinks.ts`, `estate.ts` | Yearly upkeep, comfort tier | A cost, not a goal |
| `landLadder.ts` | Up to five parcels at rising prices | Ends at five; nothing to look at |
| `founded.ts`, `legacyDepth.ts`, `eras.ts` | Points, heirlooms, epilogues | Words and points only |

Between Established (year 12) and Founded (year 20), and after it, nothing costs real money, takes years, or stands on the land as the family's own mark.

## The three works

| | Stone chapel | County library and seed vault | Hilltop observatory |
|---|---|---|---|
| Kit id | `stone_chapel` | `county_library` | `observatory` |
| Size | 30 x 50 ft, a 38 ft bell tower | 40 x 50 ft, a vault in the back | 30 x 50 ft, an 18 ft copper dome |
| Money | $290,000 | $380,000 | $420,000 |
| Family hours | about 900 | about 1,000 | about 850 |
| Shortest time | about 2 years | about 2 1/2 years | about 2 1/4 years |
| Perk | Grief weighs 15% less; a bell heard on the whole place (+4 warning); the table can vote here | Children learn 8% faster; two seasons of heirloom seed kept in stone, refilled every spring | A forecast that needs no radio; +3 warning from the gallery; a night of stars |
| Yearly moment | The bell is rung once for each of the dead and each of the living | The chronicle is read aloud: one line from years ago | The August meteors |

**Why an observatory and not a bridge or a mill dam.** The brief offered a bridge or dam where there is a creek and an observatory where there is none. That makes a fourth building, and half of all places would see only one of the pair. The game also already draws a covered bridge (`waterWorks.ts`), a grain mill with a wheel, a micro-hydro plant and farm ponds: a creek place has its works on the water. An observatory can stand on every place, and nothing like it exists. The bridge is a line in `docs/BACKLOG.md`.

## Rules

1. **Opens** when the place is Established (12 years, self-fed) and the basics are secure: a finished home, a finished water source and 90 days of food, and no disaster in its impact phase. All three difficulties, scored or not (a rich start gets the building and no points). One work goes up at a time.
2. **The player starts it** by placing it from the build menu or the Works page. Neither the caretaker nor the steward starts one, pays for one or answers its questions, and no advice row offers one with a one-tap buy.
3. **Money** is paid stage by stage, by the player's click. A stage can be paid only from spare cash: what is left over the living reserve, the wages of crews already hired and a cushion of $60,000. So it can never take the money the family lives on.
4. **Labor and time.** The masons set the pace: each stage has a least number of days, and stone is not laid in deep winter (November 25 to March 1). The family still works its own hours on each stage, like any building, and a hired crew can do them. Work stops at the share of the stage the days have earned.
5. **Choices.** At the start: stone off the place (20% cheaper on the walls, a third slower, rubble walls) or cut stone by the truck (dressed limestone). Before the last stage: whose names go on the stone (the founders, the ones lost, or everyone who worked), and whether the door is open to the county or kept for the family. Each answer gives something and none takes anything away.
6. **It waits.** With no money the stage waits, forever if need be. In a disaster's impact the masons stay home. When crews cannot be hired at all (banks, law or fuel down) the family goes on alone at half the pace. A fire or a storm can take the roof of a finished work: the walls stand, its perk stops, and the repair needs only materials and hours, never the masons' price again.
7. **Generations.** The work remembers who began it. If that person is dead when it is finished, the chronicle says so and names who finished it.
8. **Monotone.** Every defensive number only goes up, and goes back to exactly what it was if the building is lost.
9. **Seeded and deterministic**: no dice at all.
10. **Lit when it is used.** A work's lamps are on only on the evenings somebody uses it, and then the windows, the colored glass, the door and the light on the step come on together; on an ordinary night all of it is dark (`legacyEvening`). Chapel: Sunday evening 5 to 10, a wedding, a funeral or a service, all night for three nights after a death, and November 1. Library: Tuesday and Thursday evenings, and its January night. Observatory: Friday and Saturday evenings, and August 12. Never in a blackout, in an impact, or with nobody awake at home.
11. **Stone does not burn.** A fire takes nothing from a half-built work but a roof going on. A finished work loses its roof and inside: it stands as a black shell (soot over every opening, charred timbers and slate on the floor, no scaffold) until the first hour of repair, and only then do the scaffold and the lumber come (`game/buildkit/legacyRuin.ts`). The soot goes when it is finished again.

Save v166: optional `GameState.legacy`. Absent means none begun, so old saves need no change.

## Measured

**What each costs** (tested in `legacyWorks.test.ts`, a purse that never runs dry): chapel 806 days (2.2 years) and $290,000 in cut stone, 1,029 days (2.8) and $257,000 in fieldstone; library 931 (2.6) and $380,000, or 1,171 (3.2) and $337,400; observatory 876 (2.4) and $420,000, or 1,098 (3.0) and $384,000. Family hours 914, 1,014 and 850. Materials are bought besides: about $69,000, $88,000 and $65,000.

**Twenty seeded wealthy places over 30 years** (`scripts/legacyLong.test.ts`: finished compound, eight people, $3M, five each of Cozy and Hardcore, ten Standard; one bot in both arms, the works arm adding only the stakes, answers and payments). Seven of the twenty are wiped out before year 12, the same seven in both arms. For the other 13:

| | without the works | with them |
|---|---|---|
| Cash, year 15 (median, mean) | $689k, $864k | $534k, $644k |
| Cash, year 20 | $267k, $472k (12 places) | $199k, $236k (11) |
| Cash, year 30 | $389k, $416k (5) | $106k, $95k (4) |
| Deaths from year 12 to the end | 164 in 183 place-years | 114 in 172 |
| Still standing at year 30 | 5 | 4 |
| Days after year 12 with no visitor, no question and nothing being built | 45% | 16% |
| Works finished | | 11 (8 chapels, 2 libraries, 1 observatory) |

Years 1 to 12 are the same game in both arms: a second check played the first ten years of four of the places (seeds 1, 2, 4 and 8) day by day on the build without this branch and on the one with it, and the whole saved state came out identical. After year 12 the two arms part (another building on the place moves every later die), so one place more or less at year 30 is noise: the place that was lost in the works arm only had staked a chapel and never paid a dollar for it. The works are never paid out of the living reserve, and it holds.
In four of the 13 the banks or the roads never came back after the disaster: the first stake then waits unpaid for good. The What-to-do card does not suggest a work in that state.
