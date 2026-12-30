/**
 * Seasonal encounters and chains (docs/DECISIONS.md 2026-12-01). The gate used to see the same few kinds (looters, a gang, an arrival, a
 * trader, refugees) at any time of year. Now the calendar and the region put their own people on the county road:
 *
 *   fall     harvest hands asking for work; hunters at the property line (and, if they were turned off, poachers back with a spotlight)
 *   winter   a family on foot in the cold
 *   spring   the county road washed out below a neighbor's place
 *   summer   a peddler's wagon, late in the season
 *
 * Encounters carry state forward: a peddler you dealt fairly with comes back next summer with goods or a rumor; the family you turned
 * away is seen again; the neighbor you helped (or left alone) with a washed-out road remembers; the hands you hired come back for the
 * next harvest; the hunters you let in return with a quarter of venison. Each card has two to four answers, each with its cost stated.
 *
 * Rules kept: rolls are deterministic in (seed, day, card); Cozy is gentle (no theft, no hurt); the dome rule holds (a standing, powered
 * arcology: outside strangers cannot take or hurt anything under the shell, sim/domeShelter.ts); the card reaches the gate on the road
 * like any other (sim/roadLead.ts); rumors go into what the family has heard (sim/radio.ts, checked by scouting, sim/rumors.ts); a
 * neighbor's goodwill moves their disposition and the ledger (sim/neighborLedger.ts). Pure; the card's words live here.
 */
import { mulberry32 } from './rng';
import { dayIndex, calendarOf, type GameState } from './state';
import type { Encounter, Outcome, Stance } from './encounters';
import type { RegionId } from './regions';
import { MATERIALS, type MaterialId, type Stock } from './materials';
import type { Heard, RadioState, RumorKind } from './radio';
import { domeImmune } from './domeShelter';
import { recordFavor } from './neighborLedger';
import { familyLabel, materialCount, countOf, pluralize, possessive } from './words';
import { diffOf } from './difficulty';
import { readKit } from './tools';
import { CATS, resolveLetGo, resolveStray, strayWelcome } from './catCare';
import { answerApprentice, answerCourtship } from './familyChoices';
import { buildFolk, folkOpts, folkWeights, isFolk, folkTake, resolveFolk, type FolkId } from './folkChains';
import { ownBarn } from './barnWords';

export type SeasonalId =
  | 'harvest_hands' | 'winter_walkers' | 'washout' | 'peddler' | 'fall_hunters'
  | 'hands_return' | 'walkers_again' | 'neighbor_calls' | 'peddler_returns' | 'hunters_return'
  // content depth (2026-12-01): three more region-flavored cards, two seasonal extras and one chain return
  | 'seed_swap' | 'wandering_smith' | 'barn_raising' | 'ice_cutters' | 'bee_swarm' | 'smith_returns'
  // mid-game variety (2026-12-05): six more cards so a year of peace does not show the same four twice
  | 'stray_heifer' | 'canning_bee' | 'woodcutters' | 'first_frost' | 'road_fiddlers' | 'stuck_truck'
  // cats (2026-12-09): a stray at the barn, and the hard card for a pet that is suffering (sim/catCare.ts)
  | 'stray_cat' | 'pet_letgo'
  // the quiet years (2026-12-29): a say in a grown child's courtship, and what a child of 14 learns (sim/familyChoices.ts)
  | 'courtship' | 'apprentice'
  // neighbor and stranger chains (2026-12-08, sim/folkChains.ts, Standard only)
  | FolkId;

/** What the card shows: the kind, one line per answer ([name, what it costs and gets]); the last answer always declines. */
export interface SeasonalCard {
  id: SeasonalId;
  kicker: string;
  opts: Array<[string, string]>;
  /** The party is walking up the road (otherwise it comes in a vehicle). */
  foot?: boolean;
  /** The neighbor household the card is about, or the name the chain carries. */
  nid?: string;
  who?: string;
  /** For a card that came out of a chain: the turn it took (how it was left the first time). */
  mood?: 'good' | 'bad';
  /** A goods trade the card offers (peddler). */
  deal?: { brings: Partial<Stock>; wants: Partial<Stock> };
  /** What each answer of the apprentice card stands for, in the order of the buttons (the last, leave it, has none). */
  picks?: import('./familyChoices').CallingPick[];
}

export interface ChainEntry { id: SeasonalId; due: number; nid?: string; who?: string; mood: 'good' | 'bad'; deal?: SeasonalCard['deal'] }
export interface SeasonalState {
  /** The next day a seasonal card may be rolled. */
  next: number;
  chains: ChainEntry[];
  /** How many of each kind have come (the variety harness and the chronicle read it). */
  seen: Partial<Record<SeasonalId, number>>;
  /** The day each kind last came (rolled cards only): a kind that came lately is rolled far less often, so a year of peace shows variety. Save v133; absent: none yet. */
  last?: Partial<Record<SeasonalId, number>>;
}

