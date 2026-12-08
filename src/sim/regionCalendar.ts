/**
 * The planting guide (docs/depth/regions.md): per region, what to plant when, the frost dates and what fails here.
 * Pure and read-only: every date comes from the effective region (`regionFor`, so a slow climate shift moves the
 * bars) and nothing is saved. It adds no rule; the family's own sowing window is `sowWindow` in crops.ts and the
 * guide only says which crop does best early or late inside it.
 */
import type { GameState } from './state';
import type { RegionDef, RegionId } from './regions';
import { regionFor } from './climate';
import { sowWindow } from './crops';

export interface PlantWindow {
  id: string;
  label: string;
  /** Day of year, first and last (a span that crosses New Year has from > to). */
  from: number; to: number;
  /** One plain line: what goes in, and why now. */
  note: string;
  /** The family sows this itself (a field crop) rather than the player's garden. */
  field: boolean;
}
export interface YearMarker { id: 'thaw' | 'last_frost' | 'first_frost' | 'first_snow'; label: string; doy: number }
export interface RegionGuide {
  name: string; zone: string;
  lastFrost: number; firstFrost: number; frostFree: number;
  windows: PlantWindow[];
  markers: YearMarker[];
  /** What fails here, plain sentences: the region's own, then the rule-driven ones. */
  fails: string[];
}

const wrap = (d: number): number => ((Math.round(d) - 1) % 365 + 365) % 365 + 1;

/** Region by region: what the land does to a garden, from the numbers in regions.ts (NOAA normals, USDA zones). */
export const REGION_FAILS: Record<RegionId, string[]> = {
  mountain_west: ['A hard frost can still come in June, and the median last frost means half of years are later: keep row cover for the tomatoes.', 'Dry summers: beans and potatoes need water from the creek or the well by July.'],
  appalachia: ['Wet springs rot early potatoes in cold ground; plant on a mound.', 'Late blight comes with the humid weeks of July and August.'],
  desert: ['Above 95 degrees F tomatoes and beans drop their blossoms: plant early, shade the beds in June and July.', 'Nothing grows without irrigation; a missed week in summer is a lost crop.', 'The real second season is fall: plant greens and garlic in September.'],
  north_woods: ['Frost-free days are few: dry beans planted after mid June do not finish.', 'Corn and melons are a gamble; potatoes, greens and root crops are the sure ones.', 'The ground stays cold late: sowing too early only rots the seed.'],
  plains: ['Wind and hail in June and July can flatten a field in minutes.', 'Dry years: beans stop setting pods in a heat wave.', 'Winter wheat sown in fall does better than spring wheat in a hot June.'],
  pnw: ['Cool, wet springs: warm crops (tomato, squash, corn) stall, and the soil stays too wet to plant until May.', 'Slugs eat young plants in the damp; blight comes with the fall rains.', 'The long mild fall suits a second garden: kale, garlic, overwintered greens.'],
  upper_midwest: ['A late frost in May catches early plantings; wait for the date or cover them.', 'Short, hot summers: beans and corn need the warm weeks of July.', 'Spring wheat, not winter wheat, is the safe grain.'],
  new_england: ['Stones in every bed and thin soil: fertility runs out in the third crop of a field.', 'Mud season keeps the ground too wet to work until early May; frost can return into late May.', 'Late blight and a cool summer hold back tomatoes and corn.'],
  ozarks: ['Hot, humid summers: peas and lettuce bolt by June; plant them early and again in September.', 'Thin, rocky soil washes in the storms; a cover crop after the harvest holds it.', 'A late frost in April often takes the blossoms.'],
  hill_country: ['Summer heat above 100 degrees F stops tomatoes and beans from setting; plant in March, then again in August for fall.', 'Cool crops are a fall and winter garden here: greens, garlic, onions.', 'Drought years are common; thin limestone soil dries fast.'],
  rust_belt: ['Old yards can carry lead and slag in the soil: raised beds with bought soil for the root crops.', 'Wet falls make it hard to get the late crops in dry.'],
};

