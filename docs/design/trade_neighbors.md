# Trade and neighbors: survey and additions (2026-11-30)

GDS anchors: section 5.5 (neighbors remember peacetime; mutual aid, trade, militia), 10.5 (barter values for ammo, fuel, meds, salt and alcohol; a market day; a mutual-aid pact with a shared watch and a shared harvest), 10.10 (every good has a barter value that moves with local scarcity; traders and neighbors haggle, the negotiator matters), 4 (neighbors: 4 to 6 named households with disposition, skills, radio net, trades and mutual aid).

## What is already there

- **Named households** (`sim/encounters.ts`, `sim/neighborLife.ts`): 4 to 6 per seed, kind, skill, radio, disposition (-100..100), their own lives (age, sickness, fire, raids, refugees), gossip with a lag, a co-op or militia, a mutual-defense pact, callouts, a work day every two weeks, the road watch (`sim/watch.ts`), shared harvest (`sim/sharedHarvest.ts`).
- **Barter** (`sim/barter.ts`): prices scaled by the supply tracks (stores, fuel, medical, law, deliveries, grid), drift over the first half year, `trade()` with a markup that shrinks with disposition, labor owed, `mutualAidDay` (they help 3 % of days, ask 2 %).
- **Market** (`sim/market.ts`, `tradeGoods.ts`): Saturday crossroads market after the collapse, stalls, haggle, market reputation, followed-home heat. **Road trade** (`sim/roadPassers.ts`): priced swaps at the line, roadblock and checkpoint (`roadPost.ts`). **Black market** (`blackMarket.ts`), tool trade (`toolTrade.ts`), kin, orphans, bonds (household, not neighbors), fortress reputation.

## Gaps

1. `trade()` (the named-household swap) has **no UI and no limit**: a player cannot actually deal with a named neighbor, and if exposed it would farm disposition (+2 a deal).
2. Favors are one global pool (`laborOwed`) and a disposition number. Nobody remembers *who* owes *whom*, so there is no credit to call in and no debt to feel.
3. Prices follow supply tracks but not the **calendar**: a case of canned food costs the same in the hungry gap as at harvest (GDS 10.10 says scarcity, and local scarcity is seasonal).
4. Mutual aid is a trickle of random events. There is no neighborly **response to a crisis**: a raid that hurts the family, or a neighbor's barn burning, brings nobody.
5. Neighbors talk about you only through refusals (-3 to every household); good dealing does not spread.

## Additions (five small modules, all pure, seeded and tested)

1. **Seasonal scarcity** (`sim/barterSeason.ts`): a bounded multiplier (0.85 to 1.25) on stock goods from the region's own garden and harvest windows and the winter: food cheap at harvest and dear in the hungry gap, seed dear before planting, firewood and fuel dear in winter. Applied inside `barterPrices`, so the market, the road and the neighbors all see it.
2. **Household ledger** (`sim/neighborLedger.ts`, optional `GameState.ledger`): per household, credit in dollars-equivalent (positive: they owe the family). Written by trades (a generous deal is a favor), by mutual aid both ways and by relief. **Call in a favor** (a work party, or canned food when the table is thin; 14-day cooldown) and **Repay** (goods at barter value). Unpaid debts over 60 days cool the household slowly (never below 10); credits and debts fade by half in about a year.
3. **Swap days** (`sim/neighborTrade.ts`): each household has a standing weekly offer from its kind (what it has to spare) and the season (what it lacks), priced at barter value with the usual markup. One swap per household per week, so trading is a rhythm, not a disposition farm. Surfaced in the Neighbors panel.
4. **Relief and barn raising** (`sim/neighborRelief.ts`): after a raid that hurt the family (tracked by the held and lost counters) pact members and friends within 8 miles bring food and hands the next day (the family then owes half its value). When a household in the pact or on good terms loses its farm to fire, the family sends food and a day's work if it can spare it (credit, disposition, humanity), and a pact member it fails cools. Only ever adds help: no defensive number changes (monotone).
5. **Word of mouth** (in the ledger's daily step): once a month a household that owes the family a lot warms every other household by 1, and one the family has left in debt for a long time cools them by 1. Good dealing now spreads as refusal already does.

Surfaces: Outside > Neighbors rows (offer, favors, debt, buttons), two Compound Board lines (a debt that is due, a favor that could feed the table), Field Guide section "Neighbors and trade", DECISIONS rows dated 2026-11-30. Save 108 (optional field, pass-through migration).

## Not done, left as open questions

See the PR body: whether a debt should ever turn a neighbor hostile, whether favors should carry between generations, a peacetime swap day (before the hit money works, so barter is off), militia dues.