/** Tuning, in one place. */
export const SEASONAL = {
  /** A switch for the before/after variety harness: false = the old table only. */
  enabled: true,
  /** Days between seasonal cards: min, spread. */
  GAP: 22, SPREAD: 30,
  /** A chain card not answered within this many days of its due day is dropped. */
  STALE: 25,
  /** Days after the hit before the first card: the first weeks are the crisis itself. */
  SETTLE: 45,
  /** A kind that came within this many days is rolled at RECENT_K of its weight (it still comes when it is the only kind in season). */
  RECENT_DAYS: 300, RECENT_K: 0.15,
  /** Peace-year road visits (docs/depth/cozy_years.md): the first is no sooner than this day, and the gap between visits is this many times longer than after the hit. */
  PEACE_FROM: 30, PEACE_GAP_K: 2.2,
  /** The longest gap between two road visits in peace (docs/depth/quiet_spells.md): the slow tail on Cozy used to run to 154 days. */
  PEACE_MAX: 105,
  /** In peace a road visit waits until this many days after the last visitor of any kind (a relative, a neighbor), so the quiet is shared out and two cards do not come together. */
  PEACE_APART: 12,
} as const;
/** The switch the before/after harnesses flip (SEASONAL_OFF=1 in a Node run turns the new cards off). */
export const SEASONAL_SWITCH = { on: !((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.SEASONAL_OFF === '1') };

/**
 * The quiet between eras (mid-game review, docs/review/MID_GAME.md): once the first era has closed, the next hit is months or years off and
 * the gate used to hold no card at all, so a settled place saw only the weekly ask for up to four years. The county road's seasonal visitors
 * (never a raid, a wave or a threat) come through that quiet too. Before the first hit nothing changes.
 */
export const quietBetweenEras = (s: GameState): boolean => (s.lineage?.era ?? 1) >= 2 && (!s.disaster.kind || s.clock.t < s.disaster.hitAt);

/**
 * Peace-year road visits (docs/depth/cozy_years.md). The gate used to be shut to every seasonal card until the collapse (or era 2), so years 1 to 3
 * of a Cozy or Standard game brought no trader, no stranger and no work crew up the road. Now the low-stakes ones come, slowly (never a hostile
 * party, never the neighbor and stranger chains), while the law works and the warning signs are not up. Hardcore had none, which left spells of 317 to
 * 559 days with nobody at the gate before its first hit; it now sees the same visitors at Standard's pace (docs/depth/quiet_spells.md).
 */
export const PEACE_SAFE: ReadonlySet<SeasonalId> = new Set<SeasonalId>([
  'peddler', 'peddler_returns', 'seed_swap', 'wandering_smith', 'smith_returns', 'harvest_hands', 'hands_return', 'canning_bee', 'woodcutters',
  'road_fiddlers', 'stuck_truck', 'bee_swarm', 'ice_cutters', 'first_frost',
]);
export const peaceRoadOpen = (s: GameState): boolean =>
  s.disaster.phase === 'peace' && s.disaster.tracks.law >= 0.5 && dayIndex(s.clock.t) >= SEASONAL.PEACE_FROM && !quietBetweenEras(s);

export const STANCE_OF_OPT: readonly Stance[] = ['opt_a', 'opt_b', 'opt_c', 'opt_d'];
/** The answer an encounter's stance picks (the last answer is `turn_away`). */
export const optIndex = (e: Pick<Encounter, 'seasonal'>, stance: Stance): number => {
  const n = e.seasonal?.opts.length ?? 0;
  return stance === 'turn_away' ? n - 1 : STANCE_OF_OPT.indexOf(stance);
};

export const seasonalOf = (s: GameState): SeasonalState => ((s.gate.seasonal ??= { next: -1, chains: [], seen: {} }));

// ── tables ──────────────────────────────────────────────────────────────

/** [harvest hands, winter walkers, washout, peddler, hunters]: how much each region sees of each (1 = the base rate). */
const REGION_WEIGHT: Record<RegionId, [number, number, number, number, number]> = {
  mountain_west: [0.6, 1.2, 0.7, 1.0, 1.3], appalachia: [1.0, 1.0, 1.4, 1.0, 1.4], desert: [0.4, 0.3, 0.9, 1.2, 0.5],
  north_woods: [0.5, 1.5, 0.8, 0.8, 1.5], plains: [1.5, 1.2, 0.7, 1.0, 0.8], pnw: [0.7, 0.7, 1.5, 0.9, 1.2],
  upper_midwest: [1.5, 1.4, 1.0, 0.9, 1.1], new_england: [0.8, 1.2, 1.2, 1.0, 1.2], ozarks: [1.1, 0.8, 1.3, 1.1, 1.3],
  hill_country: [1.0, 0.5, 1.3, 1.2, 1.1], rust_belt: [0.8, 1.3, 1.0, 1.0, 0.8],
};
const CROP: Partial<Record<RegionId, string>> = { plains: 'the wheat', upper_midwest: 'the corn and beans', appalachia: 'the apples and tobacco', new_england: 'the apples', pnw: 'the hops and apples', ozarks: 'the hay', hill_country: 'the hay and pecans', mountain_west: 'the hay', north_woods: 'the potatoes', rust_belt: 'the sweet corn', desert: 'the melons' };
const FLOOD: Partial<Record<RegionId, string>> = { desert: 'a flash flood took out the dip in the road', hill_country: 'a flash flood took out the low-water crossing', pnw: 'the rain took out the culvert', appalachia: 'the creek took the road at the ford', mountain_west: 'the snowmelt took out the culvert' };

type BaseId = 'harvest_hands' | 'winter_walkers' | 'washout' | 'peddler' | 'fall_hunters';
type ExtraId = 'seed_swap' | 'wandering_smith' | 'barn_raising' | 'ice_cutters' | 'bee_swarm' | 'stray_heifer' | 'canning_bee' | 'woodcutters' | 'first_frost' | 'road_fiddlers' | 'stuck_truck' | 'stray_cat';
const DAY_RANGE: Record<BaseId | ExtraId, [number, number]> = {
  harvest_hands: [240, 320], winter_walkers: [335, 424], washout: [60, 150], peddler: [190, 262], fall_hunters: [268, 345],
  seed_swap: [40, 100], wandering_smith: [275, 335], barn_raising: [150, 205], ice_cutters: [366, 425], bee_swarm: [125, 175],
  stray_heifer: [95, 150], canning_bee: [205, 262], woodcutters: [262, 320], first_frost: [255, 300], road_fiddlers: [352, 425], stuck_truck: [50, 100], stray_cat: [0, 400],
};
/** How much each region sees of each extra card (1 where unlisted). Ice is cut where ponds freeze hard; swarms and barn-raisings are everywhere. */
const EXTRA_WEIGHT: Record<ExtraId, Partial<Record<RegionId, number>>> = {
  seed_swap: { appalachia: 1.5, ozarks: 1.4, new_england: 1.3, desert: 0.6, rust_belt: 0.7 },
  wandering_smith: { appalachia: 1.3, ozarks: 1.3, mountain_west: 1.2, plains: 1.2, rust_belt: 0.5, pnw: 0.8 },
  barn_raising: { plains: 1.5, upper_midwest: 1.5, new_england: 1.3, appalachia: 1.2, desert: 0.5, rust_belt: 0.4 },
  ice_cutters: { north_woods: 1.7, upper_midwest: 1.5, new_england: 1.5, mountain_west: 1.2, appalachia: 0.6, ozarks: 0.3, hill_country: 0, desert: 0, pnw: 0.3, plains: 0.8, rust_belt: 0.7 },
  bee_swarm: { pnw: 1.2, new_england: 1.1, desert: 0.5, mountain_west: 0.7 },
  stray_heifer: { plains: 1.4, upper_midwest: 1.3, appalachia: 1.3, ozarks: 1.3, new_england: 1.2, desert: 0.3, rust_belt: 0.4 },
  canning_bee: { appalachia: 1.4, ozarks: 1.4, new_england: 1.2, hill_country: 1.2, upper_midwest: 1.2, desert: 0.6, rust_belt: 0.7 },
  woodcutters: { north_woods: 1.6, appalachia: 1.3, mountain_west: 1.3, new_england: 1.3, pnw: 1.3, upper_midwest: 1.2, plains: 0.4, desert: 0.2 },
  first_frost: { desert: 0.2, hill_country: 0.4, pnw: 0.7, north_woods: 1.3, upper_midwest: 1.2, mountain_west: 1.2 },
  road_fiddlers: { appalachia: 1.5, ozarks: 1.4, hill_country: 1.2, new_england: 1.1, rust_belt: 0.8 },
  stray_cat: {},
  stuck_truck: { mountain_west: 1.3, north_woods: 1.3, upper_midwest: 1.3, new_england: 1.3, pnw: 1.2, hill_country: 0.3, desert: 0 },
};
const EXTRA: readonly ExtraId[] = ['seed_swap', 'wandering_smith', 'barn_raising', 'ice_cutters', 'bee_swarm', 'stray_heifer', 'canning_bee', 'woodcutters', 'first_frost', 'road_fiddlers', 'stuck_truck', 'stray_cat'];
const inRange = (doy: number, [a, b]: [number, number]) => (doy >= a && doy <= b) || (b > 365 && doy + 365 <= b);

/** Trouble costs more on a harder level; Cozy has none (no theft, no hurt). */
const trouble = (s: GameState): number => ({ cozy: 0, standard: 1, hardcore: 1.4 })[s.disaster.difficulty ?? 'standard'];
/** The law is gone: dollars no longer buy what barter does. */
const barter = (s: GameState): boolean => s.disaster.tracks.law < 0.5;

const rngFor = (s: GameState, day: number, tag: number) => mulberry32(s.seed * 7109 + day * 31 + tag * 977 + 11);
const hashId = (id: string): number => { let h = 7; for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0; return h; };

const goods = (what: Partial<Stock>): string => (Object.entries(what) as Array<[MaterialId, number]>).filter(([, n]) => n > 0).map(([k, n]) => (k === 'hardware' ? pluralize(n, 'hardware kit') : materialCount(k, n, MATERIALS[k].name))).join(', ');   // (these cards' own words say "hardware kits")
const has = (s: GameState, what: Partial<Stock>): boolean => { const ok = (Object.entries(what) as Array<[keyof Stock, number]>).every(([k, n]) => s.stock[k] >= n); if (!ok) lacked ??= what; return ok; };
/** What the last trial answer asked for and did not find (`seasonalShort`). */
let lacked: Partial<Stock> | null = null;
const takeAll = (s: GameState, what: Partial<Stock>): void => { for (const [k, n] of Object.entries(what) as Array<[keyof Stock, number]>) s.stock[k] = Math.max(0, s.stock[k] - n); };
const giveAll = (s: GameState, what: Partial<Stock>): void => { for (const [k, n] of Object.entries(what) as Array<[keyof Stock, number]>) s.stock[k] += n; };
const out = (title: string, text: string, tone: Outcome['tone'], lines: string[] = []): Outcome => ({ title, text, tone, lines });

const homeNeighbors = (s: GameState) => s.neighbors.filter(n => n.status === 'home');
const nameOf = (s: GameState, id?: string): string => { const n = s.neighbors.find(x => x.id === id); return n ? familyLabel(n.name) : 'the neighbors'; };
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

// ── rumors a stranger leaves ────────────────────────────────────────────

const RUMOR_POOL: Array<[RumorKind, string]> = [
  ['raiders', 'a crew has been working the farms past the river, taking what they can carry'],
  ['relief', 'the county is handing out water and rice at the fairgrounds on Saturdays'],
  ['checkpoint', 'there is a roadblock at the bridge, and they turn people back'],
  ['city', 'the feed store in town has fuel under the counter, for the right price'],
  ['travelers', 'a long line of people on foot is coming up the valley road'],
  ['poison', 'somebody says the creek below the mill is fouled'],
];
/** Put a stranger's word into what the family has heard, true with the stated chance; returns the line for the card. */
export function leaveRumor(s: GameState, who: string, pTrue: number, tag: number): string {
  const day = dayIndex(s.clock.t), r = rngFor(s, day, 400 + tag);
  const [kind, text] = RUMOR_POOL[Math.floor(r() * RUMOR_POOL.length)];
  const st: RadioState = (s.radio ??= { warnedUntil: -1, bonus: 0, truths: 0, rumors: 0 });
  const h: Heard = { id: `sz${day}-${tag}`, day, text: `${who} says ${text}.`, kind, truth: r() < pTrue, status: 'open' };
  const list = (st.heard ??= []);
  if (!list.some(x => x.id === h.id)) { list.push(h); if (list.length > 8) list.splice(0, list.length - 8); }
  return `${who} left a word: "${text}." Worth checking (a scout can).`;
}

// ── making the cards ────────────────────────────────────────────────────

const money = (s: GameState, dollars: number, instead: Partial<Stock>): string =>
  barter(s) ? goods(instead) : `$${dollars}`;

/** The card for a seasonal kind, as an encounter set up for the gate. */
function build(s: GameState, id: SeasonalId, day: number, enc: Pick<ChainEntry, 'nid' | 'who' | 'mood' | 'deal'>, r: () => number): Encounter {
  if (isFolk(id)) return buildFolk(s, id, day, enc, r);
  const base = (title0: string, dossier0: string[], size: number, card0: Omit<SeasonalCard, 'id'>, wants?: Partial<Stock>): Encounter => {
    const own = (t: string) => ownBarn(s, t), title = own(title0), dossier = dossier0.map(own), card = { ...card0, opts: card0.opts.map(([n, d]) => [own(n), own(d)] as [string, string]) };   // (a place with no barn never offers a night in it)
    const stances: Stance[] = [...STANCE_OF_OPT.slice(0, card.opts.length - 1), 'turn_away'];
    return { id: `e${s.nextId++}`, kind: 'seasonal', day, title, dossier, size, armed: false, strength: 0, stances, ...(wants ? { wants } : {}), seasonal: { id, ...card } } as Encounter;
  };
  const region = s.site.region;
  switch (id) {
    case 'harvest_hands': {
      const n = 3 + Math.floor(r() * 3);
      return base('Harvest hands at the gate', [`${n} people walking the county road with bedrolls, asking at every farm if anyone needs hands for ${CROP[region] ?? 'the harvest'}.`, `They look like they have done this before. They are watching your ${s.structures.some(x => x.kind === 'field' && x.finishedAt !== null) ? 'fields' : 'garden'}.`], n, {
        kicker: 'Work for the season', foot: true,
        opts: [
          ['Hire them for the week', `Costs ${money(s, 120, { canned: 4 })} in wages and 6 cases of canned food for their meals. Gets about 14 baskets of fresh food and 2 bags of staples brought in, and they will remember you next harvest.`],
          ['Take two for a day, meals only', 'Costs 3 cases of canned food. Gets about 6 baskets of fresh food in. They move on tomorrow.'],
          ['A hot meal and the road', 'Costs 1 case of canned food. They tell you what they have seen on the road.'],
          ['Tell them no', 'Costs nothing. They go on to the next farm.'],
        ],
      });
    }
    case 'winter_walkers': {
      const n = 3 + Math.floor(r() * 3), hit = !!s.disaster.kind && s.clock.t >= s.disaster.hitAt;
      return base(hit ? 'A family walking out of the snow' : 'A family stalled on the county road', [hit ? `${n} people on foot in the cold, a child on a sled, asking if they can warm up. Nobody has a coat that fits the weather.` : `${n} people from a car in the ditch half a mile down, walking in the cold. The phone has no signal out here.`, 'They are cold and quiet. They are not asking for much.'], n, {
        kicker: 'In the cold', foot: true,
        opts: [
          ['Bring them in for the night', 'Costs 5 cases of canned food and 4 face cords of firewood. They sleep by the stove and leave in the morning. They will remember it.'],
          ['Blankets and food at the fence', 'Costs 2 cases of canned food and 1 face cord of firewood. They warm up and walk on.'],
          [hit ? 'Point them to a neighbor\'s place' : 'Point them toward town', hit ? 'Costs nothing. A neighbor\'s patience, perhaps: it is their door they will knock on.' : 'Costs nothing, and the road is long. They may be seen again.'],
          ['Send them on', 'Costs nothing, and the family will carry it. You may see them again.'],
        ],
      });
    }
    case 'washout': {
      const home = homeNeighbors(s);
      const n = home.length ? home[Math.floor(r() * home.length)] : null;
      const who = n ? familyLabel(n.name) : 'the neighbors';
      return base(`The road is out below ${who}`, [`${cap(who)} are cut off: ${FLOOD[region] ?? 'the spring runoff took out the culvert'}, and the ditch is running over the road. They have been shoveling since dawn and the truck cannot get through.`, 'They have not asked. You can see them from the ridge.'], n?.members ?? 2, {
        kicker: 'After the rain', nid: n?.id, who,
        opts: [
          ['Send a crew with shovels and gravel', 'Costs 2 hardware kits and 3 bundles of lumber and a morning of someone\'s back (a small chance of a strain). They will not forget it.'],
          ['Lend the truck and a chain', 'Costs 2 cans of fuel. They pull the culvert out themselves.'],
          ['Radio the county', 'Costs nothing. The road crew comes in days, if at all.'],
          ['Leave it to them', 'Costs nothing now. They notice who came.'],
        ],
      });
    }
    case 'peddler': {
      const brings: Partial<Stock> = [{ hardware: 3 }, { meds: 2 }, { fuel: 3 }, { staples: 1 }][Math.floor(r() * 4)];
      const wants: Partial<Stock> = [{ canned: 3 }, { firewood: 3 }, { fresh: 8 }][Math.floor(r() * 3)];
      return base(barter(s) ? 'A tinker with a loaded handcart' : 'A peddler\'s wagon on the county road', ['An old man with a wagon of pots, tools, jars and odds and ends, working the farms before the weather turns.', `Offers ${goods(brings)} for ${goods(wants)}.`], 1, {
        kicker: 'Late summer, on the road', deal: { brings, wants },
        opts: [
          ['Swap at his price', `Costs ${goods(wants)}. Gets ${goods(brings)}.`],
          ['Supper and news', 'Costs 2 cases of canned food. He tells you what he has heard on the roads, and he remembers a fair table.'],
          ['Wave him on', 'Costs nothing.'],
        ],
      }, wants);
    }
    case 'fall_hunters': {
      return base('Hunters at the property line', ['Two men in orange vests with rifles and a truck on the fire road, asking about the back forty. Or already on it.', 'The season is open, and your timber borders public land.'], 2, {
        kicker: 'Hunting season',
        opts: [
          ['Let them hunt for a share', 'Costs a share of the kill. Gets about 10 baskets of fresh food. They will remember it, for good or for worse.'],
          ['Warn them off, politely', 'Costs nothing if it works (it depends on your best talker). If it does not, they take a deer off your ground.'],
          ['Send them to the public land', 'Costs nothing. They go.'],
        ],
      });
    }
    case 'seed_swap': {
      const home = homeNeighbors(s), n = home.length ? home[Math.floor(r() * home.length)] : null, who = n ? familyLabel(n.name) : 'an old woman from up the valley';
      return base('A seed swap at the gate', [`${cap(who)} came down the road with a shoebox of paper twists, each marked in pencil with a name and a year: a bean that has been in the family since the 1930s, a squash nobody sells, a tomato from a grandmother.`, 'They are not selling. They are looking for somebody who will keep the line going, and who has a kind of their own to trade.'], 2, {
        kicker: 'Late winter, a box of seed', nid: n?.id, who,
        opts: [
          ['Trade 4 cases of canned food for a season of heirloom seed', 'Costs 4 cases of canned food. Gets 1 season of heirloom field seed (open-pollinated: the seed you save comes true).'],
          ['Swap seed you saved yourself', 'Costs 1 season of your saved seed. Gets 1 season of heirloom seed, and a neighbor who likes how you farm.'],
          ['Sit a while and talk seed', 'Costs 1 case of canned food for the coffee. They tell you what is in the ground down the road.'],
          ['Wish them luck', 'Costs nothing.'],
        ],
      });
    }
    case 'wandering_smith': {
      return base(barter(s) ? 'A smith with a portable forge' : 'A wandering smith on the county road', ['A man with a trailer, an anvil bolted to a stump, a coal forge the size of a wheelbarrow. He sharpens and mends for a meal and a little something, and he has been doing it since before the hard times.', 'He is looking at your tools through the fence.'], 1, {
        kicker: 'Fall, with an anvil on a trailer', foot: false,
        opts: [
          ['Put him to work on the tools', `Costs ${money(s, 40, { canned: 3 })} and 2 cases of canned food. He brings up to two worn tools back to use (a mend always costs a tool a little).`],
          ['Supper and the news of the road', 'Costs 2 cases of canned food. He tells you what he has seen, and he remembers a fair table.'],
          ['Wave him on', 'Costs nothing.'],
        ],
      });
    }
    case 'barn_raising': {
      const home = homeNeighbors(s);
      const n = home.length ? home[Math.floor(r() * home.length)] : null;
      const who = n ? familyLabel(n.name) : 'the neighbors';
      return base(`A barn raising at ${who}`, [`${cap(who)} have the sills down and the bents laid out on the grass, and they have asked every farm on the road for hands for one Saturday. Lemonade, a long table, a fiddle after.`, 'There is a sheet of paper nailed to the post with names on it. Yours is not there yet.'], 2, {
        kicker: 'A day for the whole road', nid: n?.id, who,
        opts: [
          ['Send two people and a dish', 'Costs 2 cases of canned food for the dish and a day of two sets of hands. They will not forget it.'],
          ['Send lumber too', 'Costs 2 bundles of lumber and 2 cases of canned food. Gets a table of food sent home (about 6 baskets of fresh food) and a lot of goodwill.'],
          ['Wish them well', 'Costs nothing. A small kindness.'],
          ['Stay home', 'Costs nothing now. They notice who came.'],
        ],
      });
    }
    case 'ice_cutters': {
      return base('Neighbors cutting ice on the pond', ['A line of trucks at the pond below the road, saws and tongs and a horse. The ice is fourteen inches and clear as a window; they are packing the icehouse in sawdust and there is more than they need.', 'They would take a few more hands, and they will share what keeps.'], 4, {
        kicker: 'Deep winter, on the pond', foot: false,
        opts: [
          ['Spend the day cutting', 'Costs 1 case of canned food for the thermos and a hard day (a small chance of a strain). Gets about 10 baskets of fresh food kept cold into summer, and a neighbor\'s good word.'],
          ['Buy a few blocks', `Costs ${money(s, 20, { canned: 2 })}. Gets about 4 baskets of fresh food kept cold.`],
          ['Wave from the road', 'Costs nothing.'],
        ],
      });
    }
    case 'bee_swarm': {
      const trees = s.structures.some(x => x.kind.startsWith('orchard') && x.finishedAt !== null);   // (no orchard yet: they settle by the lane)
      return base(trees ? 'A swarm in the orchard' : 'A swarm by the lane', [`A hanging beard of bees the size of a football on a low ${trees ? 'apple limb' : 'limb by the lane'}, humming like a dynamo. A swarm has left somebody's hive and decided it likes your ${trees ? 'orchard' : 'place'}.`, 'It will not stay long. A box and a sheet and a calm hand would do.'], 1, {
        kicker: 'Late spring, a loud cloud',
        opts: [
          ['Box it and hive it', 'Costs an afternoon and a cardboard box. Gets a nucleus colony of bees (free).'],
          ['Call a beekeeper neighbor', 'Costs nothing. They come and take it, and think well of you.'],
          ['Let it go', 'Costs nothing. They leave by evening.'],
        ],
      });
    }
    case 'courtship': case 'apprentice': throw new Error('the family cards are made by sim/familyChoices.familyCard, not rolled');
    case 'pet_letgo': throw new Error('the let-go card is made by sim/catCare.letGoCard, not rolled');
    case 'stray_cat': {
      return base('A thin cat in the barn', ['A gray-and-white cat is sitting on a hay bale watching the door, ribs showing under the fur, one ear notched. It has been here a while; there are tracks in the dust.', 'It is not asking for much. It will not be vaccinated, wormed or fixed, and nobody will tell you what it has had.'], 1, {
        kicker: 'Something small and hungry', foot: false,
        opts: [
          ['Take it in', 'Costs nothing now. Gets a cat that keeps mice off the sacks (a third fewer losses), and a pet to feed and doctor: it arrives unvaccinated, may be sick, and ages like any pet.'],
          ['Set out a dish and see', 'Costs 1 case of canned food. About half the time it stays; otherwise it moves on.'],
          ['Shoo it off', 'Costs nothing.'],
        ],
      });
    }
    case 'stray_heifer': {
      const home = homeNeighbors(s), n = home.length ? home[Math.floor(r() * home.length)] : null, who = n ? familyLabel(n.name) : 'somebody up the road';
      return base('A strange heifer in the pasture', ['A brindle heifer with a torn ear tag is standing in the wet grass behind the barn, chewing like she has always lived there. A rail is down on the east fence, and it is not your rail.', `She looks like one of ${possessive(who)}. Somebody will be walking the ditches for her by now.`], 1, {
        kicker: 'After the thaw', nid: n?.id, who,
        opts: [
          ['Walk her home', 'Costs a morning on foot and a bit of rope. They will not forget it.'],
          ['Pen her and send word', 'Costs 2 bags of staples as feed. They come for her by evening and think the better of you.'],
          ['Keep her', 'Costs nothing. Gets about 18 baskets of fresh food over the month, and the word that goes around about a place that keeps what is not its own.'],
          ['Open the gate and let her find her way', 'Costs nothing now.'],
        ],
      });
    }
    case 'canning_bee': {
      const home = homeNeighbors(s), n = home.length ? home[Math.floor(r() * home.length)] : null, who = n ? familyLabel(n.name) : 'two women from up the road';
      return base('A canning bee on the porch', [`${cap(who)} came down with a pressure canner in the truck bed, six bushels of tomatoes and a case of jars with no lids. The orchard up the road dropped its whole crop in one night and nobody wants it to rot.`, 'They need hands, a stove, and lids. They will split what comes out of the canner.'], 3, {
        kicker: 'The last of the summer', nid: n?.id, who,
        opts: [
          ['Give the day and the stove', 'Costs 1 hardware kit, for lids and rings. Gets about 12 cases of canned food by dark, and good will.'],
          ['Lend the jars and the canner', 'Costs 1 hardware kit. Gets about 5 cases of canned food and a neighbor who owes you a day.'],
          ['Buy a bushel off the truck', `Costs ${money(s, 25, { canned: 2 })}. Gets about 8 baskets of fresh food to eat this week.`],
          ['Wish them luck with it', 'Costs nothing.'],
        ],
      });
    }
    case 'woodcutters': {
      return base('Woodcutters with a splitter', ['A pickup and a trailer with a hydraulic splitter, a chainsaw and three men in chaps, working the farms for a share of the standing dead. The tailgate is stacked with seasoned oak.', 'They have more split wood than they can haul back, and winter is a long way off for people who do not have any.'], 3, {
        kicker: 'Wood before the snow',
        opts: [
          ['Buy a cord', `Costs ${money(s, 70, { canned: 3 })}. Gets about 8 face cords of firewood, split and seasoned.`],
          ['Work the splitter for a share', 'Costs a hard day (a small chance of a strain). Gets about 7 face cords of firewood and a word about the county.'],
          ['Trade hardware for two cords', 'Costs 2 hardware kits. Gets about 14 face cords of firewood.'],
          ['Wave them on', 'Costs nothing.'],
        ],
      });
    }
    case 'first_frost': {
      const home = homeNeighbors(s), n = home.length ? home[Math.floor(r() * home.length)] : null, who = n ? familyLabel(n.name) : 'the radio';
      return base('Frost tonight', [`${cap(who)} ${n ? 'called across the fence at dusk' : 'says it at six and again at nine'}: the sky has gone clear and still and it will freeze before morning. The beans are loaded and the late tomatoes are still green on the vine.`, 'There is an hour of light left, a pile of old sheets, and everyone who can bend over.'], 1, {
        kicker: 'The first hard frost', nid: n?.id, who,
        opts: [
          ['Everybody out with sheets and buckets', 'Costs the evening and a cold supper. Gets about 12 baskets of fresh food saved from the vines.'],
          ['Cover the garden beds only', 'Costs 1 bundle of lumber for the boards to hold the sheets down. Gets about 6 baskets of fresh food saved.'],
          ['Pick what is ripe and leave the rest', 'Costs nothing. Gets about 3 baskets of fresh food.'],
          ['Let it come', 'Costs nothing now. The vines are black by morning.'],
        ],
      });
    }
    case 'road_fiddlers': {
      return base(barter(s) ? 'Two musicians on foot' : 'A fiddle and a banjo on the county road', ['A woman with a fiddle case on her back and a man with a banjo and a plywood suitcase, walking from farm to farm for supper and a roof. They have played a lot of kitchens this winter and are looking for another.', 'They are not asking for much. They would play for it.'], 2, {
        kicker: 'Long nights, a long road', foot: true,
        opts: [
          ['A supper and a night in the barn', 'Costs 3 cases of canned food and 2 face cords of firewood. They play after the dishes, and the house sleeps better. They tell you what they have heard.'],
          ['Invite the neighbors and make a night of it', 'Costs 5 cases of canned food and 2 face cords of firewood. The kitchen is full until midnight, and the neighbors think well of you for it.'],
          ['A hot drink at the door', 'Costs 1 case of canned food. They play one tune on the porch and go on.'],
          ['Send them on', 'Costs nothing.'],
        ],
      });
    }
    case 'stuck_truck': {
      return base('A truck buried to the axles', ['A flatbed with a load of feed sacks, down to the frame in the mud at the foot of the drive, wheels spinning. The driver has been walking around it for an hour and has not asked anybody yet.', "It is the thaw: the road is soup under a skin of ice, and every vehicle on it is somebody's long afternoon."], 1, {
        kicker: 'Mud season', foot: false,
        opts: [
          ['Pull him out with the truck and a chain', 'Costs 1 can of fuel and the chain\'s worst afternoon. Gets 2 bags of staples left on the seat and a word about the road ahead.'],
          ['Lay planks and gravel under the wheels', 'Costs 1 bundle of lumber and a strained back, perhaps. Gets a driver who will tell the whole route your name.'],
          ['Coffee and a call to his dispatcher', 'Costs 1 case of canned food. Gets a friendly word.'],
          ['Leave him to it', 'Costs nothing.'],
        ],
      });
    }
    case 'smith_returns': {
      return base('The smith is back with his anvil', ['The same trailer and the same stump, a year older and a little slower, but he has held your place on his route: he said he would come back, and he did.', 'He remembers which of your tools were worst.'], 1, {
        kicker: 'He remembers you',
        opts: [
          ['Let him mend, no charge', 'Costs 2 cases of canned food for supper. He brings up to three worn tools back to use, and leaves you a little hardware.'],
          ['Supper and what he has heard', 'Costs 2 cases of canned food. He has been a long way, and he tells you straight.'],
          ['Wave him on', 'Costs nothing.'],
        ],
      });
    }
    case 'hands_return': {
      const who = enc.who ?? 'The harvest hands';
      return base(`${who} is back for the harvest`, [`${who}, who worked your fields last fall, is on the road with two friends, asking if you have work again. They say the last place paid late.`, 'They know the place and the rows.'], 3, {
        kicker: 'Back for the harvest', who, foot: true,
        opts: [
          ['Hire the three for the week', `Costs ${money(s, 150, { canned: 5 })} and 8 cases of canned food. Gets about 22 baskets of fresh food and 3 bags of staples in, and a true word about the roads.`],
          ['Take them on for a day', 'Costs 3 cases of canned food. Gets about 8 baskets of fresh food in.'],
          ['Tell them no', 'Costs nothing. They remember who they worked for.'],
        ],
      });
    }
    case 'walkers_again': {
      const bad = enc.mood === 'bad';
      return base(bad ? 'The family you sent on, on the road again' : 'The family you took in, back with thanks', bad
        ? ['The same family from the winter, thinner now, walking the county road. They stop at the end of your drive and do not come up it.', 'Somebody has told them your door is the one that closed.']
        : ['The same family from the winter, in a borrowed truck. They have a sack on the seat and they look like they have been somewhere better.', 'They have come to say thank you.'], 4, {
        kicker: bad ? 'A face you know' : 'A face you know', mood: enc.mood, foot: bad,
        opts: bad ? [
          ['Bring them in now', 'Costs 6 cases of canned food and 4 face cords of firewood. They will not forget it, and neither will the people who hear.'],
          ['Food at the fence', 'Costs 3 cases of canned food. They take it and go.'],
          ['Send them on again', 'Costs nothing now. Word gets around, and desperate people steal.'],
        ] : [
          ['Take the sack and sit a while', 'Costs 1 case of canned food for supper. Gets 3 bags of staples and a word about the road.'],
          ['Take the sack, no supper', 'Costs nothing. Gets 3 bags of staples.'],
          ['Thank them and send them on', 'Costs nothing. They go with a good word for you.'],
        ],
      });
    }
    case 'neighbor_calls': {
      const who = nameOf(s, enc.nid), bad = enc.mood === 'bad';
      return base(bad ? `${cap(who)} have not forgotten` : `${cap(who)} come by to say thanks`, bad
        ? [`${cap(who)} are at the gate, civil and short. The road stayed out for a week and they hauled water for their stock the long way around.`, 'They say it is no matter. It matters.']
        : [`${cap(who)} are at the gate with a crate of what they put up and a truck full of folding chairs. The road has held since you fixed it.`, 'They are offering a hand, and they would like to hear the news.'], 3, {
        kicker: bad ? 'A neighbor remembers' : 'A neighbor remembers', nid: enc.nid, who, mood: enc.mood,
        opts: bad ? [
          ['Make it right', 'Costs 3 cases of canned food and a morning\'s help with their fence. The coolness goes.'],
          ['Say sorry and mean it', 'Costs nothing. Helps a little.'],
          ['Let it be', 'Costs nothing. They stay cool.'],
        ] : [
          ['Take the crate and swap news', 'Costs nothing. Gets about 8 baskets of fresh food and a true word about the county.'],
          ['Ask them for a work party', 'Costs nothing. Gets a day\'s help from their hands on a half-built thing (a favor called in).'],
          ['Thank them at the gate', 'Costs nothing. They go home glad.'],
        ],
      });
    }
    case 'peddler_returns': {
      const d = enc.deal ?? { brings: { hardware: 3 }, wants: { canned: 3 } }, half = goods(Object.fromEntries(Object.entries(d.wants).map(([k, n]) => [k, Math.max(1, Math.ceil((n as number) / 2))])) as Partial<Stock>);
      return base('The peddler is back', ['The same wagon, the same old man, a year older, with a better load than last time: he kept back the good things for the places that fed him.', `Offers ${goods(d.brings)} at a friend's rate: ${half}.`], 1, {
        kicker: 'He remembers you', deal: d,
        opts: [
          ['Swap at the friend\'s rate', `Costs ${half}, half what it did. Gets ${goods(d.brings)}, and a little extra.`],
          ['Supper and what he has heard', 'Costs 2 cases of canned food. He has been over a lot of road, and he tells you straight.'],
          ['Wave him on', 'Costs nothing.'],
        ],
      });
    }
    case 'hunters_return': {
      const bad = enc.mood === 'bad';
      return base(bad ? 'Poachers with a spotlight' : 'The hunters are back, with a quarter of venison', bad
        ? ['After dark, a pickup crawling the fire road with a spotlight on the hayfield. They are after the deer that bed in your timber.', 'It is the same pair you warned off. They are not hunting by the book.']
        : ['The two hunters from last fall, with a quarter of an elk in the truck bed. They kept a promise: they said they would bring you a share, and here it is.', 'They are asking about the back forty again.'], 2, {
        kicker: bad ? 'Out on the back forty' : 'A share, as promised', mood: enc.mood,
        opts: bad ? [
          ['Walk down and face them', 'Costs nothing if it works (it depends on your best talker). If it does not, they leave with a deer and a grudge.'],
          ['Call the neighbors on the radio', 'Costs nothing. The neighbors come to the fire road with a light, and think the better of you.'],
          ['Let it go', 'Costs about 6 baskets of fresh food in a deer taken off your ground.'],
        ] : [
          ['Take the venison and let them hunt', 'Costs a share of the kill. Gets about 14 baskets of fresh food and a word about the county.'],
          ['Take the venison and thank them', 'Costs nothing. Gets about 8 baskets of fresh food.'],
          ['Send them to the public land', 'Costs nothing. They go, and the venison goes with them.'],
        ],
      });
    }
  }
}

// ── answers ─────────────────────────────────────────────────────────────

type Answer = (s: GameState, e: Encounter, c: SeasonalCard, r: () => number, i: number, day: number) => Outcome;

/** Schedule a card to come back, `min`–`max` days from now. */
function chain(s: GameState, id: SeasonalId, day: number, min: number, max: number, r: () => number, o: Partial<ChainEntry> & { mood: 'good' | 'bad' }): void {
  // a neighbor's call is one visit at a time, not one per favor (with more cards in peace it came ten times in four years): none queued, none within ~5 months of the last
  if (id === 'neighbor_calls') { const st = seasonalOf(s); const l = st.last?.[id]; if (st.chains.some(c => c.id === id) || (l !== undefined && day - l < 150)) return; }
  seasonalOf(s).chains.push({ id, due: day + min + Math.floor(r() * (max - min)), ...o });
}
const pay = (s: GameState, dollars: number, instead: Partial<Stock>): string | null => {
  if (barter(s)) { if (!has(s, instead)) return `You do not have ${goods(instead)}.`; takeAll(s, instead); return null; }
  if (s.money < dollars) return `You do not have $${dollars}.`;
  s.money -= dollars; return null;
};
const humanity = (s: GameState, d: number) => { s.gate.humanity = Math.max(0, Math.min(100, s.gate.humanity + d)); };
const tell = (s: GameState, who: string, p: number, tag: number) => leaveRumor(s, who, p, tag);
const disp = (s: GameState, nid: string | undefined, d: number) => { const n = s.neighbors.find(x => x.id === nid); if (n) n.disposition = Math.max(-100, Math.min(100, n.disposition + d)); };
const nearestHome = (s: GameState) => homeNeighbors(s).sort((a, b) => a.km - b.km)[0];

/** The smith's work: bring up to `max` worn (below half, not broken) tools back to use at 0.6, each costing a little of its best condition. Returns how many. */
export function mendWorn(s: GameState, max: number): number {
  const worn = readKit(s).items.filter(t => t.cond > 0 && t.cond < 0.5 && t.max > 0.4).sort((a, b) => a.cond - b.cond).slice(0, max);
  for (const t of worn) { t.max = Math.max(0.35, t.max - 0.03); t.cond = Math.min(t.max, Math.max(t.cond, 0.6)); t.repairs += 1; }
  return worn.length;
}

const ANSWERS: Record<Exclude<SeasonalId, FolkId>, Answer[]> = {
  harvest_hands: [
    (s, _e, _c, r, _i, day) => {
      const bad = pay(s, 120, { canned: 4 });
      if (bad || !has(s, { canned: 6 })) return out('No work to offer', bad ?? 'You cannot feed six more mouths for a week. They thank you and move on.', 'mixed');
      takeAll(s, { canned: 6 }); giveAll(s, { fresh: 14, staples: 2 });
      chain(s, 'hands_return', day, 320, 380, r, { mood: 'good', who: 'The foreman' });
      return out('A week of hands', 'Three days in the rows, then the shed. The whole crop is in before the weather.', 'good', ['Gave: wages and 6 cases of canned food.', 'Got: 14 baskets of fresh food, 2 bags of staples.', 'They know where you live. Expect them next harvest.']);
    },
    (s) => { if (!has(s, { canned: 3 })) return out('Not enough to feed them', 'You cannot spare the meals.', 'mixed'); takeAll(s, { canned: 3 }); giveAll(s, { fresh: 6 }); return out('A day in the field', 'Two of them fill the crates and sleep in the barn.', 'good', ['Gave: 3 cases of canned food.', 'Got: 6 baskets of fresh food.']); },
    (s, _e, _c, _r) => { takeAll(s, { canned: 1 }); humanity(s, 1); return out('A hot meal', 'They eat on the tailgate and talk.', 'good', ['Gave: 1 case of canned food.', tell(s, 'The foreman', 0.7, 1)]); },
    (s) => { humanity(s, -1); return out('Nothing today', 'They nod and walk on to the next farm.', 'mixed'); },
  ],
  winter_walkers: [
    (s, _e, _c, r, _i, day) => {
      if (!has(s, { canned: 5, firewood: 4 })) return out('Not enough to share', 'You have a stove but not the wood, or the table but not the food. They go on with what you can spare at the door.', 'mixed');
      takeAll(s, { canned: 5, firewood: 4 }); humanity(s, 3);
      chain(s, 'walkers_again', day, 55, 110, r, { mood: 'good' });
      return out('A night by the stove', 'The children sleep in a heap by the fire. In the morning the father shovels your walk before anyone is up.', 'good', ['Gave: 5 cases of canned food, 4 face cords of firewood.', 'They will remember it.']);
    },
    (s) => { takeAll(s, { canned: 2, firewood: 1 }); humanity(s, 1); return out('Blankets at the fence', 'They warm their hands at the barrel and go on.', 'good', ['Gave: 2 cases of canned food, 1 face cord of firewood.']); },
    (s, _e, _c, r, _i, day) => {
      const hit = !!s.disaster.kind && s.clock.t >= s.disaster.hitAt, n = nearestHome(s), lines: string[] = [];
      if (hit && n) { disp(s, n.id, -3); lines.push(`${cap(familyLabel(n.name))} may not thank you for the company.`); }
      chain(s, 'walkers_again', day, 30, 70, r, { mood: 'bad' });
      return out('Pointed down the road', 'They go on. It is a long way.', 'mixed', lines);
    },
    (s, _e, _c, r, _i, day) => {
      humanity(s, -6); chain(s, 'walkers_again', day, 25, 60, r, { mood: 'bad' });
      return out('The gate stays shut', 'You watch them go until the snow takes them. Nobody says much at supper.', 'bad');
    },
  ],
  washout: [
    (s, _e, c, r) => {
      if (!has(s, { hardware: 2, lumber: 3 })) return out('Short of materials', 'You do not have the hardware and planks for a culvert. You go over with shovels and what you have, and it is not enough.', 'mixed', (disp(s, c.nid, 3), ['They are glad of the hands.']));
      takeAll(s, { hardware: 2, lumber: 3 }); disp(s, c.nid, 12); if (c.nid) recordFavor(s, c.nid, 90);
      const lines = ['Gave: 2 hardware kits, 3 bundles of lumber, a morning\'s work.', `${cap(c.who ?? 'They')} will not forget it.`];
      const hurtable = s.personState.filter((p, k) => p.needs.died == null && !s.people[k].kid);
      if (hurtable.length && r() < 0.06 * trouble(s)) { const p = hurtable[Math.floor(r() * hurtable.length)]; p.needs.hurt.push({ what: 'a strained back on the road crew', sev: 8 }); lines.push('Somebody strained a back.'); }
      chain(s, 'neighbor_calls', dayIndex(s.clock.t), 40, 130, r, { mood: 'good', nid: c.nid, who: c.who });
      return out('The road is open', 'By noon the culvert is in and the ditch drains. They bring out lemonade.', 'good', lines);
    },
    (s, _e, c, r) => { takeAll(s, { fuel: 2 }); disp(s, c.nid, 6); if (c.nid) recordFavor(s, c.nid, 45); chain(s, 'neighbor_calls', dayIndex(s.clock.t), 40, 130, r, { mood: 'good', nid: c.nid, who: c.who }); return out('A chain and a pull', 'The truck pulls the pipe clear. They do the rest.', 'good', ['Gave: 2 cans of fuel.']); },
    (s, _e, c) => { disp(s, c.nid, 1); return out('The county is told', 'The dispatcher says the crew will be out when they can. It will be a while.', 'mixed'); },
    (s, _e, c, r) => { disp(s, c.nid, -4); chain(s, 'neighbor_calls', dayIndex(s.clock.t), 40, 100, r, { mood: 'bad', nid: c.nid, who: c.who }); return out('Left to them', 'They get it done by Thursday, and they know who watched.', 'bad'); },
  ],
  peddler: [
    (s, _e, c, r, _i, day) => {
      const d = c.deal!;
      if (!has(s, d.wants)) return out('You do not have it', `He wants ${goods(d.wants)}. You do not have that to give.`, 'mixed');
      takeAll(s, d.wants); giveAll(s, d.brings); chain(s, 'peddler_returns', day, 300, 400, r, { mood: 'good', deal: d });
      return out('A fair swap', 'Handshakes at the wagon. He says he will be back through next summer.', 'good', [`Gave: ${goods(d.wants)}.`, `Got: ${goods(d.brings)}.`]);
    },
    (s, _e, c, r, _i, day) => {
      if (!has(s, { canned: 2 })) return out('Nothing to set before him', 'You have not the food to spare for a guest.', 'mixed');
      takeAll(s, { canned: 2 }); chain(s, 'peddler_returns', day, 300, 400, r, { mood: 'good', deal: c.deal });
      return out('Supper on the porch', 'He eats like a man who has been on the road a while, and he talks until dark.', 'good', ['Gave: 2 cases of canned food.', tell(s, 'The peddler', 0.75, 2)]);
    },
    () => out('Nothing today', 'He tips his hat and clucks to the horse.', 'mixed'),
  ],
  fall_hunters: [
    (s, _e, _c, r, _i, day) => {
      giveAll(s, { fresh: 10 }); chain(s, 'hunters_return', day, 300, 380, r, { mood: 'good' });
      return out('A share of the kill', 'They are back at dark with a doe and a haunch for you, and a promise to stay off the fence line.', 'good', ['Got: 10 baskets of fresh food.', 'They know the lay of the back forty. They did not look at the house.']);
    },
    (s, _e, _c, r, _i, day) => {
      const talker = Math.max(0, ...s.people.filter((p, k) => !p.kid && s.personState[k]?.needs.died == null).map(p => p.skills.negotiator ?? 0));
      if (r() < 0.55 + 0.05 * talker) return out('They turned around', 'You walk the line with them and show the gate. They shake hands and go to the public land.', 'good');
      s.stock.fresh = Math.max(0, s.stock.fresh - 0);
      chain(s, 'hunters_return', day, 20, 60, r, { mood: 'bad' });
      return out('They went around', 'You hear two shots from the far ridge before dark. They are somebody who does not take no.', 'mixed', ['They may be back, after dark.']);
    },
    () => out('To the public land', 'You point them down the fire road toward the state ground. They go.', 'mixed'),
  ],
  seed_swap: [
    (s) => { if (!has(s, { canned: 4 })) return out('Nothing to trade', 'You cannot spare four cases for it.', 'mixed'); takeAll(s, { canned: 4 }); giveAll(s, { seed_heirloom: 1 }); return out('A season of seed', 'They count the twists into your hand and tell you which is which, and which to keep apart so it does not cross.', 'good', ['Gave: 4 cases of canned food.', 'Got: 1 heirloom seed.']); },
    (s, _e, c) => {
      if (!has(s, { seed_saved: 1 })) return out('No seed of your own to swap', 'You have none saved yet. They are kind about it and tell you to come back when you do.', 'mixed', (disp(s, c.nid, 1), []));
      takeAll(s, { seed_saved: 1 }); giveAll(s, { seed_heirloom: 1 }); disp(s, c.nid, 5);
      return out('Seed for seed', 'They hold your saved seed up to the light and nod: a line adapted to this place is worth a line from theirs.', 'good', ['Gave: 1 saved seed.', 'Got: 1 heirloom seed.']);
    },
    (s, _e, c) => { if (!has(s, { canned: 1 })) return out('Nothing to set out', 'You cannot even give them coffee.', 'mixed'); takeAll(s, { canned: 1 }); disp(s, c.nid, 3); return out('Coffee and seed talk', 'An hour on the porch, and you know who has the good corn.', 'good', ['Gave: 1 case of canned food.', tell(s, cap(c.who ?? 'They'), 0.85, 8)]); },
    () => out('Another year', 'They fold the box shut and walk on to the next gate.', 'mixed'),
  ],
  wandering_smith: [
    (s, _e, _c, r, _i, day) => {
      const bad = pay(s, 40, { canned: 3 });
      if (bad || !has(s, { canned: 2 })) return out('Cannot pay him', bad ?? 'You do not have the supper for him.', 'mixed');
      takeAll(s, { canned: 2 });
      const n = mendWorn(s, 2);
      chain(s, 'smith_returns', day, 320, 400, r, { mood: 'good' });
      return out('The anvil rings', n ? `He works until dark: ${n} tool${n > 1 ? 's' : ''} brought back to use, edges drawn out on the stump.` : 'He looks over every tool you own and finds nothing that needs him. He takes the supper anyway.', 'good', [`Gave: wages and 2 cases of canned food.`, n ? `${n} worn tool${n > 1 ? 's' : ''} mended (each costs a tool a little).` : 'No worn tools to mend.']);
    },
    (s, _e, _c, r, _i, day) => {
      if (!has(s, { canned: 2 })) return out('Nothing to set before him', 'You have not the food to spare for a guest.', 'mixed');
      takeAll(s, { canned: 2 }); chain(s, 'smith_returns', day, 320, 400, r, { mood: 'good' });
      return out('Supper by the forge', 'He talks the whole meal and tells you where the roads are bad.', 'good', ['Gave: 2 cases of canned food.', tell(s, 'The smith', 0.8, 9)]);
    },
    () => out('Nothing today', 'He taps the anvil twice and moves on.', 'mixed'),
  ],
  barn_raising: [
    (s, _e, c, r) => {
      if (!has(s, { canned: 2 })) return out('Nothing to bring', 'You cannot even bring a dish. You go anyway, and carry boards.', 'mixed', (disp(s, c.nid, 3), []));
      takeAll(s, { canned: 2 }); disp(s, c.nid, 10); if (c.nid) recordFavor(s, c.nid, 70);
      const lines = ['Gave: 2 cases of canned food.', `${cap(c.who ?? 'They')} will remember who came.`];
      const hurtable = s.personState.filter((p, k) => p.needs.died == null && !s.people[k].kid);
      if (hurtable.length && r() < 0.05 * trouble(s)) { const p = hurtable[Math.floor(r() * hurtable.length)]; p.needs.hurt.push({ what: 'a smashed thumb at the barn raising', sev: 6 }); lines.push('Somebody smashed a thumb.'); }
      chain(s, 'neighbor_calls', dayIndex(s.clock.t), 60, 160, r, { mood: 'good', nid: c.nid, who: c.who });
      return out('The bents go up', 'By dusk the frame stands against the sky and somebody is playing the fiddle.', 'good', lines);
    },
    (s, _e, c, r) => {
      if (!has(s, { canned: 2, lumber: 2 })) return out('Not enough to send', 'You do not have the planks and the dish. You send hands.', 'mixed', (disp(s, c.nid, 3), []));
      takeAll(s, { canned: 2, lumber: 2 }); giveAll(s, { fresh: 6 }); disp(s, c.nid, 14); if (c.nid) recordFavor(s, c.nid, 110);
      chain(s, 'neighbor_calls', dayIndex(s.clock.t), 60, 160, r, { mood: 'good', nid: c.nid, who: c.who });
      return out('Planks and a dish', 'They put your lumber in the loft floor and send you home with a plate for everyone.', 'good', ['Gave: 2 cases of canned food, 2 bundles of lumber.', 'Got: about 6 baskets of fresh food.']);
    },
    (s, _e, c) => { disp(s, c.nid, 1); return out('Best wishes', 'You send word and a jar of something. It is not the same as hands.', 'mixed'); },
    (s, _e, c, r) => { disp(s, c.nid, -3); chain(s, 'neighbor_calls', dayIndex(s.clock.t), 60, 120, r, { mood: 'bad', nid: c.nid, who: c.who }); return out('Not there', 'The frame goes up without you. They did not say anything about it, which is how you know.', 'bad'); },
  ],
  ice_cutters: [
    (s, _e, _c, r) => {
      if (!has(s, { canned: 1 })) return out('No thermos', 'You have nothing to bring. You cut for an hour and go home.', 'mixed');
      takeAll(s, { canned: 1 }); giveAll(s, { fresh: 10 }); const lines = ['Gave: 1 case of canned food.', 'Got: about 10 baskets of fresh food.'];
      for (const n of homeNeighbors(s)) disp(s, n.id, 1);
      const hurtable = s.personState.filter((p, k) => p.needs.died == null && !s.people[k].kid);
      if (hurtable.length && r() < 0.06 * trouble(s)) { const p = hurtable[Math.floor(r() * hurtable.length)]; p.needs.hurt.push({ what: 'a wrenched back on the ice', sev: 8 }); lines.push('Somebody wrenched a back.'); }
      return out('A day on the ice', 'Blocks come up green and heavy, slide into the sawdust and are gone by dusk. Your share is under straw by supper.', 'good', lines);
    },
    (s) => { const bad = pay(s, 20, { canned: 2 }); if (bad) return out('Cannot pay', bad, 'mixed'); giveAll(s, { fresh: 4 }); return out('A few blocks', 'They load them in a feed sack and tell you to keep them dark.', 'good', ['Got: about 4 baskets of fresh food.']); },
    () => out('Nothing today', 'You watch the saws from the road.', 'mixed'),
  ],
  bee_swarm: [
    (s) => { giveAll(s, { bee_nuc: 1 }); return out('A new colony', 'Into the box with one shake and a wet sheet. By evening the bees are walking in a line into the hive body.', 'good', ['Got: 1 bee nucleus colony.']); },
    (s) => { for (const n of homeNeighbors(s)) disp(s, n.id, 2); return out('The beekeeper comes', 'A neighbor in a veil takes it in ten minutes and says it is a good clean swarm.', 'good', ['A neighbor is glad you called.']); },
    () => out('Gone by evening', 'The beard thins, lifts and drifts over the ridge.', 'mixed'),
  ],
  stray_cat: [
    (s, _e, _c, r) => resolveStray(s, 0, r),
    (s, _e, _c, r) => resolveStray(s, 1, r),
    (s, _e, _c, r) => resolveStray(s, 2, r),
  ],
  pet_letgo: [
    (s, _e, c, r) => resolveLetGo(s, c.who ?? '', 0, r),
    (s, _e, c, r) => resolveLetGo(s, c.who ?? '', 1, r),
    (s, _e, c, r) => resolveLetGo(s, c.who ?? '', 2, r),
  ],
  courtship: [0, 1, 2, 3].map(i => (s: GameState, _e: Encounter, c: SeasonalCard) => answerCourtship(s, c.who ?? '', i)),
  apprentice: [0, 1, 2, 3, 4].map(i => (s: GameState, _e: Encounter, c: SeasonalCard) => answerApprentice(s, c.who ?? '', c.picks?.[i] ?? null)),
  stray_heifer: [
    (s, _e, c, r) => {
      disp(s, c.nid, 9); if (c.nid) recordFavor(s, c.nid, 60);
      chain(s, 'neighbor_calls', dayIndex(s.clock.t), 50, 140, r, { mood: 'good', nid: c.nid, who: c.who });
      return out('Home again', 'You walk her the long way around with a rope, and the whole family comes out on the porch to see her. They send you back with a jar of something.', 'good', ['Gave: a morning on foot.', `${cap(c.who ?? 'They')} will remember it.`]);
    },
    (s, _e, c) => { if (!has(s, { staples: 2 })) return out('No feed to spare', 'You have nothing to put in the bucket. She gets water, and a rope on the fence.', 'mixed', (disp(s, c.nid, 2), [])); takeAll(s, { staples: 2 }); disp(s, c.nid, 6); return out('Penned for the night', 'Their boy comes for her at dusk with a halter and a grin.', 'good', ['Gave: 2 bags of staples.']); },
    (s, _e, c, r) => {
      giveAll(s, { fresh: 18 }); humanity(s, -3); disp(s, c.nid, -10);
      chain(s, 'neighbor_calls', dayIndex(s.clock.t), 40, 110, r, { mood: 'bad', nid: c.nid, who: c.who });
      return out('Beef in the shed', 'The freezer is full by Sunday. Nobody says a word about it at supper, and you can tell nobody is going to.', 'bad', ['Got: about 18 baskets of fresh food.', 'Word gets around.']);
    },
    (s, _e, c) => { disp(s, c.nid, -1); return out('She wanders off', 'She finds the gap in the fence on her own. It is not your business, which is the whole point.', 'mixed'); },
  ],
  canning_bee: [
    (s, _e, c) => {
      if (!has(s, { hardware: 1 })) return out('No lids', 'You have not a single ring or lid to put in the pot. You peel tomatoes all day and send them home with the rest.', 'mixed', (disp(s, c.nid, 3), []));
      takeAll(s, { hardware: 1 }); giveAll(s, { canned: 12 }); disp(s, c.nid, 8);
      return out('Jars on every sill', 'Steam on the windows from noon. By dark there are rows of them cooling on the counter, ticking as the lids seal.', 'good', ['Gave: 1 hardware kit.', 'Got: about 12 cases of canned food.']);
    },
    (s, _e, c) => { if (!has(s, { hardware: 1 })) return out('No lids to lend', 'You have nothing to put on them.', 'mixed'); takeAll(s, { hardware: 1 }); giveAll(s, { canned: 5 }); disp(s, c.nid, 5); if (c.nid) recordFavor(s, c.nid, 60); return out('A canner on loan', 'They bring back the jars full and the canner scrubbed, and a share of the rest.', 'good', ['Gave: 1 hardware kit.', 'Got: about 5 cases of canned food.']); },
    (s) => { const bad = pay(s, 25, { canned: 2 }); if (bad) return out('Cannot pay', bad, 'mixed'); giveAll(s, { fresh: 8 }); return out('A bushel of tomatoes', 'Soft ones, but sweet, and you eat them all week.', 'good', ['Got: about 8 baskets of fresh food.']); },
    (s, _e, c) => { disp(s, c.nid, -1); return out('Another time', 'They load the truck and go to the next porch.', 'mixed'); },
  ],
  woodcutters: [
    (s) => { const bad = pay(s, 70, { canned: 3 }); if (bad) return out('Cannot pay', bad, 'mixed'); giveAll(s, { firewood: 8 }); return out('A cord, stacked', 'They stack it along the north wall while you count out the money. Oak, and dry.', 'good', ['Got: about 8 face cords of firewood.']); },
    (s, _e, _c, r) => {
      giveAll(s, { firewood: 7 }); const lines = ['Got: about 7 face cords of firewood.', tell(s, 'The woodcutters', 0.7, 11)];
      const hurtable = s.personState.filter((p, k) => p.needs.died == null && !s.people[k].kid);
      if (hurtable.length && r() < 0.06 * trouble(s)) { const p = hurtable[Math.floor(r() * hurtable.length)]; p.needs.hurt.push({ what: 'a strained back at the splitter', sev: 8 }); lines.push('Somebody strained a back.'); }
      return out('A day at the splitter', 'The rounds come apart with a crack and a groan, and the pile on the trailer goes up all afternoon.', 'good', lines);
    },
    (s) => { if (!has(s, { hardware: 2 })) return out('Nothing to trade', 'You do not have the hardware they want.', 'mixed'); takeAll(s, { hardware: 2 }); giveAll(s, { firewood: 14 }); return out('Two cords for hardware', 'They back the trailer to the woodpile and tip it, and go off with a box of fittings.', 'good', ['Gave: 2 hardware kits.', 'Got: about 14 face cords of firewood.']); },
    () => out('Nothing today', 'They tip their caps and drive on up the road.', 'mixed'),
  ],
  first_frost: [
    (s) => { giveAll(s, { fresh: 12 }); return out('Sheets over the rows', 'It is dark when the last bucket goes in the cellar. In the morning the whole valley is white, and your garden is not.', 'good', ['Got: about 12 baskets of fresh food.']); },
    (s) => { if (!has(s, { lumber: 1 })) { giveAll(s, { fresh: 3 }); return out('No boards', 'You have nothing to hold the sheets down, and the wind takes half of them.', 'mixed', ['Got: about 3 baskets of fresh food.']); } takeAll(s, { lumber: 1 }); giveAll(s, { fresh: 6 }); return out('The beds are covered', 'The squash goes under the old sheets and the beans do not. It is a trade.', 'good', ['Gave: 1 bundle of lumber.', 'Got: about 6 baskets of fresh food.']); },
    (s) => { giveAll(s, { fresh: 3 }); return out('What was ripe', 'A bucket of tomatoes and a handful of peppers. The rest goes to the frost.', 'mixed', ['Got: about 3 baskets of fresh food.']); },
    () => out('Black by morning', 'The leaves hang like wet cloth at sunup. It was going to come sooner or later.', 'bad'),
  ],
  road_fiddlers: [
    (s) => { if (!has(s, { canned: 3, firewood: 2 })) return out('Not enough to share', 'You have the roof but not the supper for guests. They play one tune at the door and go on.', 'mixed'); takeAll(s, { canned: 3, firewood: 2 }); humanity(s, 2); return out('A kitchen concert', 'The children fall asleep under the table to a waltz. In the morning the woman leaves a hand-lettered song on the table, and a word about the roads.', 'good', ['Gave: 3 cases of canned food, 2 face cords of firewood.', tell(s, 'The fiddler', 0.75, 12)]); },
    (s) => {
      if (!has(s, { canned: 5, firewood: 2 })) return out('Not enough for a crowd', 'You cannot feed a whole room. They play for the family and go on.', 'mixed');
      takeAll(s, { canned: 5, firewood: 2 }); humanity(s, 2);
      for (const n of homeNeighbors(s)) disp(s, n.id, 4);
      return out('A night to remember', 'The neighbors come on foot with lanterns and dishes. Somebody dances in boots. The stove is warm until midnight and it is the first time in a year that nobody counted anything.', 'good', ['Gave: 5 cases of canned food, 2 face cords of firewood.', 'The neighbors will remember it.']);
    },
    (s) => { if (!has(s, { canned: 1 })) return out('Nothing to offer', 'You have not even a cup of something hot.', 'mixed'); takeAll(s, { canned: 1 }); humanity(s, 1); return out('A tune on the porch', 'They play one slow tune with their breath smoking, and take the cups with both hands.', 'good', ['Gave: 1 case of canned food.']); },
    (s) => { humanity(s, -1); return out('Down the road', 'You hear the fiddle for a while after they are out of sight.', 'mixed'); },
  ],
  stuck_truck: [
    (s) => { if (!has(s, { fuel: 1 })) return out('No fuel to spare', 'You cannot spare the fuel for the pull. You find a plank and a shovel, and it is not enough.', 'mixed'); takeAll(s, { fuel: 1 }); giveAll(s, { staples: 2 }); return out('Out of the mud', 'The chain snaps taut and the flatbed comes out of the hole with a sound like a boot out of a bog. He leaves two bags on your seat.', 'good', ['Gave: 1 can of fuel.', 'Got: 2 bags of staples.', tell(s, 'The driver', 0.7, 13)]); },
    (s, _e, _c, r) => {
      if (!has(s, { lumber: 1 })) return out('No planks', 'You have not a plank to spare. You dig for an hour and the truck is no better off.', 'mixed');
      takeAll(s, { lumber: 1 }); humanity(s, 1); const lines = ['Gave: 1 bundle of lumber.', tell(s, 'The driver', 0.8, 14)];
      const hurtable = s.personState.filter((p, k) => p.needs.died == null && !s.people[k].kid);
      if (hurtable.length && r() < 0.05 * trouble(s)) { const p = hurtable[Math.floor(r() * hurtable.length)]; p.needs.hurt.push({ what: 'a wrenched back on the shovel', sev: 6 }); lines.push('Somebody wrenched a back.'); }
      return out('Planks under the wheels', 'It takes six tries and a lot of mud. When he gets out he shakes your hand with a hand that is all one color.', 'good', lines);
    },
    (s) => { if (!has(s, { canned: 1 })) return out('Nothing to offer', 'You cannot even give him coffee.', 'mixed'); takeAll(s, { canned: 1 }); return out('Coffee at the fence', 'He sits on your tailgate and tells the dispatcher where he is. The tow truck comes at dark.', 'good', ['Gave: 1 case of canned food.']); },
    () => out('Left to the mud', 'You watch from the porch. He does not look up.', 'mixed'),
  ],
  smith_returns: [
    (s) => { if (!has(s, { canned: 2 })) return out('Nothing to set out', 'You cannot give him supper.', 'mixed'); takeAll(s, { canned: 2 }); const n = mendWorn(s, 3); giveAll(s, { hardware: 0.3 }); return out('A friend\'s work', 'He starts with the worst and does not stop until the light goes.', 'good', ['Gave: 2 cases of canned food.', n ? `${n} worn tool${n > 1 ? 's' : ''} mended.` : 'Nothing was worn enough to mend.', 'Got: a little hardware.']); },
    (s) => { if (!has(s, { canned: 2 })) return out('Nothing to set out', 'You cannot give him supper.', 'mixed'); takeAll(s, { canned: 2 }); return out('Supper again', 'He has been farther this year.', 'good', ['Gave: 2 cases of canned food.', tell(s, 'The smith', 0.9, 10)]); },
    () => out('Nothing today', 'He taps the anvil twice. He will not come this way again.', 'mixed'),
  ],
  hands_return: [
    (s) => {
      const bad = pay(s, 150, { canned: 5 });
      if (bad || !has(s, { canned: 8 })) return out('Cannot make payroll', bad ?? 'You do not have the meals to give them.', 'mixed');
      takeAll(s, { canned: 8 }); giveAll(s, { fresh: 22, staples: 3 });
      return out('The best harvest yet', 'They know the rows and the shed. The crop is in by Thursday.', 'good', ['Gave: wages and 8 cases of canned food.', 'Got: 22 baskets of fresh food, 3 bags of staples.', tell(s, 'The foreman', 0.85, 3)]);
    },
    (s) => { if (!has(s, { canned: 3 })) return out('Not enough to feed them', 'You cannot spare the meals.', 'mixed'); takeAll(s, { canned: 3 }); giveAll(s, { fresh: 8 }); return out('A day in the rows', 'They work like they own the place.', 'good', ['Gave: 3 cases of canned food.', 'Got: 8 baskets of fresh food.']); },
    (s) => { humanity(s, -1); return out('No work this year', 'The foreman nods and says he understands. He does not look like he does.', 'mixed'); },
  ],
  walkers_again: [
    (s, _e, c, _r) => {
      if (c.mood === 'bad') {
        if (!has(s, { canned: 6, firewood: 4 })) return out('Not enough', 'You cannot put them up; you give what you can at the fence.', 'mixed', (takeAll(s, { canned: 2 }), ['Gave: 2 cases of canned food.']));
        takeAll(s, { canned: 6, firewood: 4 }); humanity(s, 4); disp(s, nearestHome(s)?.id, 3);
        return out('Better late', 'They sleep by the stove. In the morning the mother says she did not expect it of you, and she says it without anger.', 'good', ['Gave: 6 cases of canned food, 4 face cords of firewood.', 'The word goes around the valley.']);
      }
      if (!has(s, { canned: 1 })) return out('Nothing to set out', 'You can not even give them supper. They take the thanks and leave the sack.', 'good', (giveAll(s, { staples: 3 }), ['Got: 3 bags of staples.']));
      takeAll(s, { canned: 1 }); giveAll(s, { staples: 3 });
      return out('A supper with company', 'The children draw on the back of a feed sack. They tell you about the road to the south.', 'good', ['Gave: 1 case of canned food.', 'Got: 3 bags of staples.', tell(s, 'The father', 0.8, 4)]);
    },
    (s, _e, c) => {
      if (c.mood === 'bad') { takeAll(s, { canned: 3 }); humanity(s, 1); return out('Food at the fence', 'They take it without a word and go.', 'mixed', ['Gave: 3 cases of canned food.']); }
      giveAll(s, { staples: 3 }); return out('Thanks, and the sack', 'You take it and wave them off.', 'good', ['Got: 3 bags of staples.']);
    },
    (s, _e, c, r) => {
      if (c.mood === 'bad') {
        humanity(s, -4); disp(s, nearestHome(s)?.id, -3);
        const lines = ['Word gets around.'];
        if (!domeImmune(s, 'raid') && r() < 0.28 * trouble(s)) { const t = Math.min(4, s.stock.canned); s.stock.canned -= t; lines.push(`In the night somebody takes ${countOf(t, 'cases of canned food')} from the porch.`); return out('Shut out again', 'They go down the drive. The jars are short in the morning.', 'bad', lines); }
        return out('Shut out again', 'They go down the drive and do not look back.', 'bad', lines);
      }
      return out('A good word', 'They go with a good word for you.', 'good');
    },
  ],
  neighbor_calls: [
    (s, _e, c, _r) => {
      if (c.mood === 'bad') { if (!has(s, { canned: 3 })) return out('Not enough', 'You cannot spare it. You help with the fence for an afternoon.', 'mixed', (disp(s, c.nid, 4), [])); takeAll(s, { canned: 3 }); disp(s, c.nid, 14); if (c.nid) recordFavor(s, c.nid, 35); return out('Made right', 'You haul rail and wire all morning. By supper the coolness is gone.', 'good', ['Gave: 3 cases of canned food and a morning.']); }
      giveAll(s, { fresh: 8 }); disp(s, c.nid, 4);
      return out('News over the crate', 'They sit an hour and tell you who is where.', 'good', ['Got: 8 baskets of fresh food.', tell(s, cap(c.who ?? 'They'), 0.85, 5)]);
    },
    (s, _e, c) => {
      if (c.mood === 'bad') { disp(s, c.nid, 6); return out('Sorry', 'It is not enough, but it is something. They nod.', 'mixed'); }
      if (c.nid) recordFavor(s, c.nid, 120); disp(s, c.nid, 3);
      return out('A day of hands', 'Four of them come over with tools. They finish more in a day than you would in a week.', 'good', ['A favor called in: they owe you a little less.']);
    },
    (s, _e, c) => { if (c.mood === 'good') disp(s, c.nid, 4); return out(c.mood === 'bad' ? 'Left cool' : 'A handshake', c.mood === 'bad' ? 'They go home. It stays cool between the two places.' : 'They go home glad.', c.mood === 'bad' ? 'mixed' : 'good'); },
  ],
  peddler_returns: [
    (s, _e, c) => {
      const d = c.deal!, half = Object.fromEntries(Object.entries(d.wants).map(([k, n]) => [k, Math.max(1, Math.ceil((n as number) / 2))])) as Partial<Stock>;
      if (!has(s, half)) return out('You do not have it', `He wants ${goods(half)}.`, 'mixed');
      takeAll(s, half); giveAll(s, d.brings); giveAll(s, { hardware: 1 });
      return out('A friend\'s rate', 'He puts in a little extra and does not say so.', 'good', [`Gave: ${goods(half)}.`, `Got: ${goods(d.brings)}, 1 hardware kit.`]);
    },
    (s) => { if (!has(s, { canned: 2 })) return out('Nothing to set out', 'You cannot give him supper.', 'mixed'); takeAll(s, { canned: 2 }); return out('Supper again', 'He has been farther this year.', 'good', ['Gave: 2 cases of canned food.', tell(s, 'The peddler', 0.9, 6)]); },
    () => out('Nothing today', 'He tips his hat. He will not come this way again.', 'mixed'),
  ],
  hunters_return: [
    (s, _e, c, r) => {
      if (c.mood === 'bad') {
        const talker = Math.max(0, ...s.people.filter((p, k) => !p.kid && s.personState[k]?.needs.died == null).map(p => p.skills.negotiator ?? 0));
        if (domeImmune(s, 'raid') || r() < 0.5 + 0.05 * talker) return out('They left', 'You walk down with a light and a steady voice. They look at the house, and then at you, and go.', 'good');
        takeAll(s, { fresh: 6 }); return out('A deer and a grudge', 'They shrug and drive off with a deer from your ground.', 'bad', ['Lost: 6 baskets of fresh food.']);
      }
      giveAll(s, { fresh: 14 }); return out('A good haunch', 'You give them the back forty for the week.', 'good', ['Got: 14 baskets of fresh food.', tell(s, 'The hunters', 0.75, 7)]);
    },
    (s, _e, c) => {
      if (c.mood === 'bad') { for (const n of homeNeighbors(s)) disp(s, n.id, 1); return out('The neighbors came', 'Three pickups on the fire road with their lights on. The poachers leave without a word.', 'good'); }
      giveAll(s, { fresh: 8 }); return out('Thank you', 'You take the venison and shake their hands.', 'good', ['Got: 8 baskets of fresh food.']);
    },
    (s, _e, c) => {
      if (c.mood === 'bad') { const t = domeImmune(s, 'raid') ? 0 : Math.round(6 * trouble(s)); s.stock.fresh = Math.max(0, s.stock.fresh - t); return out('Let go', 'You watch the lights go down the road.', 'mixed', t ? [`Lost: ${countOf(t, 'baskets of fresh food')}.`] : []); }
      return out('To the public land', 'They go, and the venison goes with them.', 'mixed');
    },
  ],
};

/** Resolve a seasonal card's answer. */
export function resolveSeasonal(s: GameState, e: Encounter, stance: Stance): Outcome {
  const c = e.seasonal;
  if (!c) return out('Nothing', 'There was nothing there.', 'mixed');
  const i = optIndex(e, stance);
  const day = dayIndex(s.clock.t);
  const r = mulberry32(s.seed * 7121 + e.day * 29 + hashId(e.id) + i * 13);
  if (isFolk(c.id)) {
    if (i < 0 || i >= folkOpts(s, c).length) return out('Nothing', 'They go.', 'mixed');
    const o = resolveFolk(s, c, i, r, day);
    seasonalOf(s).seen[c.id] = (seasonalOf(s).seen[c.id] ?? 0) + 1;
    return o;
  }
  const ans = ANSWERS[c.id]?.[Math.max(0, Math.min(i, ANSWERS[c.id].length - 1))];
  if (!ans) return out('Nothing', 'They go.', 'mixed');
  if (i < 0 || i >= c.opts.length) return out('Nothing', 'They go.', 'mixed');
  const o0 = ans(s, e, c, r, i, day), o = { ...o0, title: ownBarn(s, o0.title), text: ownBarn(s, o0.text) };
  seasonalOf(s).seen[c.id] = (seasonalOf(s).seen[c.id] ?? 0) + 1;
  return o;
}

/**
 * What an answer would ask for and not find on the shelf, in words, or null (play 189: "Swap at the friend's rate" was the lit button of a family with no fresh food;
 * the press spent the visit on "You do not have it"). The answer is tried on a copy, so it reads the same rule the press does. Null for any other card.
 */
export function seasonalShort(s: GameState, e: Encounter, stance: Stance): string | null {
  if (!e.seasonal) return null;
  lacked = null;
  if (isFolk(e.seasonal.id)) { const t = folkTake(s, e.seasonal, optIndex(e, stance)); if (t) has(s, t); }
  else resolveSeasonal(structuredClone(s), e, stance);
  const want = lacked as Partial<Stock> | null; lacked = null;
  if (!want) return null;
  const short = (Object.entries(want) as Array<[MaterialId, number]>).filter(([k, n]) => s.stock[k] < n);
  return `Takes ${goods(want)}. You have ${short.map(([k]) => (s.stock[k] < 0.05 ? `no ${k === 'hardware' ? 'hardware kits' : MATERIALS[k].name.toLowerCase()}` : `only ${goods({ [k]: Math.floor(s.stock[k] * 10) / 10 })}`)).join(' and ')}.`;
}

// ── rolling the day ─────────────────────────────────────────────────────

const BASE: ReadonlyArray<SeasonalId> = ['harvest_hands', 'winter_walkers', 'washout', 'peddler', 'fall_hunters'];

/** Weight of each base kind today: the calendar window times the region; nothing out of season. */
export function seasonalWeights(s: GameState, doy: number): Array<[SeasonalId, number]> {
  const w = REGION_WEIGHT[s.site.region];
  const hit = !!s.disaster.kind && s.clock.t >= s.disaster.hitAt;
  const crowd = hit ? 1 + 0.6 * (1 - s.disaster.tracks.law) : 1;
  const out: Array<[SeasonalId, number]> = [];
  const peace = peaceRoadOpen(s);
  BASE.forEach((id, k) => {
    if (!inRange(doy, DAY_RANGE[id as BaseId])) return;
    let x = w[k];
    if (id === 'winter_walkers') x *= crowd;
    if (id === 'peddler') x *= hit ? 0.7 : 1;
    if (id === 'washout' && !homeNeighbors(s).length) x = 0;
    if (x > 0) out.push([id, x]);
  });
  for (const id of EXTRA) {
    if (!inRange(doy, DAY_RANGE[id])) continue;
    let x = EXTRA_WEIGHT[id][s.site.region] ?? 1;
    if (id === 'barn_raising' && !homeNeighbors(s).length) x = 0;
    if (id === 'bee_swarm' && hit) x *= 0.8;
    if (id === 'stray_cat') { if (!strayWelcome(s)) continue; x *= CATS.STRAY_WEIGHT / 0.7; }
    if (x > 0) out.push([id, x * 0.7]);
  }
  if (!peace) out.push(...folkWeights(s, doy));
  return peace ? out.filter(([id]) => PEACE_SAFE.has(id)) : out;
}

/** The day of the year `on`, read from today. */
const doyOn = (s: GameState, today: number, on: number): number => (calendarOf(s.clock).doy - 1 + (on - today)) % 365 + 1;

/** Days from one road visit to the next, for a roll `u` in 0..1. In peace it is slower than after the hit, never faster on Hardcore than on Standard, and never longer than PEACE_MAX. */
export function roadGap(s: GameState, peace: boolean, u: number): number {
  const c = diffOf(s.disaster).cadence, days = SEASONAL.GAP + SEASONAL.SPREAD * u;
  return Math.round(peace ? Math.min(SEASONAL.PEACE_MAX, days * Math.max(1, c) * SEASONAL.PEACE_GAP_K) : days * c);
}

/**
 * The seasonal card for today, or null. Called by `gateDay` once the gate is free and nothing else is due (no wave in its warning days, nobody
 * absent). A chain card that has come due goes first; otherwise a roll among the kinds in season, weighted by region, no sooner than the gap
 * after the last. The new card is set as the pending one by the caller.
 */
export function seasonalDay(s: GameState, day: number): Encounter | null {
  if (!SEASONAL_SWITCH.on || !SEASONAL.enabled) return null;
  const peace = peaceRoadOpen(s);
  if (!quietBetweenEras(s) && !peace && day < Math.floor(s.disaster.hitAt) + SEASONAL.SETTLE) return null;
  const st = seasonalOf(s);
  st.chains = st.chains.filter(c => day <= c.due + SEASONAL.STALE);
  const r = rngFor(s, day, 1);
  const ci = st.chains.findIndex(c => c.due <= day);
  if (ci >= 0) {
    const c = st.chains[ci];
    // a neighbor who has left cannot knock
    if (c.nid && s.neighbors.find(n => n.id === c.nid)?.status !== 'home') { st.chains.splice(ci, 1); return null; }
    st.chains.splice(ci, 1);
    (st.last ??= {})[c.id] = day;
    return build(s, c.id, day, c, r);
  }
  const c = diffOf(s.disaster).cadence, k = peace ? Math.max(1, c) * SEASONAL.PEACE_GAP_K : c;
  if (st.next < 0) { st.next = day + Math.round(SEASONAL.GAP * k * (0.5 + r())); return null; }
  if (day < st.next) return null;
  if (peace && day - (s.gate.history[s.gate.history.length - 1]?.day ?? -999) < SEASONAL.PEACE_APART) return null;
  const { doy } = calendarOf(s.clock);
  // a kind that came lately is rolled at a fraction of its weight (it still comes when it is the only one in season)
  const w = seasonalWeights(s, doy).map(([id, v]) => [id, st.last?.[id] !== undefined && day - st.last[id]! < SEASONAL.RECENT_DAYS ? v * SEASONAL.RECENT_K : v] as [SeasonalId, number]);
  if (!w.length) { st.next = day + 6; return null; }
  const tot = w.reduce((a, [, x]) => a + x, 0);
  let x = r() * tot, pick = w[0][0];
  for (const [id, v] of w) { x -= v; if (x <= 0) { pick = id; break; } }
  (st.last ??= {})[pick] = day;
  st.next = day + roadGap(s, peace, r());
  // the friendly kinds leave three holes in the year (mid April, the turn of July, early December): a visit that would fall in one comes a little sooner, not weeks later
  if (peace) for (let n = 0, d0 = st.next; n < 30 && !seasonalWeights(s, doyOn(s, day, st.next)).length; n++) { if (st.next - 1 <= day + SEASONAL.GAP) { st.next = d0; break; } st.next--; }
  return build(s, pick, day, {} as Pick<ChainEntry, 'nid' | 'who' | 'mood' | 'deal'>, r);
}

/** The Field Guide's words for each seasonal card: [name, when it comes, what the answers cost and bring]. */
export const SEASONAL_GUIDE: ReadonlyArray<[string, string, string]> = [
  ['Harvest hands', 'Fall, most often on grain and orchard land.', 'Hire them for the week (wages and meals, a big haul of fresh food, and they may come back next harvest), take two for a day, a hot meal and the road, or no.'],
  ['A family in the cold', 'Winter, most often in the north.', 'Bring them in for the night (5 cases of canned food, 4 face cords of firewood), blankets at the fence, point them on, or shut the gate. How you answer decides whether they come back with thanks or are seen again, thinner.'],
  ['The road is out', 'Spring, most often in wet hill country, if a neighbor is home.', 'Send a crew with gravel and planks, lend the truck, radio the county, or leave it. A neighbor remembers it later, for good or ill.'],
  ['A peddler\'s wagon', 'Late summer.', 'Swap at his price, supper and news (he may leave a rumor, true or not; a scout can check it), or wave him on. If you were fair he comes back next summer with better goods.'],
  ['Hunters at the property line', 'Fall, most often in timber country.', 'Let them hunt for a share, warn them off (your best talker decides it), or send them to the public land. Turned off badly, they may be back after dark.'],
  ['A seed swap at the gate', 'Late winter, most often in the mountains and the hills.', 'Trade 4 cases of canned food for a season of heirloom seed, swap a season of your own saved seed for one (and a neighbor who likes how you farm), sit and talk seed, or wish them luck.'],
  ['A wandering smith', 'Fall, most often in hill and plains country.', 'Put him to work (wages, 2 cases of canned food; up to two worn tools brought back to use, each a little weaker for it), give him supper and the road news, or wave him on. If you were fair he comes back next fall and mends up to three tools free.'],
  ['A barn raising', 'Summer, if a neighbor is home; most often on plains and in the Midwest.', 'Send two people and a dish (2 cases of canned food), send lumber too (2 bundles of lumber, 2 cases of canned food, a plate of food back), wish them well, or stay home. A neighbor remembers it later.'],
  ['Neighbors cutting ice', 'Deep winter, in the north.', 'Spend the day cutting (1 case of canned food, a small chance of a strain, about 10 baskets of fresh food kept cold), buy a few blocks, or watch from the road.'],
  ['A swarm in the orchard (or by the lane)', 'Late spring.', 'Box it for a free nucleus colony of bees, call a beekeeper neighbor, or let it go.'],
  ['A strange heifer in the pasture', 'Spring, most often on plains and farm country, if a neighbor is home.', 'Walk her home, pen her and send word, keep her (about 18 baskets of fresh food, and the word that goes around), or let her wander. A neighbor remembers it later.'],
  ['A thin cat in the barn (or by the door)', 'Any season, Standard only, while the place keeps fewer than four cats.', 'Take it in (a cat that keeps mice off the sacks; it comes unvaccinated, maybe sick, and ages like any pet), put out a dish for 1 case of canned food (about half the time it stays), or shoo it off.'],
  ['A pet that is suffering', 'Standard only, after five days of a dog or a cat (not old) badly sick or hurt.', 'Let it go (a vet\'s bill, or a dose from the medicine shelf), try one more treatment (the card states the chance and the cost), or wait and keep it comfortable (the card returns in two weeks; a long suffering weighs heavier).'],
  ['A son or daughter is seeing someone', 'Any quiet stretch of peace, once for each courtship; both of them grown.', 'Have them to supper, give it time, warn them off, or leave it to them. The card states each chance. See Courtship and children.'],
  ['A child wants to learn a trade', 'Once, from the 14th birthday, in a quiet stretch of peace.', 'A year beside a grown hand of the place, two afternoons a week with a neighbor ($120 of favors), a season away ($900), or let it come as it comes. See An apprentice year.'],
  ['A canning bee on the porch', 'Late summer, most often in the hills and the South.', 'Give the day and the stove (1 hardware kit, about 12 cases of canned food), lend the jars and the canner (1 hardware kit, about 5 cases of canned food), buy a bushel of tomatoes, or wish them luck.'],
  ['Woodcutters with a splitter', 'Fall, most often in timber country.', 'Buy a cord, work the splitter for a share, trade 2 hardware kits for two cords, or wave them on.'],
  ['Frost tonight', 'Fall, before the first hard freeze.', 'Everybody out with sheets and buckets (about 12 baskets of fresh food saved), cover only the beds (1 bundle of lumber, about 6 baskets of fresh food), pick what is ripe, or let it come.'],
  ['A fiddle and a banjo on the road', 'Deep winter, most often in the hills.', 'A supper and a night in the barn, or under your roof with no barn (3 cases of canned food, 2 face cords of firewood), invite the neighbors and make a night of it (5 cases of canned food, 2 face cords of firewood), a hot drink at the door, or send them on.'],
  ['A truck buried to the axles', 'Late winter, in the north and the mountains, in mud season.', 'Pull him out with the truck (1 can of fuel), lay planks and gravel (1 bundle of lumber), coffee and a call to his dispatcher, or leave him to it.'],
  ['Visitors in the quiet years', 'Every difficulty, from the second month of peace, before the warning signs.', 'The friendly ones only (a peddler, a smith, hands for the harvest, a canning bee, woodcutters, fiddlers, a truck in the mud, a swarm, ice, a frost) come up the county road, about four or five a year and never more than about three and a half months apart, each with its cost stated and a free way to decline. They keep clear of a week when a relative or a neighbor has just called. Hunters, strangers on foot and neighbor chains wait for the collapse.'],
  ['Cards that come back', 'A season or a year later.', 'The hands, the family, the neighbor, the peddler, the hunters and the smith each return once, shaped by what you did. Every answer states its cost on the card. On Cozy nothing is stolen and nobody is hurt, and a powered dome keeps outside strangers from taking or harming anything under the shell.'],
];
