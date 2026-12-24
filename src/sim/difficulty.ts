/**
 * Difficulty presets in one table (GDS: Cozy / Standard / Hardcore). Every
 * knob is a multiplier, 1 at Standard, read by the system it names. Standard
 * is the intended game and the bot playtest's baseline, so a knob at 1 must
 * leave a Standard run exactly as it was. Pure (tested).
 *
 *  warn       days of warning signs before the hit (disaster.ts)
 *  hunt       points added to the chance a crew finds a family hiding (encounters.hideFoundChance)
 *  raid       heads in a raiding crew (encounters.gateDay; the battle counts heads)
 *  cadence    days between visits at the gate (longer = fewer raids; encounters.cadence)
 *  wound      how hard a fight or a scavenging run hurts (battle hits on the family, encounters.wound, scavenge)
 *  storms     chance of a severe storm in a season (weatherThreats)
 *  price      how far prices climb above list in the panic and the scarcity after (disaster.priceFactor)
 *  recovery   how long the outside world takes to come back: stores, deliveries, banks, grid (disaster.fateBack)
 *  permits    days the county takes to review a permit (paperwork.reviewDays)
 *  money      the savings left after buying the land (state.newGame)
 *  adapt      0.1 / 0.3 / 1: the world learns (crews grow and come oftener against a defended place after year one; Hardcore also probes, equips, digs)
 *  wave/lull  how hard the siege waves climb (0.35 / 1 / 1.7 (Hardcore 2.2)) and the quiet between them (x1.5 / 1.3 / x0.75; sim/waves.ts; Standard 1.3 since the hamlet-hazard pass, docs/review/HAMLET_HAZARD.md)
 *  hunger     how fast hunger builds on a short ration (sim/needs.ts): Hardcore 1.3
 *  events     0.6 / 1 / 1.6: how often the small misfortunes of the day come (a toothache, a burn, a stomach bug, a baby's fever, flu in winter, bad creek water, a predator at the farm); the same dice, a longer or shorter odds (cozy 0.6, hardcore 1.6)
 *  winter     0 / 0 / 2: the first hard winter after the hit takes wood, fuel and fresh stores (Hardcore: twice as much)
 *
 * (Hardcore keeps Standard's prices and permit waits; Cozy is a little kinder on all three. Since balance pass 3 Hardcore also starts with less
 * money after the land, because the competent bot lives or dies on how much it can buy in the peace, and raid knobs alone saturate:
 * a family that holds the wall holds it at any crew size.)
 *
 * Cozy also never lets a wound or a sickness kill (see needs / battle / body; long hunger still does: starvation.ts), and
 * Hardcore is permadeath: those rules read `difficulty === 'cozy'` directly.
 */
export type Difficulty = 'cozy' | 'standard' | 'hardcore';

