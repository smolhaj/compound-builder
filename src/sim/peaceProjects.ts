/**
 * The third tier of goals ("Peace-year projects") and the dynasty tiers. After "Settle in" (sim/midGoals.ts, about years 1 and 2) the goal
 * card went quiet for years while cash idled and the pantry filled (playtest 2026-11-30: $200k idle, 11 years of food by year 9). These nine
 * multi-year projects are built from systems that already exist (rings, firewood, pantry, skills, neighbors, farm kit, towers, the shop).
 * Each has one honest line, a plain reason, a dynasty-score award and a one-time perk when it is first finished. They open once "Settle in"
 * is complete, in peacetime (no impact or survival phase running); a rich start is outside the score and gets no awards. Nothing is required.
 *
 * Dynasty tiers: the score (`Lineage.points`) names three targets. Each gives a real, one-time boon the first day it is reached: an
 * heirloom seed pool (250), a neighbor alliance (500), a cache set aside for the next generation (1,000). Pure, seeded by nothing (no dice).
 */
import type { FirstHour } from './firstHour';
import { fin, goingUp, stake, tierOf, midGoals, type Spec } from './midGoals';
import { award, chronicle } from './lineage';
import { ringsHolding } from './rings';
import { planCloseRing, ringUnderway } from './closeRing';
import { once } from './readOnce';
import { firewoodDays } from './heating';
import { daysOfFood } from './needs';
import { courses } from './medical';
import { levelFor } from './skills';
import { ledgerOf, CREDIT_CAP } from './neighborLedger';
import { dayIndex, type GameState } from './state';
import { pluralize } from './words';

/** Settle-in goals done (of 6) that open the peace-year projects: the card no longer waits on the last two (owner goals pass, 2026-12-01). */
export const PEACE_OPENS_AT = 4;
export const PEACE_HEADING = 'Peace-year projects';
const TOWERS = (k: string) => k === 'rise_lookout' || k.startsWith('watchtower');
const alive = (s: GameState, id: string) => s.personState.find(x => x.id === id)?.needs.died == null;
const HOME = (s: GameState) => s.neighbors.filter(n => n.status === 'home');
/** The peace buildings (game/buildkit/civicBuildings.ts). Each is an extra way to finish its project; the skill and kit paths still work. */
export const hasSchoolroom = (s: GameState): boolean => fin(s, k => k === 'schoolroom') > 0;
export const hasGrainMill = (s: GameState): boolean => fin(s, k => k === 'grain_mill') > 0;
export const hasClinicHouse = (s: GameState): boolean => fin(s, k => k === 'clinic') > 0;
export const hasTradePost = (s: GameState): boolean => fin(s, k => k === 'trade_post') > 0;
/** With a trade post on the road, two friendly households are enough for the friends project (three without one). */
export const friendsNeeded = (s: GameState): number => hasTradePost(s) ? FRIENDS_N - 1 : FRIENDS_N;
/** A working farm: field, orchard and barnyard; a grain mill turns the field's grain into flour and stands in for either the orchard or the barnyard. */
export const farmDone = (farm: boolean, orchard: boolean, yard: boolean, mill: boolean): boolean => farm && ((orchard && yard) || (mill && (orchard || yard)));
export const FUEL_YEARS = 3, FOOD_YEARS = 2, FRIENDS_AT = 60, FRIENDS_N = 3, GUARDS_N = 3, TOWERS_N = 3, TEACHER_LEVEL = 3, MEDIC_LEVEL = 3;