/** Plain, rule-driven cautions from the region's numbers. */
function ruleFails(r: RegionDef, free: number): string[] {
  const out: string[] = [];
  if (free < 125) out.push(`Only about ${free} frost-free days: start tomatoes and peppers indoors and pick short-season seed.`);
  if (r.julyHighF >= 92) out.push('Very hot summers: the cool-season crops (peas, lettuce, spinach) must be done before July.');
  if (r.rainMm < 500) out.push('Under 20 inches of rain a year: plan on watering the beds and fields from your own supply.');
  if (r.rainMm >= 1100) out.push('Wet year-round: blight and rot are the main losses; give the plants room and rotate the beds.');
  return out;
}

/** The planting guide for the place in `s`. */
export function plantingGuide(s: GameState): RegionGuide {
  const r = regionFor(s.site), [last, first] = r.frost, free = first - last;
  const hot = r.julyHighF >= 92, cool = r.julyHighF <= 80;
  const [w0, w1] = sowWindow(s);
  const windows: PlantWindow[] = [
    { id: 'fields', label: 'Fields (the family sows)', from: w0, to: w1, field: true, note: 'Two weeks before the last frost to about three months before the first. Sown late, a crop comes up short.' },
    { id: 'potatoes', label: 'Potatoes', from: wrap(last - 14 - (hot ? 14 : 0)), to: wrap(last + 21), field: true, note: hot ? 'Early, before the soil warms: potatoes will not set tubers in hot ground.' : 'The cool crop: in the ground as soon as the soil can be worked.' },
    { id: 'beans', label: 'Dry beans', from: wrap(last + 7), to: wrap(first - 90), field: true, note: 'After the last frost, with warm soil, and 90 days before the first frost to dry on the vine.' },
    { id: 'wheat', label: 'Wheat', from: hot || r.cold < 0.7 ? wrap(first - 20) : wrap(last - 21), to: hot || r.cold < 0.7 ? wrap(first + 25) : wrap(last + 14), field: true, note: hot || r.cold < 0.7 ? 'Winter wheat, sown in fall, up before the cold and ripe by early summer.' : 'Spring wheat, as early as the ground thaws.' },
    { id: 'cool', label: 'Peas and greens', from: wrap(last - 28), to: wrap(last + 28), field: false, note: 'Cool-season crops: they bolt in heat, so get them in early.' },
    { id: 'warm', label: 'Tomato, squash, corn', from: wrap(last + 7), to: wrap(Math.min(first - 100, last + 35)), field: false, note: free < 125 ? 'Start them indoors four to six weeks before the last frost and move them out after it.' : 'Out after the last frost, when nights stay above 50 degrees F.' },
    { id: 'fall', label: 'Fall garden and garlic', from: wrap(first - (hot ? 40 : cool ? 75 : 60)), to: wrap(first + (hot ? 60 : 20)), field: false, note: hot ? 'The better second season here: greens, onions and garlic in the cooler months.' : 'Kale, spinach and radishes go in ten weeks before the first frost; garlic goes in around it.' },
  ];
  const markers: YearMarker[] = [];
  if (r.snowCm >= 40) markers.push({ id: 'thaw', label: 'Thaw and mud', doy: wrap(last - 14) });
  markers.push({ id: 'last_frost', label: 'Last frost', doy: last }, { id: 'first_frost', label: 'First frost', doy: first });
  if (r.snowCm >= 15) markers.push({ id: 'first_snow', label: 'First snow', doy: wrap(first + (r.cold >= 0.9 ? 20 : 40)) });
  return {
    name: r.name, zone: r.zone, lastFrost: last, firstFrost: first, frostFree: free, windows, markers,
    fails: [...REGION_FAILS[r.id], ...ruleFails(r, free)],
  };
}
