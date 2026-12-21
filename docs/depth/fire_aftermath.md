# Fire aftermath (wildfire and house fire; Standard only)

## Before
A wildfire front that burned a building paid the insurer's check the same morning (`insuranceClaim`, and only while a home still stood, because the premium reads finished homes). Nothing followed: no list, no papers, no neighbors, no smoke, no scar. A raid fire burned buildings and paid nothing.

## After (`sim/fireAftermath.ts`, cards in `physicalFelt.ts`, no save bump: state is `disaster.fx.aftermath`)
A chain of cards over the weeks after the fire (days since the burn):
- **Smoke and ash** (0 to 3): masks and a filtered box fan ($40 + $12 a person; free with a HEPA set), wet cloths (4 hours), or nothing. Daily cough risk 6 percent a person (3 percent after day 7, double for children) for 14 days; masks x0.2 (a worn N95 filters about 95 percent), cloth x0.5.
- **What burned** (any time to day 60): walk the ground and list it (5 hours: full value) or a rough list (70 percent).
- **File the claim**: yourself (45 days, 4 hours; 80 percent if the papers burned) or a public adjuster (30 days, takes 10 percent, 95 percent if the papers burned). Loss-of-use pays $60 a day for 60 days when the house is gone. Unfiled by day 60 the claim lapses. Papers survive only if a fire-rated safe (`gun_safe`) or a finished underground room (root cellar, bunker) exists when the house burns. No policy in force: no claim, said plainly.
- **The neighbors came by** (2 to 12, a neighbor with disposition 55 or more and no grudge): accept (24 hours of work per household on the burned house, food, you owe them $100 in the favor ledger), accept and pay $150 each, or decline.
- **Someone is circling the salvage** (2 to 12, a neighbor with disposition under 35 or a debt grudge): watch (12 hours), chain it ($90, takes less than half as much), or leave it (12 percent of lumber, hardware and roofing per hostile household by day 13, up to 50 percent; double if the family rents in town).
- **Where do we live** (house lost, 1 to 14): barn and shop (free, morale down 4, a chill 12 percent a person, double in winter), a framing crew now (12 percent of the house's materials, at least $1,500, 80 hours of work through the existing project; the rest is the ordinary build project), or rent in town for two months ($1,500 a month, thieves double).
- **Burn scar** (wildfire only): slump-event frequency x3 falling to x1 over 730 days (USGS: debris-flow risk peaks in the first rainy seasons and fades over about two years); the existing "burn scar above the creek" card's mulch cuts the excess to 35 percent, check dams to 65 percent. The Defense-tab hazard lines show it. It applies only where the region and lot already have a slump risk.
- **Charred ground**: each burned building adds the existing burn-scar damage job (a smoldering patch, 8 hours to clear) that raid fires already use; the wildfire's scorched look is the existing ruined-world look.

## Not done
True relocation (leave the land, buy another) needs a land-sale mechanic the GDS does not cover; "rent in town" is the stand-in. Raised as an owner question in the PR.
