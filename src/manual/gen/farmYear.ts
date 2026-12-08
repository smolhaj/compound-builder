import { CUT_AFTER_FROST, HAND_HOURS_PER_BALE, MEADOW_SHARE, RAIN_LOSS, TRACTOR_SPEEDUP, WINDOW_DAYS } from '../../sim/haying';
import { BOAR_FEED_LB, BORN, PIGLET_USD, PIG_CAP, SOW_FEED_LB, SOW_NURSING_LB, STUD_FEE, WEANED, WEAN_DAYS } from '../../sim/swine';
import { FRUIT, FRUITS, KCAL_PER_LB, KILL_BEFORE_MEDIAN, ORCHARD_TREES, POCKET_DAYS } from '../../sim/orchard';
import { GH_KINDS, GH_TIER, GH_WOOD_RICKS } from '../../sim/greenhouse';
import { FILM_FADE, FILM_YEARS, TUNNEL } from '../../sim/tunnels';
import { HIVES, WINTER_LB } from '../../sim/bees';
import { BOIL, BOIL_HOURS, MAPLE_SHARE, RUN_ODDS, SAP_TO_SYRUP, TAPS_PER_ACRE, TAPS_PER_SET } from '../../sim/maple';
import { REGIONS, type RegionId } from '../../sim/regions';
import { caloriesText } from '../../sim/units';
import { REGION_DRESS } from '../../game/buildkit/regionStyle';
import { REGION_FAILS } from '../../sim/regionCalendar';
import { cuesOf } from '../../sim/seasonCues';
import { dateText } from '../../sim/farmPlan';
import { bullets, table } from '../md';
import { cap } from './common';

const pct = (n: number): string => `${Math.round(n * 100)}%`;

/** Breeding pigs: the sow, the boar, the litters. */
export function swine(): string {
  return bullets([
    `**Stock:** a bred gilt (the Shop's "sow") and a boar are goods you buy once. A sow eats ${SOW_FEED_LB} lb of feed a day (${SOW_NURSING_LB} with a litter at her side) and a boar ${BOAR_FEED_LB}, out of the same bags as the feeder pigs.`,
    `**Litters:** two a year, in late March and late September. About ${BORN} are born and, if the sow is fed well, ${WEANED} are weaned after ${WEAN_DAYS} days. A hungry sow loses piglets.`,
    `**A sire:** a boar on the place, or (in peacetime, while the stores and banks are open) a breeder's stud fee of $${STUD_FEE} a sow. With neither there is no litter, and the Animals page says so.`,
    `**Weaned piglets** join the feeder pigs and go to the butcher with them in November. The pen holds ${PIG_CAP}; past that the extras are sold for $${PIGLET_USD} each in peacetime, or killed young as roasters and put up by the kitchen.`,
  ]);
}

/** Haying: the meadow, the two cuttings, what spoils. */
export function haying(): string {
  return bullets([
    `**The meadow:** ${pct(MEADOW_SHARE)} of your pasture is mown for hay instead of grazed. Only a place with goats, cows, steers or sheep has a haying season.`,
    `**Two cuttings** a year, each a ${WINDOW_DAYS}-day window: early summer (${CUT_AFTER_FROST[0]} days after the last frost) and late summer (${CUT_AFTER_FROST[1]}). The Animals page shows the bales standing and the days left.`,
    `**The work:** hay is put up over the window by the haying chore (a job in the day plan), about ${HAND_HOURS_PER_BALE * 60} minutes a bale by hand with a scythe, rake and fork, and ${TRACTOR_SPEEDUP} times faster with a running tractor. A 50 lb bale is the unit.`,
    `**What is lost:** hay not in by the window's close stands and spoils. A wet week costs ${pct(RAIN_LOSS)} of what is put up that day, and a drought halves the crop. A wetter region grows more bales an acre than a dry one.`,
    '**Storage:** bales go straight into the stockpile as hay, what the herd eats from. The Shop still sells hay while the stores are open, cheapest at the fall cutting.',
  ]);
}

