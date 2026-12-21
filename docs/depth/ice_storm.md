# Ice storm and grid-down warning days (Standard only)

Before: an ice storm was warned one day ahead by a news line and nothing could be done; its damage was fixed (a tree on a roof 3 in 10, glass, a face cord of wood a day). A grid-down disaster has 10 to 40 warning days with no choices.

Now (`sim/iceStormPrep.ts`, cards on the Land page beside the flood cards): wood (cut or rush a load), one warm room, the water lines, the generator's fuel, the animals, the neighbor. Each is priced in cash and hours; a gauge states forecast ice (1/4 to 1 in), the night low in degrees F, the burst and loss odds in 100, wood in face cords and fuel in gallons. Answers are read from the saved card records (no new state, no save bump). The expert bot answers them (`FELT_ANSWERS`).

Anchors: NWS warning at 1/4 in of ice, line failures near 1/2 in; Red Cross and IBHS on pipes near 20 F for hours; the game's own fuel burn (0.45 L a kWh, 20 L a can) and storm wood burn; EIA for appliance and household loads (29.6 kWh a day). Assumed and stated in the file header: drain x0.1, tape x0.25 with power, trickle x0.6, closed-off house x1.5, one room half the wood, animal loss 4 in 100 or 1 in 100 bedded, $2,500 for a split line.

Effects: pipes and animals roll at the hit (own seeded stream); the ice inches scale the tree-on-a-roof chance (mean unchanged, 1/2 in is the usual storm); one room halves the storm's wood burn, the stove's burn and the cold exposure while it is on. Cozy and Hardcore are unchanged.
