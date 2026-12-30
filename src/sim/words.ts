/**
 * Counting words for player-facing text (pure, tested). One place for "1 day / 2 days", "a, b and c" and the
 * singular of a material that is named in the plural ("1 snares", "1 doors, windows & hardware" were QA run 5).
 * Build every "N things" string with these instead of `${n} things`.
 */
import type { MaterialId } from './materials';

const IRREGULAR: Record<string, string> = { person: 'people', child: 'children', man: 'men', woman: 'women', foot: 'feet', mouse: 'mice', loaf: 'loaves', knife: 'knives', calf: 'calves', wolf: 'wolves', sheep: 'sheep', fish: 'fish' };

/** The plural of a regular English noun ("day" -> "days", "box" -> "boxes", "pantry" -> "pantries", "person" -> "people"). */
export function pluralOf(one: string): string {
  const i = one.lastIndexOf(' ') + 1, head = one.slice(0, i), w = one.slice(i), irr = IRREGULAR[w.toLowerCase()];
  if (irr) return head + (w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase() ? irr[0].toUpperCase() + irr.slice(1) : irr);
  if (/[^aeiou]y$/i.test(w)) return head + w.slice(0, -1) + 'ies';
  if (/(s|x|z|ch|sh)$/i.test(w)) return head + w + 'es';
  return head + w + 's';
}

/** "1 day", "2 days", "0 days": the count and its noun. `many` overrides the regular plural. A fraction below 2 other than exactly 1 is plural ("1.5 days"). */
export function pluralize(n: number | string, one: string, many?: string): string {
  return `${typeof n === 'string' ? n : fmtCount(n)} ${Number(n) === 1 ? one : many ?? pluralOf(one)}`;
}

/** A count of days held to what a player can read: whole days up to 999, then "999+" (a year of food is already "plenty"; 5,841 days is noise). */
export function daysCapped(n: number): string {
  if (!Number.isFinite(n) || Math.round(n) >= 999) return '999+';
  return n < 1 ? '<1' : String(Math.round(n));
}

/** "4 days", "1 day" or "999+ days": a day count for a sentence, capped like the top bar. */
export function daysPhrase(n: number): string {
  const t = daysCapped(n);
  return `${t} ${t === '1' ? 'day' : 'days'}`;
}

/** The singular of a counted phrase written in the plural ("cans of food" -> "can of food", "med kits" -> "med kit", "sheep" -> "sheep"): the head noun before " of ", else the last word. */
export function singularPhrase(many: string): string {
  const at = many.indexOf(' of '), head = at >= 0 ? many.slice(0, at) : many, tail = at >= 0 ? many.slice(at) : '';
  const i = head.lastIndexOf(' ') + 1, w = head.slice(i);
  const one = /ies$/i.test(w) ? w.slice(0, -3) + 'y' : /(ss|us)$/i.test(w) || !/s$/i.test(w) ? w : /(ches|shes|xes|zes|sses)$/i.test(w) ? w.slice(0, -2) : w.slice(0, -1);
  return head.slice(0, i) + one + tail;
}

/** "1 can of food", "3 cans of food": the count with the phrase in its singular when it is exactly 1 (`many` is the plural phrase). */
export function countOf(n: number, many: string): string {
  return `${fmtCount(n)} ${n === 1 ? singularPhrase(many) : many}`;
}

/** Just the noun that goes with `n` ("day" / "days"), for strings that format the number their own way. */
export function nounFor(n: number, one: string, many?: string): string {
  return n === 1 ? one : many ?? pluralOf(one);
}

/** "is" or "are" for a count. */
export const isAre = (n: number): string => (n === 1 ? 'is' : 'are');

/** A whole number gets thousands separators; a fraction keeps one decimal at most. */
function fmtCount(n: number): string {
  if (Number.isInteger(n)) return Math.abs(n) >= 10_000 ? n.toLocaleString('en-US') : String(n);
  return String(Math.round(n * 10) / 10);
}