export interface Perk { cash?: number; stock?: Record<string, number>; credit?: number; line: string }
export interface ProjectDef { id: string; points: number; perk: Perk }
export const PROJECTS: ProjectDef[] = [
  { id: 'pp_ring2', points: 40, perk: { credit: 30, line: 'The neighbors have seen a place that holds: every household at home thinks better of you.' } },
  { id: 'pp_fuel', points: 30, perk: { stock: { fuel: 5 }, line: 'Surplus cordwood sold up the road comes back as five cans of fuel.' } },
  { id: 'pp_food', points: 30, perk: { stock: { seed_heirloom: 1 }, line: 'A neighbor trades a season of heirloom seed for a look at your pantry.' } },
  { id: 'pp_school', points: 30, perk: { cash: 1500, line: 'Neighbors pay in goods to send their children to the schoolroom: $1,500.' } },
  { id: 'pp_clinic', points: 30, perk: { stock: { meds: 2 }, line: 'The county nurse leaves two medical kits for the place that keeps a clinic.' } },
  { id: 'pp_friends', points: 35, perk: { cash: 2000, line: 'Friends on the road settle an old account: $2,000.' } },
  { id: 'pp_farm', points: 30, perk: { stock: { seed: 2 }, line: 'The working farm saves two seasons of seed for the shelf.' } },
  { id: 'pp_towers', points: 25, perk: { stock: { hardware: 10 }, line: 'The tower crews leave ten bundles of spare hardware.' } },
  { id: 'pp_shop', points: 25, perk: { stock: { hardware: 10 }, line: 'The forge turns scrap into ten bundles of hardware.' } },
];
export const PROJECT_IDS = PROJECTS.map(p => p.id);

