# Practice runs and the "who can use it" readout

Owner-approved, from docs/research/prepper_tenets_gap.md gaps 3 and 4. Standard difficulty only (Cozy and Hardcore unchanged).

## Why
Preppers say: rehearse the plan, test the gear, and gear without skill is useless. The game teaches failures after the fact (lesson cards) and quick-buy can fill a kit with nobody able to use it.

## Practice runs (`src/sim/drills.ts`)
Five optional drills, run from a compact card in the Projects tab: **fire and shelter-in-place**, **water-out day**, **power-out night**, **gate and watch**, **bug-out bag check**.
- Cost: 1 to 2 hours of each adult at home (a little fatigue, the same lever the fire cleanup uses). No money, no new currency. A drill can be run once a week at most per kind, never while nobody is home.
- It resolves at once. It reads the state and reveals **findings**: concrete gaps (a missing good, nobody trained to use it, a pump with no power, a dead or untested battery or generator, a drifted-shut road, no bag for someone, nobody who has drilled the alarm). Findings are re-derived from the live state, so one that is fixed drops off the list by itself ("open findings" = found at the last run and still true).
- Benefit, small and bounded: a **confidence edge** per drill (1.0 when the run found nothing, 0.5 when it found gaps), fading about 1.5 percent a day (half gone in about 46 days). The summed edge is a household morale term capped at +2. The gate drill also adds readiness at the alarm (the existing Drill duty's `ready`). The power drill gives the best electrical or mechanical hand an hour of practice.
- A power drill also marks the generator as tested (clears the "never started under load" finding).
- Suggestions: with the autopilot on (caretaker or steward) it may log one line suggesting the drill with the most open gaps, at most once a season, never one run in the last 90 days. No popup, no card.
- Nothing hard-fails. Declining costs nothing.

## Readiness readout
`untrainedGoods(s)` lists things the place owns that no adult present can run (skill under 2): medical goods with no medic, a ham rig or radio mast with no operator, a generator with no mechanic or electrician, solar and batteries with no electrical hand, guns with nobody who can shoot, a garden or animals with nobody trained. It shows as one line beside the Get operational strip ("Owned, nobody trained: ...") and in the card, each with the fix (a course, a book, a hire). The operational tick marks are unchanged; this line keeps a bought kit from reading as fully ready.

## Save
Optional `GameState.dryRuns` (`last`, `edge`, `asked`, `tested`). Absent means none. Version step is a pass-through.

## Owner decisions taken (safest default)
- Standard only; weekly cooldown per drill; morale cap +2; readout is a note, not a gate on the checklist ticks; no change to quick-buy behavior beyond the readout line.
