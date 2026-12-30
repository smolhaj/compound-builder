/**
 * "What the land gives" (Land page): per season what the place offers in plain U.S. units, and the priced choices
 * (docs/depth/wild_food_water.md). Pure and read-only; the numbers come from landGives.ts, wildfood.ts and wildlife.ts.
 */
import type { GameState } from './state';
import { calendarOf } from './state';
import { REGIONS } from './regions';
import { inSeason } from './wildfood';
import { count, gameCount, ownedAcres, SPECIES, WILD_BY_REGION, classOf, type SpeciesId } from './wildlife';
import { aquiferOf, calPerHour, creekNow, FORAGE, FORAGE_IDS, forageInSeason, landDepthOn, pickedLeft, pressureOf, richOf, roofCatchGal, seasonCapacity, SPRING_BOX_USD, springK, TRAP_LINE_USD, trapSeason, waterfowlHere, waterfowlSeason } from './landGives';
import { SPRING_LPD, drillExtra } from './site';
import { pondLine, stockWater } from './farmPond';
import { MATERIALS } from './materials';
import { feetText, lengthText } from './units';

export type Tone = 'good' | 'warn' | 'bad';
export interface LandRow { label: string; value: string; tone?: Tone }
export interface LandChoice { label: string; usd: number; note: string; have: boolean }
export interface LandGives { on: boolean; game: LandRow[]; forage: LandRow[]; water: LandRow[]; choices: LandChoice[] }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
const monthOf = (doy: number): string => MONTHS[Math.max(0, Math.min(11, CUM.findIndex((_c, i) => doy < CUM[i + 1])))];
const span = (a: number, b: number): string => `${monthOf(a)} to ${monthOf(b)}`;
const gal = (n: number): string => `${Math.round(n).toLocaleString('en-US')} gal`;
const daysFor = (cal: number): string => { const d = cal / 2000; return d < 1 ? `${Math.max(0.1, Math.round(d * 10) / 10)} person\u2011day` : `${Math.round(d * 10) / 10} person\u2011days`; };
const pct = (x: number): string => `${Math.round(x * 100)}%`;
const SHORT: Partial<Record<SpeciesId, string>> = { deer: 'Deer', antelope: 'Pronghorn', rabbit: 'Cottontails', turkey: 'Turkeys', squirrel: 'Squirrels', grouse: 'Grouse', elk: 'Elk', moose: 'Moose', javelina: 'Javelina' };
const shortName = (sp: SpeciesId): string => SHORT[sp] ?? SPECIES[sp].name;
const best = (s: GameState): number => Math.max(0, ...s.people.filter(p => !p.kid).map(p => p.skills.hunter));