function specs(s: GameState): Spec[] {
  const rings = ringsHolding(s), canClose = rings === 0 && !ringUnderway(s) && once(s, 'closeRingWhole', () => planCloseRing(s).runs.some(r => r.pts.length > 3 && Math.hypot(r.pts[0][0] - r.pts.at(-1)![0], r.pts[0][1] - r.pts.at(-1)![1]) < 0.6)), fuel = firewoodDays(s, 365 * FUEL_YEARS);
  const fuelDays = Math.round(fuel.endless ? 365 * FUEL_YEARS : fuel.days), food = Math.round(Math.min(daysOfFood(s), 9999));
  const kids = s.people.filter(p => p.kid && alive(s, p.id)).length;
  const adults = s.people.filter(p => !p.kid && alive(s, p.id));
  const teacher = adults.some(p => levelFor(s, p, 'teacher') >= TEACHER_LEVEL), medic = adults.some(p => levelFor(s, p, 'medic') >= MEDIC_LEVEL);
  const friends = HOME(s).filter(n => n.disposition >= FRIENDS_AT).length;
  const farm = fin(s, k => k === 'field') > 0, orchard = fin(s, k => k.startsWith('orchard')) > 0, yard = fin(s, k => k === 'barnyard') > 0;
  const towers = fin(s, TOWERS), forge = fin(s, k => k === 'forge') > 0, shop = fin(s, k => k === 'workshop') > 0;
  const kit = courses(s), clin = hasClinicHouse(s), school = hasSchoolroom(s), mill = hasGrainMill(s), post = hasTradePost(s), need = friendsNeeded(s);
  return [
    // (with no ring holding yet the step is the first one: the card said "A second ring of wall" over "close the first", regress160. The one-tap order only where it comes out as one closed
    // wall: cut up by an older fence it never counts as a ring)
    { id: 'pp_ring2', short: rings ? 'Second ring' : 'First ring', title: rings ? 'A second ring of wall' : 'Close the first ring of wall', done: rings >= 2,
      line: rings >= 2 ? `${rings} rings hold` : rings ? `${pluralize(rings, 'ring')} holding; a second line behind the first` : ringUnderway(s) ? 'The first ring is going up' : 'No wall closes round the homes yet; a second ring comes after it',
      why: 'A breach of the outer wall then costs the raiders a second fight, and the family a second chance to fall back. The Defense tab plans the inner ring.',
      reward: { title: 'Defense in depth', line: 'The neighbors have seen a place that holds.' }, act: canClose ? { label: 'Close the ring', act: { type: 'ringWall' } } : { label: rings ? 'Open Defense' : 'Close it in Defense', act: { type: 'open', right: 'defense', page: 'walls' } } },
    { id: 'pp_fuel', short: 'Three winters of wood', title: `${FUEL_YEARS} years of firewood`, done: fuel.endless || fuel.days >= 365 * FUEL_YEARS,
      line: `${pluralize(fuelDays, 'day')} of firewood stacked, ${365 * FUEL_YEARS} wanted`,
      why: 'Seasoned wood is the one fuel nobody can cut off. Three winters in the shed ride out a lost harvest, a sick year or a siege.',
      reward: { title: 'A long woodpile', line: 'Three winters stacked and dry.' }, act: { label: 'Open Supplies', act: { type: 'open', right: 'supplies' } } },
    { id: 'pp_food', short: 'Two years of food', title: `${FOOD_YEARS} years of food put by`, done: food >= 365 * FOOD_YEARS,
      line: `${pluralize(food, 'day')} of food on hand, ${365 * FOOD_YEARS} wanted`,
      why: 'Past one year the pantry buys nothing but time, and time is what a long collapse takes. Two years outlasts most droughts.',
      reward: { title: 'Two years ahead', line: 'No single bad season can corner the family.' }, act: { label: 'Open the pantry', act: { type: 'open', right: 'supplies', supplies: 'stores' } } },
    { id: 'pp_school', short: 'A schoolroom', title: 'A schoolroom for the children', done: kids > 0 && (teacher || school),
      line: kids === 0 ? 'No children in the house to teach yet' : school ? 'The schoolroom is open' : teacher ? 'Teaching' : `Nobody here teaches at level ${TEACHER_LEVEL} yet; a teacher or tutoring books help, or build a schoolroom`,
      why: 'Children who learn at a table become the hands a long game needs. A grown-up good at teaching also lifts what the others learn.',
      reward: { title: 'A schoolroom', line: 'The children learn at a table, not in the dirt.' }, act: kids > 0 && !school && !teacher ? stake(s, 'schoolroom', 'Stake a schoolroom') : { label: 'Open the family', act: { type: 'open', right: 'family' } } },
    { id: 'pp_clinic', short: 'A clinic', title: 'A clinic corner', done: (medic || clin) && kit >= 6,
      line: `${clin ? 'The clinic is open' : medic ? 'A medic is here' : `Nobody here treats at level ${MEDIC_LEVEL}`}; ${pluralize(kit, 'course')} of medicine on the shelf, 6 wanted`,
      why: 'A trained medic (or a clinic building with its cots and sink) and six courses of medicine turn an infection or a breech birth from a death sentence into a bad week.',
      reward: { title: 'A clinic corner', line: 'Sickness has somewhere to go.' }, act: !clin && !medic ? stake(s, 'clinic', 'Stake a clinic') : { label: 'Open Supplies', act: { type: 'open', right: 'supplies' } } },
    { id: 'pp_friends', short: 'Friends on the road', title: 'Three households you trade with', done: friends >= need,
      line: `${friends} of ${need} households think well of you${post ? ' (the trade post counts for one)' : ''}`,
      why: 'Neighbors who trade fairly send word when trouble is coming and take in a hurt traveler. Swap goods and call in favors to earn it.',
      reward: { title: 'A circle of friends', line: 'The road has friendly doors.' }, act: !post && friends < FRIENDS_N ? stake(s, 'trade_post', 'Stake a trade post') : { label: 'Open Outside', act: { type: 'open', right: 'outside', page: 'neighbors' } } },
    { id: 'pp_farm', short: 'A working farm', title: 'A working farm', done: farmDone(farm, orchard, yard, mill),
      line: `${farm ? 'Field' : 'no field'}, ${orchard ? 'orchard' : 'no orchard'}, ${yard ? 'barnyard' : 'no barnyard'}${mill ? ', grain mill' : ''}`,
      why: 'Grain, fruit and animals together feed the place without the shop and give the neighbors something to trade for.',
      reward: { title: 'A working farm', line: 'Grain, fruit and stock on the place.' }, act: stake(s, farm ? orchard ? 'barnyard' : 'orchard' : 'field', farm ? orchard ? 'Stake a barnyard' : 'Stake an orchard' : 'Stake a field') },
    { id: 'pp_towers', short: 'Three lookouts', title: `${TOWERS_N} lookouts or towers`, done: towers >= TOWERS_N,
      line: `${towers} of ${TOWERS_N} standing`,
      why: 'Three eyes cover the road, the creek and the back line, so nothing walks up unseen from any side.',
      reward: { title: 'Every side watched', line: 'No blind side to the place.' }, act: stake(s, 'rise_lookout', 'Stake a lookout') },
    { id: 'pp_shop', short: 'Forge and workshop', title: 'A forge and a workshop', done: forge && shop,
      line: `${forge ? 'Forge' : 'no forge'}, ${shop ? 'workshop' : 'no workshop'}`,
      why: 'Tools, hinges and traps wear out for good once the shop stops delivering. A forge and a bench make them here.',
      reward: { title: 'A shop of our own', line: 'What breaks gets mended.' }, act: stake(s, forge ? 'workshop' : 'forge', forge ? 'Stake a workshop' : 'Stake a forge') },
  ];
}

