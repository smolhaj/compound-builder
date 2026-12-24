# Voice pass 130: game feel and clarity (strings only)

Goal: cards, log lines, goals, tooltips and the Field Guide read in one voice (plain US English, short, concrete), say what happens, and never leave a dead end. No rule, balance or save change.

Method: a seeded bot plays three Standard grid-down games for 700 days and every log line is collected and sorted by shape (a throwaway vitest, not committed); the card, goal and manual tables are scanned for patterns the text lint does not cover.

What the pass looks for:
- Agreement: a household label is plural ("the Ortizes"), so its verb is plural.
- Raw ids and article slips: a kind id is never a word ("a outhouse", "the well hand"); lines go through `sentenceName`.
- British idiom the spelling lint cannot see ("word gets round", "turned round", "came round").
- Stacked or missing punctuation ("edge of the edge of", "Goal done: Done.", "says A truck").
- Dead ends: an empty list says what makes it fill.
- Mixed apostrophes (curly and straight) in player text: straight everywhere.
