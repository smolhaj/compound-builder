/**
 * The Farm tab's readouts (docs/DECISIONS.md "Farm & kitchen"): what to do this season, how long the stores
 * last and in what, what is about to spoil, and a Food plan that says where the year's food will come
 * from and what is missing. Pure; every number comes from the sims that own it.
 */
import { calendarOf, type GameState } from './state';
import { seasons } from './regions';
import { gardenSeason, hasGreenhouse, inGreensSeason } from './greenhouse';
import { ORCHARD_KINDS, FRUIT, FRUITS, PRUNE_FROM, calendarOfFruit, medianFrost, orchardExpectedKcal, pruneDay, treesName, WATER_DAYS } from './orchard';
import { sowWindow, fieldsOf, fieldRows, seedOnHand, seedTarget, plotFor, gardensOf, seedsOf } from './crops';
import { bestGardener, FIELD_KCAL, KCAL, needOf } from './needs';
import { SOIL_YIELD } from './site';
import { foodMany, pantryRows, FOOD } from './pantry';
import { cellarCapacity, cellarKcal, cellarTempC, binShrink, freshSpoilRate, overflow, hasCellar, pantryRoom, pantryLoad } from './storage';
import { SUN_BASKETS, capacities, freezerOn, hasCanner, hasKitchen, hasOven, kitchenOf, METHOD_NAME, type Capacity } from './kitchen';
import { cookRatio } from './daily';
import { isFinished } from './construction';
import { apiaries, apiaryOf, colonyCount, flightDays, winterNeed } from './bees';
import { hasMaples, sapSeason, tapsOut, woodsTaps } from './maple';
import { cuttingWindows } from './haying';
import { herdOf } from './herd';
import { regionFor } from './climate';
import { pluralize } from './words';
import { caloriesShort, tempText } from './units';

export type Tone = 'good' | 'warn' | 'bad';
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_START = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];
/** The cellar bins' daily loss as one phrase wherever it is shown (the stores line and the warning around it the same way): "0.25 %". */
export const shrinkText = (tC: number): string => `${(Math.round(binShrink(tC) * 10000) / 100).toString()}%`;

/** Month index (0–11) of a day of the year. */
export const monthOf = (doy: number): number => { let m = 11; while (m > 0 && doy < MONTH_START[m]) m--; return m; };
const wrap = (d: number) => ((d - 1) % 365 + 365) % 365 + 1;
export const dateText = (doy: number): string => `${MONTH_NAMES[monthOf(wrap(doy))]} ${wrap(doy) - MONTH_START[monthOf(wrap(doy))] + 1}`;

export type CalGroup = 'fields' | 'garden' | 'preserve' | 'animals' | 'wild';
export interface CalItem {
  id: string; group: CalGroup; label: string;
  /** Day of year, first and last (a span that crosses New Year has from > to). */
  from: number; to: number;
  /** What the family does, in a line. */
  note: string;
  /** Do we have what it needs (a field, a coop, a cellar…)? Items we cannot do are shown dim. */
  here: boolean;
}
const inSpan = (doy: number, from: number, to: number) => (from <= to ? doy >= from && doy <= to : doy >= from || doy <= to);