export interface DifficultyDef {
  /** Points added to the chance a crew finds the family hiding (0 at Standard, not a multiplier). */
  hunt: number;
  warn: number; raid: number; cadence: number; wound: number; storms: number; price: number; recovery: number; permits: number; money: number;
  /** Weight 0.1 / 0.3 / 1, not a multiplier: the world learns from a place that holds (sim/adaptive.ts: bigger, better-equipped, more frequent crews against a defended place after the first year, probing raids, more tunnelers). */
  adapt: number;
  /** Multiplier on how fast hunger builds when the ration is short (needs.ts): Hardcore starves people sooner, Standard and Cozy are the old curve. */
  hunger: number;
  /** 0, 0 or 2, a weight and not a multiplier: the first hard winter after the hit (sim/adaptive.ts: a deep freeze that burns wood and fuel, and a thaw that spoils fresh and frozen stores). */
  winter: number;
  /** Weight 0.35 / 1 / 1.7, not a multiplier: how hard the siege waves climb (sim/waves.ts crewFactor, kitLevel). */
  wave: number;
  /** Multiplier on the quiet days between waves (sim/waves.ts): longer is gentler. */
  lull: number;
  /** Multiplier on how willing a crew at the gate is to settle by talk (sim/negotiation.ts): Cozy kinder, Hardcore less, and a trap is likelier on Hardcore. */
  talk: number;
  /** Multiplier on the length of the slow climate curves (runaway heat, ice age): Cozy 1.5x as long, Hardcore 0.8x (sim/slowClimate.ts). */
  climateStretch: number;
  /** Multiplier on how deep those curves go: Cozy 0.7, Hardcore 1.2. */
  climateAmp: number;
  /** Multiplier on the daily odds of the small misfortunes (accidents, ordinary illness, predators): frequency, not cost (see `eventK`). */
  events: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyDef> = {
  cozy: { hunt: -8, warn: 1.6, raid: 0.7, cadence: 1.35, wound: 0.7, storms: 0.5, price: 0.6, recovery: 0.75, permits: 0.5, money: 1.15, adapt: 0.1, hunger: 1, winter: 0, wave: 0.35, lull: 1.5, talk: 1.12, climateStretch: 1.5, climateAmp: 0.7, events: 0.6 },
  standard: { hunt: 0, warn: 1, raid: 1, cadence: 1, wound: 1, storms: 1, price: 1, recovery: 1, permits: 1, money: 1, adapt: 0.3, hunger: 1, winter: 0, wave: 1, lull: 1.3, talk: 1, climateStretch: 1, climateAmp: 1, events: 1 },
  hardcore: { hunt: 25, warn: 0.15, raid: 1.7, cadence: 0.55, wound: 2.2, storms: 1.5, price: 1, recovery: 2.5, permits: 1, money: 0.6, adapt: 1, hunger: 1.8, winter: 2, wave: 2.2, lull: 0.75, talk: 0.85, climateStretch: 0.8, climateAmp: 1.2, events: 1.6 },
};

/**
 * Whether the raid limits hold on this level: the crew ceiling of the first two years (sim/crewCeiling.ts), the yearly thinning of the waves and the halved
 * count a second collapse opens with (sim/waves.ts). Standard and Cozy; Hardcore keeps the full climb. (Cozy joined on 2026-12-24: without them its raids climbed
 * past Standard's by years nine and ten, docs/review/balance-main.md section 6.) No difficulty on an old save is Standard.
 */
export const raidLimits = (d: { difficulty?: Difficulty } | undefined): boolean => (d?.difficulty ?? 'standard') !== 'hardcore';

/** The multiplier on the daily odds of an everyday misfortune (1 at Standard, so the same dice give the same game). */
export const eventK = (d: { difficulty?: Difficulty } | undefined): number => diffOf(d).events;

/** The table row for a run (a save from before the table has none: Standard). */
export const diffOf = (d: { difficulty?: Difficulty } | undefined): DifficultyDef => DIFFICULTY[d?.difficulty ?? 'standard'];

/** One signed percent: "+35%", "-40%", or null when it is Standard. */
const pct = (k: number): string | null => (Math.abs(k - 1) < 0.005 ? null : `${k > 1 ? '+' : '-'}${Math.round(Math.abs(k - 1) * 100)}%`);

/** Cozy's promise, as the rules keep it: `sim/starvation.ts` still lets four months of hunger kill, and a captive or old age is as real as anywhere (docs/review/balance-main.md: 8 of 44 ten-year Cozy games starved out). */
export const COZY_DEATH = 'wounds and sickness leave people weak, not dead, but months without food can still kill, the weakest first (old age, childbirth and being carried off are as real as ever)';

/** What a level changes, in plain words (the setup screen's description under the chips). Standard says so. */
export function difficultySummary(d: Difficulty): string[] {
  const k = DIFFICULTY[d], out: string[] = [];
  const add = (label: string, v: number | string | null) => { if (v) out.push(`${label} ${v}`); };
  add('warning before the hit', pct(k.warn));
  add('size of raiding crews', pct(k.raid));
  add('raids at the gate', pct(1 / k.cadence));
  add('wound severity', pct(k.wound));
  add('hunger on a short ration', pct(k.hunger));
  if (k.hunt) out.push(`a crew finds a hiding family ${Math.abs(k.hunt)} points ${k.hunt > 0 ? 'more' : 'less'} often`);
  add('severe storms', pct(k.storms));
  add('price spikes', pct(k.price));
  add('time for the outside world to return', pct(k.recovery));
  add('county permit waits', pct(k.permits));
  add('savings after the land', pct(k.money));
  if (k.adapt >= 1) out.push('after the first year the crews that come for a well-defended place are bigger, better armed and come more often, and probe the wire first');
  else if (k.adapt > 0 && d === 'standard') out.push('after the first year crews are a little bigger against a well-defended place');
  add('everyday accidents, illness and predators', pct(k.events));
  out.push(d === 'cozy' ? 'raiders come in a few small waves, weeks apart' : d === 'hardcore' ? 'raiders come in waves that climb fast, with short quiet between' : 'raiders come in waves that grow over the collapse, with quiet weeks between');
  if (k.winter) out.push(`the first winter after the hit brings a deep freeze that burns ${k.winter > 1 ? 'twice the usual' : 'the'} woodpile and fuel, then a thaw that spoils ${k.winter > 1 ? 'twice the' : ''} fresh and frozen food`.replace('  ', ' '));
  if (d === 'standard') out.push('once each, a neighbor pulls a person back from hunger, thirst, cold or a wound that would have killed them, and leaves a sack of staples and a little medicine');
  if (d === 'cozy') out.push(COZY_DEATH);
  if (d === 'hardcore') out.push('permadeath');
  return out.length ? out : ['the intended game'];
}
