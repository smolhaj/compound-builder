import { CROPS, CROP_IDS, CYCLE, FERT, GROSS, VIGOR, type CropId } from '../../sim/crops';
import { ANIMALS, EAT, FLEECE_USD, FLOCK_CAP, LAMBS_PER_EWE, LITTER, MUTTON_KCAL, RABBIT_CAP, RABBIT_CYCLE, type Animal } from '../../sim/livestock';
import { AU, COW_CAP, COW_MILK_KCAL, GOAT_CAP, GOAT_MILK_KCAL, ILL_PER_YEAR, KID_KCAL, MEAT_KCAL, STEER_CAP, VET_USD } from '../../sim/herd';
import { BORN, PIG_CAP, WEANED, WEAN_DAYS } from '../../sim/swine';
import { DEHYDRATE_BASKETS, DISHES, FERMENT_BASKETS, METHODS, METHOD_NAME, PRESSURE_CASES, SUN_BASKETS, WATERBATH_CASES, type Method } from '../../sim/kitchen';
import { caloriesText } from '../../sim/units';
import { table } from '../md';
import { cap } from './common';

const pct = (n: number): string => `${Math.round(n * 100)}%`;
const signed = (n: number): string => (n === 0 ? 'none' : `${n > 0 ? '+' : '-'}${Math.abs(Math.round(n * 100))}% of the soil's richness`);

/** The field crops: what each gives, where it is stored and what it does to the soil. */
export function crops(): string {
  const rows = CROP_IDS.map((id: CropId) => {
    const c = CROPS[id];
    return [c.name, id === 'rest' ? 'no crop' : `${pct(c.share)} of an average crop`, id === 'rest' ? 'none' : c.dry ? 'dry store' : 'root cellar', signed(c.fert), c.legume ? 'yes' : 'no', c.note];
  });
  return table(['Crop', 'Yield', 'Kept in', 'What the harvest does to the soil', 'Legume', 'Notes'], rows);
}

/** The facts behind the field plan: rotation, soil and seed. */
export function seedAndSoil(): string {
  return [
    `- **Auto rotation:** ${CYCLE.map(c => CROPS[c].name).join(', then ')}, staggered across the fields so every year brings some of each. The Fields page can pin a field to one crop or rest it.`,
    `- **Soil:** each plot has a fertility, 1 as the soil began. The ground recovers about ${pct(FERT.recover)} a year by itself, a rest under cover-crop seed gives back ${pct(FERT.coverGain)}, and a load of manure or compost adds ${pct(FERT.manure)} or ${pct(FERT.compost)}. A crop is multiplied by 0.7 plus 0.3 times the fertility.`,
    `- **Hybrid seed** (the Shop's plain field seed) gives about ${pct(VIGOR.hybrid - 1)} more crop, but seed saved from it does not come true and yields ${pct(VIGOR.fromHybrid)} of a crop, recovering ${pct(VIGOR.regain)} a year.`,
    `- **Heirloom seed** costs more, gives an ordinary crop, and the seed you save comes true and adapts to your land by ${pct(VIGOR.adapt)} a year, up to ${pct(VIGOR.adaptCap - 1)} over.`,
    `- **No seed in the spring:** the field comes up in weeds and volunteers for about ${pct(VIGOR.volunteer)} of a crop. Harvests set aside next spring's seed first (about ${pct(GROSS - 1)} of the gross crop).`,
    '- The same crop two years running pays for it (blight in potatoes, bean beetle, wheat rust, a tired soil); a bean year before potatoes or wheat is worth about 6% more.',
  ].join('\n');
}

const ANIMAL_NOTE: Record<Animal, string> = {
  goat: `Milk (about ${caloriesText(GOAT_MILK_KCAL)} a day in milk), kids (${caloriesText(KID_KCAL)} each). At most ${GOAT_CAP} on the place.`,
  cow: `Milk (about ${caloriesText(COW_MILK_KCAL)} a day in milk, dry for about seven weeks in late winter), butter and cheese, calves. At most ${COW_CAP}.`,
  pig: `Litters of about ${BORN}, ${WEANED} weaned after ${WEAN_DAYS} days; lard from the fat. A sow, a boar or a stud fee. At most ${PIG_CAP}.`,
  steer: `Beef on the hoof, a slow feeder. At most ${STEER_CAP}.`,
  rabbit: `A litter of about ${LITTER} every ${RABBIT_CYCLE} days; fryers are quick meat. At most ${RABBIT_CAP}.`,
  sheep: `${LAMBS_PER_EWE} lambs per ewe, a fleece worth about $${FLEECE_USD}, mutton (${caloriesText(MUTTON_KCAL)} a head). At most ${FLOCK_CAP}.`,
};

/** Every kind of livestock with what it eats, gives and risks. */
export function animals(): string {
  const eat = (n: number) => (n === 0 ? 'none' : `${n} lb`);
  return table(['Animal', 'Hay a day', 'Feed a day', 'Pasture (animal units)', 'Meat a head', 'Illness a year', 'What else it gives, and limits'],
    ANIMALS.map(a => [cap(a), eat(EAT[a].hay), eat(EAT[a].feed), AU[a] === 0 ? 'none' : String(AU[a]), caloriesText(MEAT_KCAL[a]), pct(ILL_PER_YEAR[a]), ANIMAL_NOTE[a]]))
    + `\n\nA vet call costs about $${VET_USD}. Pasture feeds a limited number of animal units a year; hay covers the winter and the gaps.`;
}

/** What each kitchen method needs, by name (the capacities are the game's own constants). */
const METHOD_TEXT: Record<Method, string> = {
  canning: `Needs a house with a kitchen, a pressure canner, lids and fuel or power for the stove. About ${PRESSURE_CASES} cases of jars a day. Meat and low-acid vegetables.`,
  waterbath: `Needs a kitchen, lids and a heat source. About ${WATERBATH_CASES} case a day. High-acid fruit, pickles and jams.`,
  drying: `Screens in the sun, or a powered dehydrator. About ${SUN_BASKETS} baskets a day in the sun, ${DEHYDRATE_BASKETS} with a dehydrator. Needs dry weather in the summer.`,
  fermenting: `Needs crocks and salt. About ${FERMENT_BASKETS} baskets a day. Sauerkraut, pickles, cultured dairy.`,
  curing: 'Salt and a cool place (winter, a root cellar or a bunker store room). For meat when the weather is cold enough.',
  smoking: 'A smokehouse or smoker and wood. Smoked meat keeps for months.',
  freezing: 'A freezer on a powered cellar or house. Everything in it thaws if the power fails.',
};
export function kitchenMethods(): string {
  return table(['Way of keeping food', 'What it needs and how much it does'], METHODS.map(m => [METHOD_NAME[m], METHOD_TEXT[m]]));
}

/** The meals the kitchen can set: what each takes and how good a table it makes. */
export function dishes(): string {
  return table(['Dish', 'What it takes', 'Table quality'], DISHES.map(d => [d.name, d.hint, pct(d.q)]))
    + '\n\nThe family eats the best dish the pantry allows each day, and the table quality lifts or lowers morale.';
}
