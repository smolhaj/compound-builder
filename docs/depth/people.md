# Depth: people and stories

Hard but learnable: stories spend hours, rest and attention; none of them silently punishes. All hang off ledgers that already exist (losses, psyche, rifts, bonds, skills), so the medicine, food, power and security work needs no edits here.

## What exists
Skills from practice, mentoring (the Mentor duty) and rust (`skills.ts`); strain, trauma, grief and breakdowns (`mind.ts`, `grief.ts`); friends, rivals, mentors (`bonds.ts`); two traits per person (`temperament.ts`); the skill-gaps card and "best for" (`peopleDepth.ts`); voices, the chronicle and photos.

## Missing
Everyday quirks; a view of single points of failure in who knows what; any human response to a shaken person; anything that marks a death after the first weeks; any way a quarrel gets resolved besides waiting it out.

## Added (module `sim/hearth.ts` and `sim/habits.ts`, save v138, optional `hearth` state)
| Mechanic | Skill / time / stock | How the player learns it | Gentle failure | Numbers |
|---|---|---|---|---|
| Habits (tinkerer, bookworm, storyteller, likes quiet) | Learning speed and mood only | Italic chip under the name, tooltip | A habit never lowers anything but a loner's mood in a crowd (1.5 points at 8+ at home) | tinkerer x1.25 mechanics and electrical; bookworm x1.2 with books; storyteller +1 mood to the others (cap 1.5); quiet +1.5 with 3+ leisure hours |
| Who knows what | A sole hand at level 3+ in eight key skills; the Mentor duty leans toward it | Log line when that hand is laid up or past 60, once per 90 days; manual | A warning only; the mentor duty fixes it with hours already spent | `knowledgeRows`, `soleHandSkills` |
| Sitting up | The sitter loses sleep (fatigue +5), 3 nights running at most, never while strained 60+ / tired 65+ / breaking | Log line the first night, chronicle line the night after a fight | If nobody is rested and close, nothing happens (the existing recovery runs as before) | patient trauma -1.2 and strain -3 a night extra; pair warmth +1.5 |
| Anniversaries | A quiet day for those who were close | Log line; an unmourned death points at holding a gathering | Strain +4 once (+1 if a funeral was held) | once a year per loss |
| Table talk | A good talker (leadership + bargaining 4+) spends the evening: 3 hours of rest each for the three | Log line either way; with nobody able, the log says what skill would help | Nothing is punished; the quarrel runs its course | strife -30, warmth +4, rift ends tomorrow; talker gains bargaining and leadership practice |

## Not built
A household-meeting card (it would need new card plumbing in the felt layer; the talk is automatic and the cost is in hours), an explicit "teach this skill to that person" order, and a Family drawer table of the knowledge map (the log lines carry it).