/** The year's farm and kitchen calendar for this place. */
export function calendar(s: GameState): CalItem[] {
  const r = regionFor(s.site), se = seasons(r), [w0, w1] = sowWindow(s), [g0, g1] = gardenSeason(s);
  const fin = s.structures.filter(isFinished), has = (k: string) => fin.some(x => x.kind === k);
  const n = (k: string) => Math.floor((s.stock as unknown as Record<string, number>)[k] ?? 0);
  const orchards = fin.some(x => ORCHARD_KINDS.includes(x.kind)), animals = n('goat') + n('pig') + n('steer') + n('sheep') + n('rabbit') > 0;
  const cure = !!(s.pantry?.items.salt);
  const items: CalItem[] = [
    { id: 'sow', group: 'fields', label: 'Sow the fields', from: w0, to: w1, note: 'Seed goes in, manure and compost on. The Fields duty does the spring work; late sowing costs crop.', here: has('field') },
    { id: 'garden', group: 'garden', label: 'Garden in season', from: g0, to: g1, note: 'Weed, water, pick. Later sowings (successions) stretch it.', here: has('garden') },
    { id: 'harvest', group: 'fields', label: 'Harvest: potatoes, beans, wheat', from: se.harvest[0], to: se.harvest[1], note: 'The Fields duty digs and threshes; the first of it is next spring\'s seed. Potatoes go to the cellar bins.', here: has('field') },
    { id: 'prune', group: 'garden', label: 'Prune the orchard', from: PRUNE_FROM, to: pruneDay(s), note: 'Before the buds break; an unpruned orchard bears a fifth less.', here: orchards },
    { id: 'bloom', group: 'garden', label: 'Orchard in blossom', from: calendarOfFruit(medianFrost(s), 'cherry').bloom[0], to: calendarOfFruit(medianFrost(s), 'apple').bloom[1], note: 'A hard frost now takes the open blossom: cherries and plums first. Bees on the blossom set more fruit.', here: orchards },
    { id: 'water-trees', group: 'garden', label: 'Water the young trees', from: WATER_DAYS[0], to: WATER_DAYS[1], note: 'About 1.8 gal a day for each tree under three years; the drip line does it, the Garden duty keeps it running.', here: orchards },
    ...FRUITS.map(f => ({ id: `pick-${f}`, group: 'garden' as const, label: `Pick the ${treesName(f)}`, from: calendarOfFruit(medianFrost(s), f).pick[0], to: calendarOfFruit(medianFrost(s), f).pick[1], note: FRUIT[f].keeps >= 0.5 ? 'They keep in the cellar bins.' : 'Soft fruit: eaten fresh, then jars and the dryer within days.', here: orchards })),
    { id: 'greens', group: 'garden', label: 'Winter greens in the greenhouse', from: 274, to: 120, note: 'Benches of greens and starts through the cold months.', here: hasGreenhouse(s) },
    { id: 'canning', group: 'preserve', label: 'Jars, dryer and crocks', from: g0 + 30, to: se.harvest[1], note: 'Anything beyond five days\' eating is preserved the day it comes in, while the cook has time.', here: hasKitchen(s) },
    { id: 'sun', group: 'preserve', label: 'Sun-drying weather', from: 140, to: 270, note: 'Screens in the sun on dry days, in jars by evening.', here: hasKitchen(s) },
    { id: 'cure', group: 'preserve', label: 'Curing weather', from: 285, to: 80, note: 'Cold enough to salt-cure pork and game safely (or any time in a cool cellar).', here: cure },
    { id: 'shear', group: 'animals', label: 'Shearing and lambing', from: 100, to: 130, note: 'A wool check, and about 1.3 lambs a ewe.', here: n('sheep') > 0 },
    { id: 'hay', group: 'animals', label: 'Make hay (first and second cutting)', from: cuttingWindows(s)[0][0], to: cuttingWindows(s)[1][1], note: 'Two 14-day windows: the meadow is cut and baled by the Fields duty. Buy what the meadow does not make while the feed store is open.', here: animals },
    { id: 'farrow', group: 'animals', label: 'Farrowing', from: 85, to: 105, note: 'Sows farrow in late March and again in late September: about eight weaned piglets a litter.', here: n('sow') > 0 },
    { id: 'butcher', group: 'animals', label: 'Butchering', from: 305, to: 334, note: 'Pigs, surplus lambs and the steer go to the butcher; fat is rendered into lard.', here: n('pig') + n('steer') + n('sheep') > 0 },
    { id: 'eggs', group: 'animals', label: 'Hens lay best', from: 90, to: 250, note: 'About eight eggs a day from a dozen hens; three in midwinter.', here: has('chicken_coop') },
    { id: 'sap', group: 'garden', label: 'Sap runs: tap, gather, boil', from: sapSeason(s)[0], to: sapSeason(s)[1], note: 'Freeze-thaw days: gather the buckets and boil the same day, 40 gallons of sap to one of syrup.', here: hasMaples(s) && (has('sugar_shack') || n('maple_taps') > 0) },
    { id: 'bees', group: 'garden', label: 'Bees flying', from: flightDays(s)[0], to: flightDays(s)[1], note: 'Inspect weekly; a strong colony in May may swarm. The nectar flow is June to August.', here: apiaries(s).length > 0 },
    { id: 'honey', group: 'preserve', label: 'Honey off, hives treated for mites', from: 245, to: 258, note: 'Take the surplus (the bees keep what they need for winter) and treat for mites before the cold.', here: colonyCount(s) > 0 },
    { id: 'kid', group: 'animals', label: 'Kidding and calving', from: 65, to: 100, note: 'Kids on the does, a calf on the cow; milk comes in. Keep the vet kit on the shelf.', here: n('goat') + n('cow') > 0 },
    { id: 'deer', group: 'wild', label: 'Deer season', from: 280, to: 330, note: 'In peacetime a tag; after the collapse, no seasons.', here: r.game.includes('deer') || r.game.includes('elk') },
    { id: 'fish', group: 'wild', label: 'Fishing season', from: 130, to: 300, note: 'A license in peacetime; crayfish in a stocked pond are trapped May to October.', here: r.game.some(g => ['trout', 'bass', 'catfish', 'salmon', 'panfish'].includes(g)) || has('pond') },
  ];
  return items;
}

