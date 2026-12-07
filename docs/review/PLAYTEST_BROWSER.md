# Browser playtest bot (2026-12-07)

`scripts/playQa.browser.mjs` plays the real game in a real browser (Chromium, software GL, 1280x800, `?lowrender`) like a new player, by clicks only:
title, the three charter steps, the first-day guide, the Get operational card, the starter compound, placing buildings through the Build drawer with the pointer
(arm a card, move over the ground, click), the Shop, every bottom-bar drawer and its page chips, the Field Guide on **I**, the speed buttons and Space, then the first
week, month and first winter with every decision card answered through its own buttons. At each step it saves a frame, the console errors since the last step, the
integrity log (`window.__cb.qa.integrity`), the heap, a DOM audit (clipped text, overlapping text, text off the window, something covering the middle of the view, NaN or
`undefined` in the text) and the visible text and buttons to `steps.jsonl` and `findings.json`.

    flock /tmp/cb.lock node scripts/playQa.mjs browser /tmp/claude-0/playtest/run1 5972
    BOT_LAST=drawers|week|month   stop early;  BOT_REGION=<region name>

Runs and frames (all under `/tmp/claude-0/playtest/`; every frame named below was opened and read):

| Run | What | Frames |
|---|---|---|
| `run1/` | Full run to Jan 12 of year 1 (day 275), 66 frames, Mountain West, Standard, the bot never stocks food or lays the water pipe | `run1/NN-*.png` |
| `run2/` | Same, to day 31, with the harness fixes (bar-scoped buttons, mouse parked on the map) | `run2/*.png` |
| `run3/` | Drawers only, with the visible-only selectors | `run3/*.png` |

**Result in one line:** no crash, no stall, no dead end, no integrity entries at any step, the clock moves in real time, the family of 4 grew to 7 and all were alive
at the first winter, and the heap stayed at 131 MB from day 0 to day 275 (no standing growth). One console warning on the first frame. The defects below are small.

What worked, checked by eye: title (`run1/01-01-title.png`), charter (`run1/02`-`04`), day 0 (`run1/05-05-day0.png`), the starter proposal with its yellow fence
(`run1/07-08-starter-proposal.png`), staked pieces (`run1/08-09-placed.png`), a refusal that says why ("Too steep, find flatter ground", `run1/09`-`10-armed-shed.png`),
Projects with work left and what each piece waits for (`run1/11-11-after-place-shed.png`), the Shop (`run1/16-16-shop.png`), Family, Supplies, Land, Defense, Board
(`run1/18`, `20`, `run2/30`, `32`, `42`), the Field Guide (`run1/38-19-field-guide.png`), kin decision cards that sit over the map and offer two clear answers
(`run1/55-gate-1-day53-kin.png`, `run1/60-gate-2-prompt.png`), an eye-level frame with people for scale (`run1/50-31-week-board-open.png`, `run1/66-33-first-winter-eye.png`)
and an aerial first-winter frame with the walled yard (`run1/65-33-first-winter-above.png`).

## Ranked defects

| # | Sev | Defect | Steps to reproduce | Frame | Status |
|---|---|---|---|---|---|
| 1 | S3 | Console warning on the first frame of every new game: `WebGL: INVALID_VALUE: texSubImage2D: no pixels` (a texture upload from an empty source; harmless on screen, but it is the only console noise in 275 days) | New game, Buy it and start | `run1/05-05-day0.png` | Follow-up (engine/world, not the UI layer): find the DataTexture or canvas texture uploaded before it is drawn |
| 2 | S3 | The Food and Water chips stay amber ("1 day", "0 days") for 50 to 150 days while nobody is hungry and health is 100 (groceries come from town, the pump works). The chip, the card ("Only 1 day of food put by") and the pantry ("Groceries from town, like everyone else") tell three different stories, so a new player cannot tell whether the family is in danger | New game, Place all, run 1x for a month without stocking food | `run1/53-32-month1-above.png`, `run1/50-31-week-board-open.png` | Follow-up for the food and power owners (sim wording and thresholds); not touched here |
| 3 | S3 | Family drawer note is jargon: "Nobody has medicine 3 (best 0): fevers, wounds and births go worse." (and "Nobody is a good gardener yet (best 0)", "Nobody can service the pump, the engines"). "medicine 3 (best 0)" reads as a typo | Family > People, day 0 | `run1/18-18-drawer-Family.png` | Follow-up for the medicine owner (sim text) |
| 4 | S4 | Land drawer, "Cover against quake, flood and ash": the retrofit rows began with a lowercase building name ("timber cabin: bolt the sill") next to capitalized rows | Land drawer on day 0 | `run2/30-18-drawer-Land.png` | **Fixed** (`ui/PhysicalPanel.tsx`) |
| 5 | S4 | Esc in the Field Guide or Build search box needs three presses to leave (clear the text, blur, close). It is consistent between the two, but a new player who typed a search and pressed Esc twice sees the guide still open | I, type a word, Esc, Esc | `run1/38`-`40` | Left as is (deliberate, consistent); noted |
| 6 | S4 | Charter step 3 at 1280x800: "How it plays" (Surprise, Scenario, God Mode) is under the fold, with the "Scroll for more" hint drawn over the first row; the money box already fills the screen | Charter step 3 | `run1/04-04-wiz-family.png` | Follow-up (layout) |
| 7 | S4 | A placement refusal is shown twice (in the left card and at the cursor), and the left card shows an empty first row above the text | Build > shed, arm, hover steep ground | `run1/10-10-armed-shed.png` | Follow-up (cosmetic) |
| 8 | S4 | "Suggested 0" chip in the Build drawer appears with nothing under it (after Place all the suggestions are used up); "Suggested 1" before | Build drawer after Place all | `run1/08-09-placed.png` | Follow-up (hide an empty chip) |

Not defects (the bot's own limits, found and fixed in the bot): a hover card stays open when the pointer rests on a top-bar chip; the bar's Defense button and the
Build drawer's Defense chip share a name; both drawer hosts exist in the DOM (hidden), so a bare `drawer-close` count is always above zero; inline text that wraps
over two lines looks like an overlap to a box test; text scrolled out of a scrolling drawer is not "off the window". Space did not pause while the Field Guide's
search had focus, which is the right behavior (typing guard).

## Honest limits

- Software GL, `?lowrender`: frames are drawn on request, so animation and frame time were not judged. The clock check ran the real tick loop (t 0.011 to 0.145 days in 8 s at 1x).
- One region (Mountain West), Standard, one family, three seeds. No raid or disaster fell in the first 275 days of any run (a drought was set for year 2); the cutscene and
  aftermath paths were not exercised here (see `playQa.raid*.mjs`).
- The bot never lays the water pipe or stocks food on purpose, which is why the amber chips stayed on; a better player would clear them.