export function landGives(s: GameState): LandGives {
  const R = REGIONS[s.site.region], doy = calendarOf(s.clock).doy, acres = Math.max(1, Math.round(ownedAcres(s)));
  const on = landDepthOn(s), game: LandRow[] = [], forage: LandRow[] = [], water: LandRow[] = [], choices: LandChoice[] = [];
  const hunter = best(s);

  // game: what lives here, what is in season, how picked over
  const bigs = WILD_BY_REGION[s.site.region].filter(sp => classOf(sp) === 'big'), smalls = WILD_BY_REGION[s.site.region].filter(sp => classOf(sp) === 'small' && sp !== 'waterfowl');
  const line = (sp: SpeciesId) => `${shortName(sp)} ${count(s, sp)}`;
  if (bigs.length) game.push({ label: 'Big game', value: `${bigs.map(line).join(', ')} on ${acres} acres`, tone: gameCount(s, 'big') < 2 ? 'warn' : undefined });
  if (bigs.length) game.push({ label: 'A kill feeds', value: bigs.map(sp => `${shortName(sp).toLowerCase()} ${daysFor(SPECIES[sp].meat * 2000)}`).join(', ') });
  // (only the animals that live here: the Plains page used to give an elk season with no elk)
  const elk = bigs.includes('elk'), other = bigs.includes('deer') ? 'deer' : 'big game';
  const open = [inSeason(s, 'deer') ? other : '', elk && inSeason(s, 'elk') ? 'elk' : ''].filter(Boolean);
  if (bigs.length) game.push({ label: 'Season now', value: open.length ? `open for ${open.join(' and ')}, with a tag` : `closed (${other} Oct to Nov${elk ? ', elk Sep to Oct' : ''})` });
  if (smalls.length) game.push({ label: 'Small game', value: `${smalls.map(line).join(', ')}${inSeason(s, 'small') ? ', in season' : ', out of season'}` });
  if (R.game.includes('waterfowl')) game.push({ label: 'Waterfowl', value: !waterfowlHere(s) ? 'flies over: no creek or pond on the place' : waterfowlSeason(doy) ? 'down the flyway now: a shotgun and a small-game license' : 'back in the fall (Oct to Feb)' });
  const fish = R.game.filter(g => ['trout', 'bass', 'catfish', 'salmon', 'panfish'].includes(g));
  if (fish.length) game.push({ label: 'Fish', value: `${fish.join(', ')}${s.site.creek ? ' (the creek is yours)' : ' (the creek is off the place: a longer walk)'}` });
  const pond = pondLine(s);
  if (pond) game.push({ label: 'Farm pond', value: pond.fish, tone: pond.fishTone });
  game.push({ label: 'Trap line', value: trapSeason(doy) ? 'sets are paying: fall and winter' : 'fur is poor now; sets pay Oct to Mar' });
  const p = pressureOf(s);
  game.push({ label: 'Hunting pressure', value: !on ? 'not tracked on this difficulty' : p < 0.05 ? 'light: the woods are full' : p < 0.3 ? `some (${pct(p)}): fewer animals near the place` : `heavy (${pct(p)}): the woods near the place are thinning, and refill slowly`, tone: p >= 0.3 ? 'bad' : p >= 0.05 ? 'warn' : 'good' });

  // forage: season, a day of effort (4 hours), how picked over
  for (const k of FORAGE_IDS) {
    const f = FORAGE[k], rich = richOf(s, k), left = pickedLeft(s, k), rate = calPerHour(s, k, hunter);
    const win = f.windows.map(([a, b]) => span(a, b)).join(' and ');
    const rate4 = rate * 4 * (0.25 + 0.75 * left);
    forage.push({ label: f.name, value: rich < 0.25 ? 'little here' : `${win}${forageInSeason(doy, k) ? ' (now)' : ''}: a 4-hour day brings ${daysFor(rate4)}${k === 'mushrooms' && hunter < 2 ? '; skip without Hunter 2' : ''}`, tone: rich < 0.25 ? undefined : left < 0.5 && forageInSeason(doy, k) ? 'warn' : undefined });
  }
  const cap = FORAGE_IDS.reduce((a, k) => a + seasonCapacity(s, k), 0);
  forage.push({ label: 'The year gives', value: `about ${Math.round(cap / 2000).toLocaleString('en-US')} person\u2011days of food if it were all picked` });

  // water by terrain
  const cn = creekNow(s);
  water.push({ label: 'Creek', value: s.site.creek ? `${cn.label}${cn.turbid ? '; filter or boil it now' : ''}` : 'none on the place', tone: s.site.creek ? (cn.turbid ? 'warn' : 'good') : 'bad' });
  if (pond) water.push({ label: 'Farm pond', value: pond.water, tone: pond.tone });
  if (stockWater(s)) water.push({ label: 'Livestock', value: `drink from the ${stockWater(s)}: fewer hours at the Livestock chore`, tone: 'good' });
  const sp = Math.round(SPRING_LPD * springK(s) / 3.785);
  water.push({ label: 'Spring', value: s.site.spring ? `about ${gal(sp)} a day now${(s.stock.spring_box ?? 0) >= 1 ? ', boxed and clean' : ', open to the weather: a spring box keeps it clean'}` : 'none on the place', tone: s.site.spring ? 'good' : undefined });
  const dm = s.site.gwDepth;
  water.push({ label: 'Well', value: `${feetText(dm)} to water${dm <= 9 ? ': hand-dug works' : dm > 60 ? `: deep boring adds $${drillExtra(s.site).toLocaleString('en-US')}` : ': drilled'}`, tone: dm <= 20 ? 'good' : dm > 90 ? 'bad' : undefined });
  const a = aquiferOf(s);
  water.push({ label: 'Water table', value: !on ? 'steady on this difficulty' : a > 0.95 ? 'full' : a > 0.8 ? `down ${pct(1 - a)} after dry years` : `low (${pct(a)} of normal): shallow wells fall short`, tone: a > 0.95 ? 'good' : a > 0.8 ? 'warn' : 'bad' });
  water.push({ label: 'Rain on the roof', value: `${gal(roofCatchGal(s))} a year per 1,000 sq ft of roof (${Math.round(R.rainMm * 0.0393700787)} in of rain${R.snowCm >= 60 ? `, ${Math.round(R.snowCm * 0.3937)} in of snow` : ''})` });

  // priced choices
  const trap = Math.floor(s.stock.trap_line ?? 0), box = Math.floor(s.stock.spring_box ?? 0);
  choices.push({ label: 'Trap line', usd: TRAP_LINE_USD, note: 'about three times what loose snares bring in fall and winter; takes from the small-game bar', have: trap >= 1 });
  choices.push({ label: 'Smoker', usd: MATERIALS.smoker.price ?? 0, note: 'keeps most of a kill without a freezer', have: (s.stock.smoker ?? 0) >= 1 });
  if (s.site.spring) choices.push({ label: 'Spring box', usd: SPRING_BOX_USD, note: 'clean water and about a fourth more flow', have: box >= 1 });
  choices.push({ label: 'Gravity filter', usd: MATERIALS.water_filter.price ?? 0, note: 'makes creek, spring and rain water safe', have: (s.stock.water_filter ?? 0) >= 1 });
  choices.push({ label: 'A deeper well', usd: Math.round(drillExtra(s.site)), note: `a drilled well deeper than 200 ft barely feels a dry year; yours is ${lengthText(dm)} to water`, have: s.structures.some(x => x.kind === 'well_drilled' && x.stage >= 5) });
  return { on, game, forage, water, choices };
}