export interface Doing { item: CalItem; state: 'now' | 'soon' | 'later'; days: number }
/** What is on now, what starts within three weeks (for the "this season" list). */
export function thisSeason(s: GameState, horizon = 21): Doing[] {
  const { doy } = calendarOf(s.clock);
  const out: Doing[] = [];
  for (const it of calendar(s)) {
    if (!it.here) continue;
    if (inSpan(doy, it.from, it.to)) out.push({ item: it, state: 'now', days: 0 });
    else { const d = (it.from - doy + 365) % 365; if (d <= horizon) out.push({ item: it, state: 'soon', days: d }); }
  }
  return out.sort((a, b) => (a.state === b.state ? a.days - b.days : a.state === 'now' ? -1 : 1));
}

// ─────────────────────────────────────────────────────────────────────────
// Stores in days
// ─────────────────────────────────────────────────────────────────────────

export interface StoreLine { id: string; label: string; kcal: number; days: number; note: string | null; tone: Tone }
export interface Stores { needPerDay: number; lines: StoreLine[]; totalDays: number }

/** The family's food in kcal and days, by where it is kept. */
export function stores(s: GameState): Stores {
  const need = s.people.reduce((a, p, i) => a + (s.personState[i]?.needs?.died == null ? needOf(p) : 0), 0);
  const days = (k: number) => (need > 0 ? k / need : Infinity);
  const rows = pantryRows(s, need);
  const sum = (ids: string[]) => rows.filter(r => ids.includes(r.id)).reduce((a, r) => a + r.kcal * r.value, 0);
  const L = (id: string, label: string, kcal: number, note: string | null = null, tone: Tone = 'good'): StoreLine => ({ id, label, kcal, days: days(kcal), note, tone });
  const fresh = s.stock.fresh * KCAL.fresh, roots = sum(['cellar_roots']);
  const lines: StoreLine[] = [
    L('fresh', 'Fresh from the place', fresh, fresh > 5 * need ? `rotting ${Math.round(freshSpoilRate(s) * 100 * 10) / 10}% a day${hasCellar(s) ? '' : ' with no cellar'}` : null, fresh > 5 * need && !hasCellar(s) ? 'warn' : 'good'),
    L('roots', 'Cellar bins (potatoes, apples)', roots, hasCellar(s) ? `${Math.round(cellarKcal(s) / Math.max(1, cellarCapacity(s)) * 100)}% of the bins, shrinking ${shrinkText(cellarTempC(s))} a day` : roots > 0 ? 'no cellar' : null),
    L('jars', 'Home jars, dried and fermented', sum(['home_canned', 'dried_produce', 'ferments'])),
    L('dry', 'Dry staples', sum(['rice_bucket', 'rice_bag', 'beans_bucket', 'black_beans', 'wheat_bucket', 'flour', 'oats', 'cornmeal', 'pasta', 'home_dry', 'sugar', 'honey', 'oil', 'lard', 'milk_powder', 'peanut_butter', 'freeze_dried'])),
    L('meat', 'Meat: cured, smoked, frozen', sum(['cured_meat', 'smoked_meat', 'freezer_meat', 'game_meat']), s.stock.frozen > 0.05 && !freezerOn(s) ? 'the freezer has no power: it is thawing' : null, s.stock.frozen > 0.05 && !freezerOn(s) ? 'bad' : 'good'),
    L('cans', 'Shop cans and snacks', sum(['canned_veg', 'canned_fruit', 'canned_meat', 'canned_soup', 'snacks'])),
  ].filter(l => l.kcal > 1);
  return { needPerDay: need, lines, totalDays: days(lines.reduce((a, l) => a + l.kcal, 0)) };
}

