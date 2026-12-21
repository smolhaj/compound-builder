# Terrain hazards by region

Design note (2026-12-08). Standard difficulty only. Cozy and Hardcore replay exactly as on main (the module returns before it touches state or a random stream).

## Why

Siting already refuses the worst spots (flood plain, foot of a cliff, lip of a drop: `sim/siting.ts`). Everything between "refused" and "safe" is still a free choice. This adds the slow ground hazards that make that middle band matter, where a pad sits and what the region does to it. They are not disasters and never end a run: each one hurts one building at a time, one construction stage at a time, and every one can be read, priced and bought down before it happens.

## The seven hazards

| Hazard | Where (region and lot kind) | What reads it | Event |
|---|---|---|---|
| Landslide / slump | wet regions (pnw, appalachia, new_england) and steep, wet lots (hillside, bluff, canyon mouth, bowl); a pad under a cut or on a lip | pad slope, a slope climbing above it, a drop beside it | thaw (days 60-150) or a rain storm; 2 days of creep warning |
| Rockfall | under a scarp or cliff face, in the band just outside the hard setback | cliff foot distance and face height (`siting.readout`) | freeze-thaw weeks; a day of rattling stones first |
| Avalanche | high mountain_west and pnw lots, with a steep open start zone above a flatter runout | the highest steep stretch within 14 units uphill, the altitude | deep snow (Dec-Mar, much likelier just after a blizzard); the avalanche bulletin the day before |
| Ice jam and bank shift | cold regions, creeks, bends and benches | height over and distance from the creek | spring breakup (days 60-110); a day's warning of ice piling at the bend |
| Canyon flash flood | gorge and canyon-mouth lots, monsoon and storm regions | low ground in a narrow creek corridor | summer storms; the creek goes brown and rises the same day |
| Earthquake | fault regions (pnw, mountain_west, ozarks, desert, and a little in the east) | what the building is made of, the ground under it, a tall retaining wall | any day, rare; a foreshock gives 2 days' notice a third of the time |
| Sinkhole / karst | limestone regions (ozarks, hill_country, appalachia) | a per-place karst index and a closed depression near the pad | rain after the thaw; a pond drains or a dimple opens days before |

Each hazard is `events per year` (region and lot-kind table) times `chance a given building is hit when it happens` (geometry, material, mitigations). The product is the **yearly chance** the readout shows. Bands: under 1 percent not shown, 1 to 3 low, 3 to 7 moderate, 7 and up high.

Events are rolled from a seeded stream of their own (`seed`, day, hazard), so nothing else's dice move.

## Readable before building

- Listing card: a "Ground hazards" row per hazard the lot can have, with the share of buildable flat ground in each band.
- Terrain overlay, new **Hazards** mode: the ground tinted amber or red where a hazard reaches, a ring on each building by its worst band, and a note naming the worst building's worst hazard and its price to fix.
- Placement readout (build mode): one plain line for the spot under the cursor ("Landslide risk: high, about 1 year in 9. A shored slope and drainage cut it to 1 in 40.").
- Defense tab, "The ground and the tunnels": per-building risk lines and the works buttons.

## Priced mitigations

| Work | Cuts | Price (a home; outbuildings half) |
|---|---|---|
| Existing: standing retaining wall (x0.3) and drainage channel (x0.6) | slump | already in the foundation and Projects |
| Slope shoring (soldier piles, lagging) | slump x0.25 | $9,000 |
| Catch ditch and rock fence | rockfall x0.2 | $6,500 |
| Avalanche splitting wedge | avalanche x0.25 | $12,000 |
| Bank riprap | ice jam x0.25 | $5,000 |
| Check dam and culvert | canyon flood x0.3 | $7,500 |
| Foundation bolts and shear panels | quake x0.4, and a tall wall survives | $4,500 |
| Geotechnical survey and grout | sinkhole x0.15 | $8,000 |
| Moving the pad | any | the readout shows it live |
| Ground rider on the insurance | pays 70 percent of materials | 35 percent of the yearly premium, monthly |

Plain homeowner's insurance does not cover earth movement; the rider does. Works need a working contractor (banks and deliveries up), so they are a peacetime choice.

## State

`GameState.hazards?` (optional): the works bought, pending warnings, the rider, the last event day per hazard, a short event log. Save 139 with a pass-through migration (nothing to back-fill; absent means none).

## Not done here / honest limits

- Lots exist only in mountain_west, appalachia, pnw and north_woods, so lot geometry drives slump, rockfall, avalanche, ice jam and canyon flood there; the other regions get quake and sinkhole (region level, no lot geometry) only.
- The new lot kinds from the lots-2 draft (canyon mouth, alpine bowl, river bend, lake cove) are weighted by name in the tables (a test checks every name is a real lot kind and that the four get hazard rows).
- Effects are numbers and log lines, a map tint and rings; a slump scar and fallen rock props are not drawn.