/** "a", "a and b", "a, b and c". */
export function listText(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** How long something lasted, in the unit that reads right: "40 days", "18 months", "3 years" (never "1 year" for a year and a half). */
export function spanText(days: number): string {
  const d = Math.max(1, Math.round(days));
  if (d < 90) return pluralize(d, 'day');
  if (d < 730) return pluralize(Math.round(d / 30.4), 'month');
  return pluralize(Math.floor(d / 365), 'year');
}

/** "a, b and c", and past `cap` items "a, b, c and 4 more" (a long order reads as a sentence, not a comma salad). */
export function listCapped(items: readonly string[], cap = 3): string {
  if (items.length <= cap) return listText(items);
  return `${items.slice(0, cap).join(', ')} and ${items.length - cap} more`;
}

/**
 * How a material reads after a count: [one, many]. Only the ones whose store name is a plural, a mass of parts or an
 * acronym need an entry or a bulk good counted by the bundle, yard, pallet or roll; the rest is a thing you count ("water tank") and takes a plain plural past one.
 */
export const MATERIAL_WORDS: Partial<Record<MaterialId, readonly [string, string]>> = {
  // bulk goods by the unit the yard sells them in (sim/materials.ts `unit`): "200 lumber" is 200 bundles of about 50 boards
  lumber: ['bundle of lumber', 'bundles of lumber'],
  concrete: ['cubic yard of concrete', 'cubic yards of concrete'],
  fieldstone: ['pallet of fieldstone', 'pallets of fieldstone'],
  roofing: ['bundle of metal roofing', 'bundles of metal roofing'],
  rebar: ['bundle of rebar', 'bundles of rebar'],
  wire: ['roll of fence wire', 'rolls of fence wire'],
  cable: ['100 ft roll of cable', '100 ft rolls of cable'],
  membrane: ['roll of waterproofing membrane', 'rolls of waterproofing membrane'],
  faraday_mesh: ['roll of Faraday mesh', 'rolls of Faraday mesh'],
  poly_film: ['roll of greenhouse film', 'rolls of greenhouse film'],
  spoil: ['cubic yard of dug earth', 'cubic yards of dug earth'],
  excavator: ['day of excavator hire', 'days of excavator hire'],
  drilling: ['drilled well bore', 'drilled well bores'],
  fuel: ['can of fuel', 'cans of fuel'],
  fresh: ['basket of fresh food', 'baskets of fresh food'],
  frozen: ['pack of freezer meat', 'packs of freezer meat'],
  hay: ['bale of hay', 'bales of hay'],
  feed: ['bag of livestock feed', 'bags of livestock feed'],
  fish_feed: ['bag of fish feed', 'bags of fish feed'],
  kibble: ['bag of dog food', 'bags of dog food'],
  manure: ['load of manure', 'loads of manure'],
  compost: ['load of compost', 'loads of compost'],
  hygiene: ['month of hygiene supplies', 'months of hygiene supplies'],
  water_bleach: ['gallon of plain bleach', 'gallons of plain bleach'],
  beeswax: ['pound of beeswax', 'pounds of beeswax'],
  seed: ['quarter acre of hybrid seed', 'quarter acres of hybrid seed'],
  seed_heirloom: ['quarter acre of heirloom seed', 'quarter acres of heirloom seed'],
  seed_saved: ['quarter acre of saved seed', 'quarter acres of saved seed'],
  seed_cover: ['field of cover-crop seed', 'fields of cover-crop seed'],
  penstock: ['length of penstock pipe', 'lengths of penstock pipe'],
  firewood: ['face cord of firewood', 'face cords of firewood'],
  antibiotics: ['course of antibiotics', 'courses of antibiotics'],
  hardware: ['door and window kit', 'door and window kits'],
  pipe: ['coil of PEX pipe', 'coils of PEX pipe'],
  fixtures: ['set of plumbing fixtures', 'sets of plumbing fixtures'],
  snares: ['dozen snares', 'dozen snares'],
  crocks: ['fermenting crock', 'fermenting crocks'],
  solar_panel: ['solar panel', 'solar panels'],
  battery: ['battery', 'batteries'],
  batteries: ['battery', 'batteries'],
  fruit_trees: ['fruit tree', 'fruit trees'],
  seedlings: ['bundle of hedge whips', 'bundles of hedge whips'],
  logs: ['log', 'logs'],
  staples: ['bag of bulk staples', 'bags of bulk staples'],
  meds: ['medical kit', 'medical kits'],
  ifak: ['first aid kit', 'first aid kits'],
  canned: ['case of canned food', 'cases of canned food'],
  cameras: ['security camera', 'security cameras'],
  radios: ['GMRS radio', 'GMRS radios'],
  floodlights: ['motion floodlight', 'motion floodlights'],
  sandbags: ['sandbag', 'sandbags'],
  window_bars: ['set of window bars', 'sets of window bars'],
  ground_sensor: ['ground sensor', 'ground sensors'],
  tripwire: ['tripwire alarm', 'tripwire alarms'],
  traps: ['trap or bait station', 'traps and bait stations'],
  manuals: ['how-to manual', 'how-to manuals'],
  maple_taps: ['maple tap', 'maple taps'],
  trap_line: ['trap line', 'trap lines'],
  spring_box: ['spring box', 'spring boxes'],
  sow: ['sow', 'sows'],
  boar: ['boar', 'boars'],
  lids_reuse: ['sleeve of reusable lids', 'sleeves of reusable lids'],
  hive_supplies: ['set of hive supplies', 'sets of hive supplies'],
  medical_books: ['medical book', 'medical books'],
  paperbacks_bag: ['bag of used paperbacks', 'bags of used paperbacks'],
  picture_books: ['picture book', 'picture books'],
  blackout_curtains: ['set of blackout curtains', 'sets of blackout curtains'],
  gen_baffles: ['set of generator baffles', 'sets of generator baffles'],
  vehicle_parts: ['vehicle part kit', 'vehicle part kits'],
  trellis_gates: ['security gate', 'security gates'],
  grenades: ['hand grenade', 'hand grenades'],
  rpg_rounds: ['launcher round', 'launcher rounds'],
  window_shutters: ['steel roll-down shutter', 'steel roll-down shutters'],
  ballistic_panels: ['ballistic window panel', 'ballistic window panels'],
  tilapia_fry: ['tilapia fingerling', 'tilapia fingerlings'],
  trout_fry: ['trout fingerling', 'trout fingerlings'],
  crayfish_stock: ['crayfish breeder', 'crayfish breeders'],
  lids: ['canning lid', 'canning lids'],
  games: ['game', 'games'],
  novels: ['paperback', 'paperbacks'],
  toys: ['toy', 'toys'],
  water_jugs: ['jug of drinking water', 'jugs of drinking water'],
  water_filter: ['gravity water filter', 'gravity water filters'],
  plate_carrier: ['plate carrier', 'plate carriers'],
};

/** Goods whose store name is one whole thing: "2 water tanks", never "2 water tank". */
const COUNTED: ReadonlySet<MaterialId> = new Set<MaterialId>(['container', 'generator', 'tank', 'septic_tank', 'blast_door', 'greenhouse_kit', 'canner', 'dehydrator', 'grain_mill', 'cow', 'goat', 'pig', 'steer', 'rabbit', 'dog', 'puppy', 'cat', 'dogbed', 'doghouse', 'cane', 'helmet', 'steel_door', 'security_door', 'tent', 'sleeping_bag', 'bugout_bag', 'blast_valve', 'egress_hatch', 'passage_hatch', 'vet_kit', 'cheese_kit', 'dental_kit', 'midwife_kit', 'jon_boat', 'gun_safe', 'gun_cleaning', 'sw_radio', 'wind_turbine', 'water_trailer', 'aqua_kit', 'bee_nuc', 'modular_unit']);

/** "1 door and window kit", "3 door and window kits", "1 snare dozen": a count of a material as a person says it. `name` is the store name, used when the material needs no special wording. */
export function materialCount(id: MaterialId, n: number, name: string, text = String(Math.round(n * 10) / 10)): string {
  const w = MATERIAL_WORDS[id];
  if (!w) return `${text} ${text === '1' || !COUNTED.has(id) ? name.toLowerCase() : pluralOf(name.toLowerCase())}`;
  return `${text} ${text === '1' ? w[0] : w[1]}`;
}

/**
 * Family names. "Ortiz" -> "Ortizes", "Bauer" -> "Bauers", "Marsh" -> "Marshes", "Cross" -> "Crosses" (names ending in s, x, z, ch or sh take -es).
 * Use these for every "the Ortizes" in text; never `${last}s`.
 */
export const pluralSurname = (last: string): string => (/(s|x|z|ch|sh)$/i.test(last) ? `${last}es` : `${last}s`);

/** "the Ortizes'", "Tom's": a name before the thing it owns. */
export const possessive = (n: string): string => (/s$/.test(n) ? `${n}'` : `${n}'s`);

/** The singular of a family name that may be stored as a plural: "the Ortizes", "the Ortizs" (older saves), "the Hendersons", "the Running Horses" -> "Ortiz", "Ortiz", "Henderson", "Running Horse". */
export function singularSurname(stored: string): string {
  const base = stored.replace(/^the /i, '');
  if (/(ss|x|z|ch|sh)es$/i.test(base)) return base.slice(0, -2);
  return base.replace(/s$/, '');
}

/** "the Ortizes" for any stored neighbor name, old or new. */
export const familyLabel = (stored: string): string => `the ${pluralSurname(singularSurname(stored))}`;