// ─────────────────────────────────────────────────────────────────────────
// The year's food
// ─────────────────────────────────────────────────────────────────────────

export interface Outlook {
  fieldsKcal: number; gardenKcal: number; orchardKcal: number; eggsKcal: number;
  yearNeed: number; storedKcal: number;
  /** (stored + expected harvest) over a year's need. */
  coverage: number;
}
/** Roughly what a year on this place grows, from the fields' crop plan, soil and rotation, the gardens, the orchards and the hens. */
export function outlook(s: GameState): Outlook {
  const skill = bestGardener(s), grow = (0.6 + 0.08 * skill) * SOIL_YIELD[s.site.soil];
  const fieldsKcal = fieldRows(s).reduce((a, r) => a + FIELD_KCAL * grow * r.factor.share * r.factor.fert * r.factor.rotation * (r.factor.vigor || 1), 0) * (fieldsOf(s).length ? 1 : 0);
  const gardens = gardensOf(s);
  const gardenKcal = gardens.reduce((a, g) => a + 250_000 * grow * (0.7 + 0.3 * plotFor(s, g).fert) * (1 + 0.07 * ((plotFor(s, g).succ ?? 1) - 1)), 0);
  const orchardKcal = orchardExpectedKcal(s);
  const eggsKcal = s.structures.filter(x => isFinished(x) && x.kind === 'chicken_coop').length * 180_000;
  const need = s.people.reduce((a, p, i) => a + (s.personState[i]?.needs?.died == null ? needOf(p) : 0), 0) * 365;
  const stored = stores(s).lines.reduce((a, l) => a + l.kcal, 0);
  return { fieldsKcal, gardenKcal, orchardKcal, eggsKcal, yearNeed: need, storedKcal: stored, coverage: need > 0 ? (stored + fieldsKcal + gardenKcal + orchardKcal + eggsKcal) / need : Infinity };
}

export interface Risk { text: string; tone: Tone }
/** What is about to go off or go wrong. */
export function spoilageRisks(s: GameState): Risk[] {
  const out: Risk[] = [];
  const need = s.people.reduce((a, p, i) => a + (s.personState[i]?.needs?.died == null ? needOf(p) : 0), 0);
  const fresh = s.stock.fresh * KCAL.fresh;
  if (fresh > 6 * need && need > 0) out.push({ text: `${pluralize(Math.round(fresh / need), 'day')} of fresh food on hand and ${Math.round(freshSpoilRate(s) * 100)}% of it rotting a day${hasCellar(s) ? ' (cellar)' : ': a root cellar would cut that to a fifth'}. Can, dry or ferment it.`, tone: 'warn' });
  const o = overflow(s);
  if (o > 0.1) out.push({ text: `Supplies ${Math.round(o * 100)}% past the shelves (${caloriesShort(pantryLoad(s))} stored, room for ${caloriesShort(pantryRoom(s))}): cool-kept goods keep worse.`, tone: 'warn' });
  if (cellarKcal(s) > 100_000 && cellarTempC(s) > 9) out.push({ text: `The cellar is ${tempText(cellarTempC(s))}: the bins lose ${shrinkText(cellarTempC(s))} a day. Eat the potatoes first.`, tone: 'warn' });
  for (const r of pantryRows(s, need).filter(x => FOOD[x.id].kcal > 0 && x.left < 90).slice(0, 3)) out.push({ text: `${FOOD[r.id].name.split(',')[0]} ${r.left <= 0 ? (foodMany(r.id) ? 'are past their date' : 'is past its date') : `${foodMany(r.id) ? 'keep' : 'keeps'} ${Math.max(0, Math.round(r.left))} more days`}.`, tone: r.left <= 0 ? 'bad' : 'warn' });
  if (s.stock.frozen > 0.05 && !freezerOn(s)) out.push({ text: 'Frozen meat with no power to the cellar freezer: it thaws and spoils.', tone: 'bad' });
  return out;
}

