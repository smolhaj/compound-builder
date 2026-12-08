# Weather and season effects on daily choices (depth note, 2026-12-07)

## What exists
- View only: `engine/world/weather`, season renderers, `sim/fog.ts` (a pure fog and overcast day, with an evening forecast line).
- Storms (`sim/weatherThreats.ts`): eleven severe kinds by region and season, a warning a day ahead for most, damage rolls, blizzard and ice snow-in, the heat wave (water and elders), hail, flood, lightning fire. `sim/forecastLoss.ts` shortens warnings after a satellite loss.
- Climate (`sim/climate.ts`): median last and first frost per region, moved by altitude and cold pockets; `sim/microclimate.ts` wind and pocket effects; `sim/slowClimate.ts` heat and ice-age disasters (outdoor work share by wet-bulb, only in those disasters).
- `sim/upkeep.weatherDelay`: snow on the drive and a mud-season weight limit, for heavy loads only. `sim/crops.sowWindow`: sowing starts 14 days before the median last frost, on that day, every year.

## What is missing
There is no ordinary day of weather. Nothing is a frost night, a dry week or a muddy week. Frost dates are medians, so an early sowing never meets a late frost. Nobody can read the sky, be right or be wrong. Outdoor work costs the same at 100 F, in the rain and at 10 F. Mud only slows concrete trucks.

## Mechanics (all in `sim/dailyWeather.ts`, `sim/weatherDepth.ts`; Standard difficulty only, Cozy and Hardcore behave as on main)
All weather is a pure function of the seed, the day and the region (no stored weather), so replays and the soak harness stay deterministic.

1. **Daily weather and the outlook.** Each day has a high, a low, rain (clustered into spells, snow when cold). Tonight and the next three days can be read from two sources. Folk signs (free): right about 6 in 10 for tomorrow, 5 in 10 for day three; the family keeps a tally of how often the signs held, and that practice lifts them up to about 8 in 10 after roughly 150 days. A shortwave radio or ham rig (Shop): 9 in 10 tomorrow, 8 in 10 day three; after a satellite loss it is no better than signs. A forecast states its odds in words ("about 7 in 10") and is wrong at exactly that rate (seeded). The Farm tab Season page shows today, tonight and the three-day outlook with the source.
2. **Frost nights.** Each year has its own real last and first frost (median plus a seeded spread, -10 to +18 days spring, so late frosts happen). Spring nights before it are frosty about half the time. The family sows only when no frost is forecast tonight or tomorrow (a wrong forecast is how a seedling field gets nipped: -12 percent per hit, capped at 30). A garden frost night costs 30 percent of the garden unless the beds are covered (a button on the Season page; 1 bale of hay per bed; covered beds are safe that night). The first fall frost takes a tenth of what is still standing. Warned of in the log the evening before when the outlook says frost.
3. **Dry spells.** After 14 days with no rain in the growing season the garden needs water: 40 gallons a bed a day drawn from stored water, but never below a drinking reserve of about 9 gallons a head; graywater (a Shop good) waters it free. Unwatered days cost 1.2 percent of the garden each (cap 15), and fields 0.6 percent (cap 12, rain-fed). Told once when the dry run reaches 14 days, with the water cost.
4. **Work and the weather.** Outdoor duties run slower in the weather: above 90 F by the hour (the afternoon, not the dawn: down to 70 percent at 105 F), below 15 F (85 percent, 70 below zero F), rain 85 percent, and a muddy day 90 percent for hauling, wood and building. The floor is 60 percent. Because the penalty follows the hour, the family's own rhythm shows it: the heat is mostly 1 pm to 6 pm.
5. **Mud days.** Rain in the last three days (and the spring thaw in cold regions) makes the drive mud. A truck on a mud day without a gravel drive is a day late (and the log says why); a gravel drive ends it. Told once per spell.

## How the player learns it
Every line above shows in the log first (a frost warning, "dry for two weeks", "the drive is mud") and has a Field Guide entry. Folk signs improve with the tally the Season page shows, so being wrong is visible and useful.

## How it fails gently
No new way to die. The worst single day costs 30 percent of the garden, and a radio plus a bale of hay avoids it. Work penalties floor at 60 percent. Frost and dry penalties are capped per year. Cozy and Hardcore do not run any of this.

## Not built
Storm preparation steps beyond the existing warnings, snow load on roofs, a barometer good, heat illness (no health effects were added on purpose), per-field watering.

## Hook for other systems
`skyToday(s)` in `sim/dailyWeather.ts` is the one reading of the day's sky (sunny, rainy, snowy, hot, warm, frost, high and low) and already folds in a storm that is on (a flood, a heat wave, a blizzard). Systems that ask "is it sunny or warm today" (drying, solar, the food PR's `sunnyToday` and `warmDay`) should call it instead of rolling their own; `weatherOn(s, day)` gives any day. The per-day cache is keyed on every input the day reads (seed, day, region climate numbers, the seasonal high with the slow-climate delta), so a clone, a reload or a climate change cannot see a stale day.

## Ordering notes
- Heat is counted once: in a runaway-heat disaster the existing wet-bulb rate (`sim/heatWork.ts`) applies and the new heat term stands down; cold, rain and mud still apply.
- Dry-spell watering takes tank water in the weather step, never below the drinking reserve, so whatever the utilities step does later still finds the reserve there.
- A frost cover takes a hay bale a bed, the same bales the herd eats; the button refuses when there is not a bale a bed, and the player decides.