/** The orchard fruits: years to bear, a full tree's crop, bloom and pick times. */
export function orchardFruits(): string {
  const rows = FRUITS.map(f => {
    const d = FRUIT[f];
    const when = d.bloom === 0 ? 'the day of' : `${Math.abs(d.bloom)} ${Math.abs(d.bloom) === 1 ? 'day' : 'days'} ${d.bloom < 0 ? 'before' : 'after'}`;
    return [d.name, `year ${d.first}`, `year ${d.full}`, `${d.lb} lb`, `${when} the median last frost`, `${d.ripe} days after blossom, picked over ${d.pick} days`, pct(d.keeps)];
  });
  return table(['Fruit', 'First fruit', 'Full crop', 'A full tree bears', 'Blossom opens', 'Ripe', 'Keeps in the cellar'], rows)
    + `\n\nA plot is one row of each fruit: ${ORCHARD_TREES.orchard} trees in an orchard, ${ORCHARD_TREES.orchard_grove} in a grove or a terraced orchard. A pound of fruit put up (jarred, dried or cellared) counts as about ${caloriesText(KCAL_PER_LB)}. Trees take years: plan an orchard long before you need it.`;
}

/** The orchard's yearly hazards and the things that help. */
export function orchardCare(): string {
  return bullets([
    `**Frost:** a hard frost (28°F or colder) takes the blossom that is open. It falls about ${KILL_BEFORE_MEDIAN} days before the median last frost, give or take nine, differently each year. Early bloomers (cherry, plum) lose the most, apple the least. A plot in a cold-air pocket (the Terrain overlay's white cells) is hit ${POCKET_DAYS} days later in the season; a slope that drains cold air away is spared.`,
    '**Pruning:** done in winter, judged when the buds are about to break. An unpruned plot bears a fifth less and the pests come in. The Garden duty\'s orchard chore does the pruning, the watering and the picking.',
    '**Pests:** some years bring codling moth (about a fifth of the crop) or fire blight (about two fifths). Pruned, airy trees halve the loss, and hens running under the trees cut it another fifth.',
    '**Bees:** most fruit needs an insect on the blossom. A kept apiary raises the orchard crop by up to 18%, most for cherries.',
    '**Water:** young trees need a few gallons a day each through the dry months. It comes off the pond first, then the well.',
  ]);
}

/** The glasshouse tiers. */
export function greenhouseTiers(): string {
  const rows = GH_KINDS.map(k => {
    const t = GH_TIER[k];
    const tun = (TUNNEL as Record<string, { snow: number }>)[k];
    const heat = k === 'greenhouse_heated' ? 'Electric heat or a wood boiler (your pick; it falls back to wood when the power fails)' : tun ? 'None: cold-hardy greens only; the film wears out' : 'Warm when powered; frost-free glass';
    return [t.name, `${t.extend} days at each end`, `+${Math.round((t.peak - 1) * 100)}%`, `${caloriesText(t.kcal)} a day`, heat];
  });
  return table(['Kind', 'Garden season grows by', 'Garden peak', 'Winter greens (October to April)', 'Heat'], rows)
    + `\n\nOnly the best one counts toward the garden's season and peak; every one grows its own winter greens. Mild winters raise the greens and deep snow lowers them unless the house is heated. A heated greenhouse burns about ${GH_WOOD_RICKS} rick of firewood a day at full demand if it is on wood. Poly film lasts ${FILM_YEARS} years, then loses ${pct(FILM_FADE)} of its light a year (down to half), and a wind or snow load can tear it. Vent and tend tunnels (the greenhouse chore) to hold pests down.`;
}