/** Everything the Food plan says should be done, most pressing first. */
export function foodPlan(s: GameState): Risk[] {
  const out: Risk[] = [];
  const { doy } = calendarOf(s.clock), [w0] = sowWindow(s), se = seasons(regionFor(s.site));
  const fields = fieldsOf(s, true), o = outlook(s);
  if (fields.length) {
    const have = seedOnHand(s), tot = have.heirloom + have.hybrid + have.saved, want = seedTarget(s);
    const weedy = fieldRows(s).filter(r => r.weedy).length;
    if (weedy) out.push({ text: `${weedy} field${weedy === 1 ? '' : 's'} came up in weeds and volunteers this year (no seed): about 40% of a crop. Buy field seed in the Shop before next spring.`, tone: 'bad' });
    else if (tot < fields.length && doy >= w0 - 40 && doy <= w0 + 20) out.push({ text: `Seed for ${fields.length} fields needed by ${dateText(w0)} and only ${tot.toFixed(1)} units on hand: buy field seed in the Shop, trade for it, or the fields come up in weeds at 40% of a crop.`, tone: 'bad' });
    else if (tot < want && doy < se.harvest[0]) out.push({ text: `Next spring's seed: ${tot.toFixed(1)} of ${want} units. The harvest will set it aside first.`, tone: 'good' });
    if (have.saved > 0 && seedsOf(s).savedVigor < 0.95) out.push({ text: `Your saved seed is from a hybrid line: it yields about ${Math.round(seedsOf(s).savedVigor * 100)}% of a true crop (it recovers 4% a year). Heirloom seed breeds true: sow some and save from it.`, tone: 'warn' });
    for (const r of fieldRows(s)) if (r.note && r.note.startsWith('Tired')) out.push({ text: `A field's soil is tired (fertility ${Math.round(r.fert * 100)}%). ${r.note.replace('Tired soil: ', '')}.`, tone: 'warn' });
    const cropKcal: Record<string, number> = {};
    for (const r of fieldRows(s)) cropKcal[r.crop] = (cropKcal[r.crop] ?? 0) + 1;
    if ((cropKcal.potatoes ?? 0) > 0 && !hasCellar(s)) out.push({ text: 'Potatoes with no root cellar rot in the kitchen within weeks. Build a cellar before the harvest.', tone: 'bad' });
  }
  if (hasKitchen(s) && (s.stock.lids ?? 0) >= 1 && !hasCanner(s)) out.push({ text: 'No pressure canner: only tomatoes, fruit and pickles (about a third of a glut) can be put in jars. Vegetables and meat need a pressure canner.', tone: 'warn' });
  if (hasKitchen(s) && (fields.length || gardensOf(s).length) && (s.stock.lids ?? 0) < 12 && !(s.stock.crocks >= 1) && !(s.stock.dehydrator >= 1)) {
    // (words175: "Nothing to preserve the harvest in" stood here while the Kitchen page dried two baskets a day on the screens)
    const sun = !kitchenOf(s).off.includes('drying');
    out.push({ text: sun ? `Only the sun to put the harvest by: about ${SUN_BASKETS} baskets on a dry summer day, and nothing in the wet. Lids for jars (canner), a dehydrator, or crocks and salt keep far more.` : 'Nothing to preserve the harvest in: lids for jars (canner), a dehydrator, or crocks and salt for ferments.', tone: 'warn' });
  }
  const ratio = cookRatio(s);
  if (ratio < 0.6 && hasKitchen(s)) out.push({ text: 'Nobody has been cooking: no canning or drying happens until the Cooking duty is staffed.', tone: 'warn' });
  if (o.coverage < 0.9 && o.yearNeed > 0) out.push({ text: `The food in storage plus a normal year's harvest covers ${Math.round(o.coverage * 100)}% of a year's eating.`, tone: o.coverage < 0.6 ? 'bad' : 'warn' });
  else if (o.yearNeed > 0 && isFinite(o.coverage)) out.push({ text: `Food on hand plus a normal harvest cover about ${Math.round(o.coverage * 100)}% of a year.`, tone: 'good' });
  if (!hasOven(s) && (s.stock.grain_mill ?? 0) < 1 && (s.pantry?.items.wheat_bucket?.q ?? 0) + (s.pantry?.items.home_dry?.q ?? 0) > 1) out.push({ text: 'Whole wheat boiled again and again: a grain mill and a wood oven would make bread.', tone: 'warn' });
  // the herd, the bees, the sugar bush
  const hd = herdOf(s);
  const sick = Object.values(hd.sick).reduce<number>((a, v) => a + (v ?? 0), 0);
  if (sick > 0) out.push({ text: `${sick} sick animal${sick === 1 ? '' : 's'} in the barnyard: a vet kit (Shop) or the vet.`, tone: 'warn' });
  for (const st of apiaries(s)) {
    const p = apiaryOf(s, st.id);
    if (p.colonies > 0 && p.mites > 0.5 && p.treated !== calendarOf(s.clock).year && (s.stock.hive_supplies ?? 0) < 1 && doy > 150) out.push({ text: 'The bees will not winter without a mite treatment: buy hive supplies.', tone: 'bad' });
    if (p.colonies > 0 && p.stores * p.colonies < winterNeed(s) * p.colonies * 0.6 && doy > 270) out.push({ text: 'The hives are short on winter honey: leave them what they have.', tone: 'warn' });
  }
  if (hasMaples(s) && woodsTaps(s) > 30 && tapsOut(s) === 0 && doy > sapSeason(s)[0] - 30 && doy < sapSeason(s)[0] + 5) out.push({ text: `Sugar maples on the place (about ${woodsTaps(s)} taps): tapping sets and a sugar shack would make syrup this spring.`, tone: 'good' });
  return out;
}

