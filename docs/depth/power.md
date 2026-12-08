# Depth: power, tools and repair

Owner direction (2026-12-07): hard but learnable. Every failure here gives a warning first, a skilled hand changes the outcome, and nothing is silent.

## What exists (do not duplicate)
- `sim/utilities.ts`: auto-wired power networks, solar (seasonal `sunHours`, fog, slope), battery with fade and cold, county grid, generator with fuel burn (`FUEL_L_PER_KWH`, `genTune`), micro-hydro and wind with wear (`renewables.ts`), EMP-fried spares, pump faults (`faultFactor`), `powerReport.ts` yesterday readout.
- `sim/tools.ts`: tool condition, sharpness, repair (hardware or parts, each repair weakens), improvised crude tools, workshop and forge bonuses, `runGates.ts` soft gates.
- `sim/shelf.ts`: gas goes stale in 6 months (2 years stabilized). Fuel use in `vehicles.ts`.
- `sim/skills.ts`: practice raises Mechanics and Electrical.

## What is missing
1. A generator never wears: it runs forever on a can of gas. 2. A player cannot see, before winter, whether the panels and batteries will carry the load. 3. A tool repair is the same for a novice and a master, and a tool gives out with no warning. 4. Stale gas does nothing except shrink.

## Mechanics added (Standard difficulty; Cozy and Hardcore unchanged: no wear, warnings or seizures there)
1. **Generator service interval** (`sim/powerCare.ts`, `utilities.gen`). Every run hour adds wear (stale gas counts 1.4x). At 80 hours since service the generator "runs rough, the oil is dark" (warning, one line). Past 140 hours each running day risks a seizure (up to 30 percent a day, scaled by `faultFactor`: a skilled hand cuts it). Service costs 0.1 hardware kit and 2 hours of a mechanic's practice and resets the count. A hand with Electrical or Mechanics 4 or better services it by themself when it falls due, if a kit is on the shelf. Who: the best hand on the place.
2. **Seizure and repair.** A seized generator makes nothing until repaired: 0.5 hardware kit (or the existing Repair button in Projects). Skill 2 or better gets it right; below that the first try can fail (costs the parts, tries again; deterministic per day). Practice raises Mechanics.
3. **Stale gas** feeds (1): gas past its shelf life (`shelf.ts`) wears the generator 1.4x and the warning says so, so the stabilizer bottle has a visible reason.
4. **Energy ledger** (`sim/energyLedger.ts`, rows in the Power section): winter day versus summer day, from panel kW and `sunHours` at the solstices with gray-day haircut, against the last day's load: made, used, the winter gap, battery days of cover, generator fuel days to cover the gap. A one-line verdict ("A winter day runs about N kWh short of what the place uses (covered: batteries ..., fuel on hand ...). More panels, more batteries, or less load before December.") so sizing is learnable before the first December.
5. **Tool repair by skill** (`tools.ts`): (the existing skill-raised repair level stays; no toll change, so the old tests hold) a repair is an hour of mechanic practice. (A tool-mend botch was tried and dropped: an existing forge test mends with Mechanics 0.) A loose-handle warning line when a tool first drops under 25 percent condition, before it gives out.

## Learning, failing gently
Warnings: rough-running line, tool "handle is loose" line, the ledger verdict, manual entries (Power and Tools). Failure costs hardware and a few days of generator, never a person. Autopilot's steward repairs a seized generator with what is on the shelf.

## Limits
Hand level for the generator is the higher of Electrical and Mechanics (4 auto-services, under 2 can botch a repair, odds fall above 3). A retry rolls with a per-generator try counter, so it is not the same dice. All generators share one hour counter and only the first is seized: a place with two sheds is modeled as one plant.

## Not done
Hand crank or bicycle fallback, battery sizing calculator beyond the ledger, fuel tank stock separate from jerry cans.

## Save
v138 adds optional `utilities.gen`; pass-through migration.
