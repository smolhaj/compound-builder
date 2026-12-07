# Town watch: what the road says about the town (design note)

Area: town and road life. Nothing new is simulated. The town's condition is a pure read of the existing outside-world tracks
(`DisasterState.tracks`: stores, fuel, law, medical, grid, banks, phone) and the disaster kind. `sim/townWatch.ts` turns them into
plain sightings: shelves, pumps, patrol and checkpoints, clinic, lights, bank lines, burned places.

Hard but learnable (Standard only; Cozy shows it always, Hardcore needs a fresh sighting):
- The family only learns of the town from what reaches the place. A sighting is fresh for three days after a passer-by was seen, a
  trade at the line, or a watcher on duty. With no one watching the road, the panel says so and shows nothing. Learnable: put a watch up.
- Once a day, if the town's picture changed band since yesterday and a sighting is fresh, one log line is written ("Word from town").
  The check is pure (compares the picture at day t and t-1), so there is no new saved state and no save bump.

Read only: it changes no odds, prices or encounters. The depth-trade PR (#599, `tradeDepth.ts`, `tradeShocks.ts`, `TradeLedger.tsx`)
owns prices, rumors and specialists; this module touches none of its files (only `engine.ts` one line next to roadDay, `RoadPanel.tsx`).