/** The kitchen's methods for the panel: what each can do today and why not. */
export function methodLines(s: GameState): Array<Capacity & { name: string; off: boolean; todayKcal: number; yearKcal: number }> {
  const k = kitchenOf(s);
  return capacities(s, cookRatio(s)).map(c => ({ ...c, name: METHOD_NAME[c.method], off: k.off.includes(c.method), todayKcal: k.today[c.method] ?? 0, yearKcal: k.yearKcal[c.method] ?? 0 }));
}

/** Greens and starts under glass, for the calendar's "in season" line. */
export const greensNow = (s: GameState): boolean => hasGreenhouse(s) && inGreensSeason(calendarOf(s.clock).doy);


/** A dot on the Farm tab when something needs doing now: the Food plan's most pressing line. */
export function farmAlert(game: GameState): Tone | undefined {
  const plan = foodPlan(game);
  return plan.some(p => p.tone === 'bad') ? 'bad' : plan.some(p => p.tone === 'warn') ? 'warn' : undefined;
}

/**
 * The Supplies tab's mark: the food shelf's own alert and the farm plan's. In the first month of peacetime the farm plan's red lines ("a year's
 * eating is only 40% covered") are a long-range worry, not an emergency: they show amber, so the tab agrees with the top-bar food chip and the card.
 */
export function suppliesAlert(game: GameState, food: Tone | undefined): Tone | undefined {
  const farm = farmAlert(game);
  const early = game.disaster.phase === 'peace' && game.clock.t < 30;
  const f = early && farm === 'bad' ? 'warn' : farm;
  return food === 'bad' || f === 'bad' ? 'bad' : food === 'warn' || f === 'warn' ? 'warn' : undefined;
}

/** Why the Supplies tab wears its mark, in one line for the hover card: the shelf's own alert first, else the farm plan's most pressing line of the same tone. */
export function suppliesAlertWhy(game: GameState, food: Tone | undefined): string | undefined {
  const mark = suppliesAlert(game, food);
  if (!mark) return undefined;
  if (food === mark) return food === 'bad' ? 'The family is not getting enough to eat. Open Supplies and fill the shelf.' : 'The food on hand will not last long. Open Supplies for the shelf and the shop.';
  const line = foodPlan(game).find(p => p.tone === 'bad' || p.tone === 'warn') ;
  if (!line) return undefined;
  const text = line.text.length > 150 ? `${line.text.slice(0, 147).replace(/\s+\S*$/, '')}...` : line.text;
  return `Farm plan: ${text}`;
}