/** The kitchen garden. */
export function garden(): string {
  return bullets([
    '**The beds:** a Kitchen garden is six raised beds inside a deer fence with compost bins. It grows nothing until about three weeks past the last frost, is full by midsummer, and ends a month past the first frost. A greenhouse or tunnel stretches both ends and lifts the peak.',
    '**What the yield follows:** the best gardener\'s skill, your soil, the beds\' fertility and the later sowings (successions) that run the season on a little. A cold-air pocket starts a bed late and ends it early; an open ridge dries it. Hail sets a bed back a month.',
    '**Bees** lift the garden by up to 10%. The weeding chore must be kept up: a backlog cuts the crop.',
    '**Fertility** is tracked per bed on the Fields page, like a field plot.',
  ]);
}

/** Bees. */
export function bees(): string {
  return bullets([
    `**Apiary:** the Apiary piece holds ${HIVES} hives. Buy a nucleus colony from the Shop (Food & farm) and put it in with the Stock button in spring. Hive supplies (frames, mite strips, sugar) cover a year for all the hives.`,
    `**Honey:** a strong colony makes about 55 lb of surplus a year after the ${WINTER_LB} lb or more of winter stores it keeps (more in a cold region). Take the surplus in late summer: honey into the pantry and a pound of wax for every 40 lb. The nectar flow is June to August and depends on the garden, orchard and fields near the hives.`,
    '**Swarms:** in May a strong colony may swarm. Weekly inspections halve the chance, and a gardener of skill 4 can catch most swarms into a new hive while there is room.',
    '**Mites:** varroa builds all summer. The fall treatment (a year of hive supplies) knocks it back; an untreated colony with a heavy load dies in winter. The spring check decides who lived: about 80% in a good year, 60% nationally.',
    '**Bears** can wipe out the hives where bears live and the line is open.',
    '**Pollination:** enough healthy colonies raise the garden by up to 10% and the orchard by up to 18%.',
  ]);
}

/** The sugar bush. */
export function sugarBush(): string {
  const where = Object.entries(MAPLE_SHARE).map(([r, v]) => `${REGIONS[r as RegionId]?.name ?? cap(r.replace(/_/g, ' '))} (${pct(v as number)})`).join(', ');
  return bullets([
    `**Where:** only where sugar maples grow: ${where}, as a share of the woods. Elsewhere there is nothing to tap.`,
    `**Taps:** about ${TAPS_PER_ACRE} an acre of maple woods. A tapping set from the Shop is ${TAPS_PER_SET} taps with buckets and lids.`,
    `**The run:** sap flows on freeze-thaw days for about five weeks before bud break, ${pct(RUN_ODDS)} of those days. A run gives about half a gallon a tap, and it boils down ${SAP_TO_SYRUP} to 1.`,
    `**The boil:** a Sugar shack evaporator boils ${BOIL.evaporator.gph} gallons of sap an hour and handles ${BOIL.evaporator.taps} taps. Without a shack, a steam pan on blocks does ${BOIL.pan.gph} an hour on twice the firewood and handles ${BOIL.pan.taps}. A boil takes about ${BOIL_HOURS} hours.`,
    `**Sour sap:** sap spoils if it waits; the sugaring chore (a job in the day plan) is the gathering and boiling, so fall behind and less is made. A gallon of syrup is about ${caloriesText(13_000)} and keeps for years sealed.`,
  ]);
}

/** Region by region: frost dates, the season's turns and what fails. */
export function plantingGuideTable(): string {
  const ids = Object.keys(REGIONS) as RegionId[];
  return table(['Region', 'Last frost', 'First frost', 'Mud or thaw', 'What fails here'], ids.map(id => {
    const r = REGIONS[id], cues = cuesOf(r);
    return [r.name, dateText(r.frost[0]), dateText(r.frost[1]), r.snowCm >= 40 ? `${dateText(cues[0].from)} to ${dateText(cues[0].to)}` : 'little', REGION_FAILS[id][0]];
  }));
}

/** What each region builds with. */
export function regionStyleTable(): string {
  const ids = Object.keys(REGIONS) as RegionId[];
  return table(['Region', 'Looks like'], ids.map(id => [REGIONS[id].name, REGION_DRESS[id].line]));
}
