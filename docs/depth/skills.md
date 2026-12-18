# Depth: skills, school and apprenticeships

Hard but learnable: every rule spends hours or needs a person, and says so in the Family drawer. Standard difficulty only; Cozy and Hardcore play as before.

## What exists
Skills from practice (100 h from level 0 to 1, x1.45 a level), rust after eight months idle, the Mentor duty (`skills.ts`), ten courses with teacher, book or online (`courses.ts`), the Teach duty that gives school kids a random skill a day (`daily.ts`), the Schoolroom building (a peace-year project tick, no effect on lessons).

## Missing
School had no record: a child could miss years of lessons and nothing showed. The schoolroom did nothing for lessons. A bad teacher taught as well as a good one. Mentoring was automatic and unnamed: no one was anyone's apprentice and a trade had no end. Nothing separated a master with no one to learn from from a master with books and a rival. The Family drawer showed levels but not what is being learned, how fast, or why.

## Added (`sim/schooling.ts`, save v146, optional `learning.school` and `learning.trades`)
| Mechanic | Skill / time / stock | How the player learns it | Gentle failure | Numbers |
|---|---|---|---|---|
| Schooling record | Teach-duty hours; the teacher's skill; the schoolroom; books | Family drawer, "School and learning": grade against age, "behind N years" | A child behind is only a note and a lower reading bonus; catch-up lessons run at 1.25x | one grade = 540 lesson hours; expected grade = age - 5 (max 12); teacher below level 2 gives x0.7, a schoolroom x1.3, books x1.15 |
| Little schooling learns slower | Past schooling | Shown in the learning rate line | none | up to 10% slower with no schooling; adults count as schooled |
| Apprenticeship | A master (level 4+, two levels ahead) gives the Mentor hours; a pupil 12 to 30 | "Take an apprentice" button, a progress line, a journeyman note in the log and the family card | Ending it is free; no pay and no hours are lost but the ones spent | up to 2 apprentices a master, one per pupil; the mentor duty picks the trade first; teaching x1.15; 600 mentored hours and level 4 make a journeyman; a journeyman's skill never rusts below 4 |
| Self-taught ceiling (Standard only) | A level 5+ hand with no book, nobody better and no course | Reading line "no one to learn from": the tooltip says what unlocks it | slower, never stopped | x0.7 on practice gains past level 5 |
| Learning readout | none | Per person: skills practiced in the last two weeks, hours to the next level, the rate and its parts | read-only | `learningRows` |

## Not built
Pay for apprentices, neighbor children at the schoolroom (a peace-project perk covers it), exams or grades beyond a number, a scholarship.

## Review follow-ups
Apprenticeship start, the trade boost and the journeyman floor are Standard only. The self-taught check reads a per-day cache of the best hand per skill (no scan per practice call). `schoolCore.ts` holds shared constants and reads so `skills.ts` and `schooling.ts` do not import each other. A child with no parents on the sheet who appears after the first school day starts 0 to 3 years behind (seeded by id); family kids start on pace. The migration is one pass-through step.
