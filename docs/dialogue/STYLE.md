# Dialogue and narration style

Owner rule: what people say and what the game narrates in raids, cutscenes, aftermath, parleys, scouts, disasters and the felt layer must be natural. Not clunky, not cliche.

## Narration (captions, log lines, card text)
- Brief and factual. One or two short sentences. Say what a camera would show or a neighbor would report: who, how many, where, what they hold.
- One tense per scene. Captions are present tense; the log and recaps are past tense.
- Concrete over atmospheric. A number, a name, a thing in hand ("two men in the ditch, one with binoculars") beats a mood ("a chill settles over the yard").
- No adjectives doing the work of the scene: no eerie, ominous, deafening, haunting, grim, sinister, deathly.
- No movie-trailer cliches: "into the dark", "out of the dark", "the calm before the storm", "a long moment", "your own heart", "very still", "the dark gets very quiet", "in good order", "what they came for".
- Do not tell the player what the picture already shows. A caption adds the fact the picture cannot: a count, a name, a reason, a time.
- Do not explain the point. "They are not here to fight; they are here to learn" tells the player the meaning of the scene. Show the act instead.
- Silence and understatement are fine. A scene can end on a fact.

## Speech
- Ordinary people under stress talk in short, practical, sometimes broken sentences. They use names, numbers and things in hand. They do not narrate or announce the obvious ("Fire! Something's on fire!" becomes "Barn's going. Buckets.").
- A line is a thing a person would say to the person next to them, not to the audience.
- Each voice stays distinct but restrained:
  - Family and neighbors: by their traits (a veteran is clipped, an untrained adult is plain and frightened, a child says few words, an elder prays or goes quiet).
  - Raiders: by crew temper and style (a disciplined crew is terse and uses first names or numbers; a crowd is loud and vague; families plead; opportunists are casual and quick).
  - Guards: professional, short.
- Not every line is a quip. Humor only when that character would, and then dry and rare.
- Profanity (owner decision, 2026-12-08): real swearing is allowed. Stressed adults swear the way people do, but sparingly and varied: not every line, not the same word in every line of a pool (`dialogueLint.test.ts` caps strong swearing at half of any pool of five or more, curse and taunt moments aside). Match the speaker: never a child, rarely a kind or devout person, an elder prays or goes blunt, a disciplined crew swears coldly and seldom. Words stay written in full, never masked (DECISIONS 2026-11-19).
- No stock phrases from films: "I had a good run", "it's quiet, too quiet", "we're not so different", "you'll pay for this", "this ends now", "over my dead body".
- No clipped over-repetition ("Not again. Not again.") unless the repeat is the point (a last word, a stunned mind). At most one repeated pair per pool.

## Facts
- Text must not contradict the scene: counts, who is speaking, where, day or night, armed or not.
- Lines that name a count or a person take it from the scene (`{n}`, `{item}`), never from a fixed string.
- A line that fits only a context (a dog, a wire, a truck) stays in that context's pool.

## Variety
- The same event never reads the same twice in one game. Pools are at least three lines where the event can repeat, and the picker (`LineDirector`, `sceneCaption`) already refuses a line used earlier in the scene.
- No line repeats within a scene (tested), and no line appears twice in a pool.

## Spelling
- US spelling and U.S. units. Contractions in speech (`contract()` handles the common ones).

## Selection must not touch the sim
- Wording is chosen with a seeded generator that belongs to the text (`LineDirector`, `mulberry32(seed * k)` inside the caption functions), never the sim's random stream. In `battle.ts` the `pick(...)` pools draw the same number of random values whatever their length, and the pass keeps the length of every `battle.ts` pool. Caption pools in `siege.ts` and `raiderKinds.ts` did grow (to at least three lines); they are chosen by text-only generators that never touch the sim, so growing them cannot move an outcome. `src/sim/dialogueDeterminism.test.ts` proves it: ten planned fights are hashed whole with every string blanked, and two stepped games are hashed on a few numeric fields (see the test header), against values recorded on the code before this pass.

## Checks
- `src/sim/dialogueLint.test.ts` holds the banned-phrase list (cliches, purple adjectives, announcements), a cap on swearing per pool and fails when a pool line, caption, story line or last word contains one, when a pool repeats a line, or when a staged scene repeats a spoken line.
- `docs/dialogue/AUDIT.md` lists each line changed (id, before, problem, after).