/** The tier opens once "Settle in" is done, after the first full year and in peacetime. */
export const peaceOpen = (s: GameState): boolean => dayIndex(s.clock.t) >= 365 && s.disaster.phase !== 'impact' && s.disaster.phase !== 'survival' && midGoals(s).done >= PEACE_OPENS_AT;
export const peaceGoals = (s: GameState): FirstHour => once(s, 'peaceGoals', () => tierOf(PEACE_HEADING, goingUp(s, specs(s))));

// ---- dynasty tiers ----
export interface DynastyTier { id: string; name: string; points: number; perk: string }
export const DYNASTY_TIERS: DynastyTier[] = [
  { id: 'rooted', name: 'Rooted', points: 250, perk: 'An heirloom seed pool: three seasons of open-pollinated field seed that comes true year after year.' },
  { id: 'known', name: 'Known hereabouts', points: 500, perk: 'A neighbor alliance: every household at home owes you a little goodwill, and trusts you with it.' },
  { id: 'dynasty', name: 'A dynasty', points: 1000, perk: `A cache set aside for the next generation: $10,000, a year of staples and a stack of hardware.` },
];
export const tierOfScore = (points: number): DynastyTier | null => [...DYNASTY_TIERS].reverse().find(t => points >= t.points) ?? null;
export const nextTier = (points: number): DynastyTier | null => DYNASTY_TIERS.find(t => points < t.points) ?? null;

function grant(s: GameState, p: Perk): void {
  if (p.cash) s.money += p.cash;
  for (const [k, n] of Object.entries(p.stock ?? {})) (s.stock as unknown as Record<string, number>)[k] = ((s.stock as unknown as Record<string, number>)[k] ?? 0) + n;
  if (p.credit) { const L = ledgerOf(s); for (const n of HOME(s)) { const h = (L.houses[n.id] ??= { credit: 0, since: dayIndex(s.clock.t), lastSwap: -999, lastFavor: -999, lastCool: -999 }); h.credit = Math.min(CREDIT_CAP, h.credit + p.credit); } }
}
const TIER_GRANT: Record<string, Perk> = {
  rooted: { stock: { seed_heirloom: 3 }, line: '' },
  known: { credit: 60, line: '' },
  dynasty: { cash: 10000, stock: { staples: 365, hardware: 25 }, line: '' },
};

/** Daily: award each newly finished project (once, ever) and each dynasty tier reached (once). Returns log lines. Rich starts score nothing. */
export function peaceDay(s: GameState): string[] {
  const L = s.lineage, out: string[] = [];
  if (L.unscored) return out;
  const done = (L.projects ??= []), got = (L.tiers ??= []);
  if (peaceOpen(s)) {
    const open = specs(s);
    for (const d of PROJECTS) {
      if (done.includes(d.id) || !open.find(x => x.id === d.id)?.done) continue;
      done.push(d.id); award(L, 'projects', d.points); grant(s, d.perk);
      const name = open.find(x => x.id === d.id)!.title;
      chronicle(s, 'milestone', `Project finished: ${name}.`); out.push(`Project finished: ${name} (+${d.points} dynasty points). ${d.perk.line}`);
    }
  }
  for (const t of DYNASTY_TIERS) {
    if (got.includes(t.id) || L.points < t.points) continue;
    got.push(t.id); grant(s, TIER_GRANT[t.id]);
    chronicle(s, 'milestone', `Dynasty tier: ${t.name}.`); out.push(`Dynasty tier reached: ${t.name} (${t.points.toLocaleString('en-US')} points). ${t.perk}`);
  }
  return out;
}
