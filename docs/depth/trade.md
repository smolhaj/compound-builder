# Depth: neighbors, trade and markets

Branch `claude/depth-trade`. Standard difficulty only: Cozy and Hardcore read none of this (every entry point returns early), so their runs are byte-identical to main.

## What exists
`barter.ts` (barterPrices, trade), `barterSeason.ts` (calendar swings), `neighborTrade.ts` (weekly swap), `neighborLedger.ts` (favors and debts), `neighborGrudge.ts`, `tradeChains.ts` (recipes, quotes, standing orders, buy), `market.ts` (the post-collapse crossroads market with its own trip, robbery and reputation), `deliveryTrips.ts` (fetch hours). Prices already move with the calendar and the collapse tracks. Nothing moves them after a specific event, nothing tells the player a change is coming, a neighbor's skill is never offered for hire, and the player has no one page of who trusts them.

I did not add a market day or trip: `market.ts` already has them. This note extends it instead.

## What I add (5 mechanics, `sim/tradeShocks.ts`, `sim/tradeDepth.ts`)
1. **Price shocks.** An event starts a dated shock on a few goods: a raid (ammo x1.30, meds x1.20, 30 days), a storm when it ends (blizzard or ice storm: firewood x1.30, fuel x1.20; flood: hygiene x1.25, staples x1.15; hail, heat wave, derecho: fresh x1.25, canned x1.12; tornado, windstorm, fire: lumber x1.25), an epidemic (meds x1.35, hygiene x1.15). A shock begins 4 to 8 days after the event (the lead; news of it goes round in the first day or two), then fades to 40% of its size over 30 to 45 days. One shock per good (the largest wins). Shocks multiply `barterPrices` and the chain `quote` (and show in the quote's "why").
2. **Rumors that can be wrong.** About every 9 days a neighbor on speaking terms passes on word that a good will go dear. If a shock is coming it is usually that one (the lead time is the reward: stock up first). Each source tells the truth with a chance by kind (prepper with a radio .85, widow .78, old farmer .75, rancher .70, young family .60, loner .50) plus a little for your standing and their warmth. A wrong rumor is a good with nothing moving it, or the wrong direction. Each rumor is checked against the event's real price a week or two on, and the source's record (right of told) is kept. The player learns whom to believe by the record on the card; the manual says so.
3. **Standing.** A derived 0 to 100 score (no stored field): the mean disposition of the households at home, plus favors owed to you less what you owe, less a penalty per hostile household. Tiers: Strangers (under 30), Known (30), Trusted (60), Kin (80). It opens specialists (Known) and lifts rumor accuracy.
4. **Specialists you can hire.** Each household kind has a trade: the retired nurse (medicine), the old farmer (gardening), the mechanic loner (mechanics), the rancher (hunting), the radio prepper (radio). Two services, once per household each 14 days, needing Known standing and disposition 20 or more:
   - **Lesson**: the least skilled capable person present spends 4 hours (taken from the work hours like a trip, `errand.owed`) and practices that skill at quality 1.6. Costs $90 in goods or cash, or favors they owe you.
   - **Mending** (mechanic only): mends the worst broken or worn tool to 0.85 (a broken one comes back at 0.70 and its best condition drops 0.05) and puts an edge on every dull blade. $60.
5. **Trade ledger card** (Outside, Neighbors): standing and tier, prices moving now with days left, the rumors with each source's record, who can be hired for what, and tallies.

## Learning, failing gently
Nothing is hidden for good: a price that moves says why in its hover. A wrong rumor costs only what you bought on it. Services refuse with a reason. Nothing here kills or removes stock without a choice.

## Numbers
All are proposals in the module headers. No rng draw is made: choices come from `hash01(id, seed)`, so seeded runs stay deterministic. Save 138 (optional `tradeDepth`).
