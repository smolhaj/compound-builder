/**
 * The fourth tier of goals ("Elder years") and the late pressure ramp. Measured in docs/depth/latelife.md: after the peace-year projects and the
 * Established mark the goal card has nothing left to say for the 8 years to the Founded mark (cash piles up, 1 raid in 19 years in one long run,
 * the same 11 to 17 gate cards a year from year 1 to year 19). Six more long jobs, built only from systems that already exist, each with dynasty
 * points and a one-time perk, opening once the place is Established. Standard only; nothing is required; no new state (done ids go in
 * `lineage.projects` beside the peace-year ones, prefixed `el_`). A rich start scores nothing. Pure.
 *
 * Late pressure: a Standard place that has stood past year 10 is noticed again (`latePressure`), a small step up to a ceiling, folded into
 * `eraPressure` so every reader of raid pressure sees it. Cozy and Hardcore are unchanged.
 */
import type { FirstHour } from './firstHour';
import { fin, stake, tierOf, type Spec } from './midGoals';
import { award, chronicle } from './lineage';
import { ringsHolding } from './rings';
import { levelFor } from './skills';
import { SKILL_IDS } from './family';
import { dayIndex, type GameState } from './state';
import { pluralize } from './words';
export { latePressure, LATE } from './eraPressure';

export const ELDER_HEADING = 'Elder years';
export const ELDER = { TABLE: 8, MASTER: 7, MARKET_USD: 25_000, RINGS: 3, FRIENDS: 5, FRIENDS_AT: 60 } as const;

const standard = (s: Pick<GameState, 'disaster'>): boolean => (s.disaster?.difficulty ?? 'standard') === 'standard';
const alive = (s: GameState, id: string) => { const ps = s.personState.find(x => x.id === id); return !!ps && ps.needs.died == null && !ps.needs.left; };

export interface ElderDef { id: string; points: number; perk: { cash?: number; stock?: Record<string, number>; line: string } }
export const ELDER_PROJECTS: ElderDef[] = [
  { id: 'el_heir', points: 40, perk: { stock: { seed_heirloom: 2 }, line: 'A child of the place is a grown hand now: two more seasons of heirloom seed come out of the family chest.' } },
  { id: 'el_table', points: 35, perk: { cash: 3000, line: `A table of ${ELDER.TABLE}: neighbors bring work and goods to a place that big, worth $3,000.` } },
  { id: 'el_master', points: 30, perk: { stock: { meds: 2 }, line: 'A master of the craft teaches at the bench; the county sends two medical kits for the lessons.' } },
  { id: 'el_market', points: 30, perk: { cash: 2500, line: 'The standing routes pay a year-end bonus: $2,500.' } },
  { id: 'el_rings', points: 40, perk: { stock: { hardware: 15 }, line: 'Three rings of wall: the crews that built the third leave fifteen bundles of hardware.' } },
  { id: 'el_friends', points: 30, perk: { cash: 2000, line: 'Five households stand with you; one of them settles an old account: $2,000.' } },
];
export const ELDER_IDS = ELDER_PROJECTS.map(p => p.id);

/** Open once the place is Established, on Standard, for a scored run. */
export const elderOpen = (s: GameState): boolean => standard(s) && !!s.lineage.established && !s.lineage.unscored;

function specs(s: GameState): Spec[] {
  const people = s.people.filter(p => alive(s, p.id));
  const heir = people.some(p => p.bornHere && !p.kid);
  const best = Math.max(0, ...people.filter(p => !p.kid).flatMap(p => SKILL_IDS.map(k => levelFor(s, p, k))));
  const sold = Math.round(s.chains?.sold ?? 0), rings = ringsHolding(s), post = fin(s, k => k === 'trade_post') > 0;
  const friends = s.neighbors.filter(n => n.status === 'home' && n.disposition >= ELDER.FRIENDS_AT).length;
  return [
    { id: 'el_heir', short: 'An heir', title: 'A child of the place grown', done: heir,
      line: heir ? 'A grown child born here' : 'No one born on the place is grown yet',
      why: 'The first child to come of age on the land is the proof a place is a home and not a camp. Children, a couple and years do it.',
      reward: { title: 'An heir', line: 'The land has its own people now.' }, act: { label: 'Open the family', act: { type: 'open', right: 'family' } } },
    { id: 'el_table', short: 'A full table', title: `A table of ${ELDER.TABLE}`, done: people.length >= ELDER.TABLE,
      line: `${pluralize(people.length, 'person', 'people')} at the table, ${ELDER.TABLE} wanted`,
      why: 'More hands carry more fields, more watches and more winters. Take in the people who ask and are vetted, and let the children grow.',
      reward: { title: 'A full table', line: 'Eight sit down to supper.' }, act: { label: 'Open Outside', act: { type: 'open', right: 'outside' } } },
    { id: 'el_master', short: 'A master craftsman', title: `Someone at level ${ELDER.MASTER} in a craft`, done: best >= ELDER.MASTER,
      line: `The best hand here is at level ${best}, ${ELDER.MASTER} wanted`,
      why: 'Skill grows slowly and only by doing and by teaching. A master at the bench lifts every child who learns beside them.',
      reward: { title: 'A master', line: 'What breaks gets mended right.' }, act: { label: 'Open the family', act: { type: 'open', right: 'family' } } },
    { id: 'el_market', short: 'A market', title: `$${ELDER.MARKET_USD.toLocaleString('en-US')} sold on the road`, done: sold >= ELDER.MARKET_USD,
      line: `$${sold.toLocaleString('en-US')} sold on the standing routes, $${ELDER.MARKET_USD.toLocaleString('en-US')} wanted`,
      why: 'Flour, wool, soap and iron made here and sold along the road turn spare cash and spare hours into a name. Open routes in the trade panel.',
      reward: { title: 'A market', line: 'The road knows what you make.' }, act: post ? { label: 'Open Outside', act: { type: 'open', right: 'outside' } } : stake(s, 'trade_post', 'Stake a trade post') },
    { id: 'el_rings', short: 'Three rings', title: `${ELDER.RINGS} rings of wall`, done: rings >= ELDER.RINGS,
      line: `${pluralize(rings, 'ring')} holding, ${ELDER.RINGS} wanted`,
      why: 'An old place is a known place. A third line behind the second makes every crew pay twice more for the same yard.',
      reward: { title: 'Three lines', line: 'Nothing falls in one night.' }, act: { label: 'Open Defense', act: { type: 'open', right: 'defense' } } },
    { id: 'el_friends', short: 'Five friends', title: `${ELDER.FRIENDS} households that stand with you`, done: friends >= ELDER.FRIENDS,
      line: `${friends} of ${ELDER.FRIENDS} households think well of you`,
      why: 'In the long years the neighbors are the second wall. Fair swaps, kept favors and barn raisings earn it.',
      reward: { title: 'A circle', line: 'The county stands with you.' }, act: { label: 'Open Outside', act: { type: 'open', right: 'outside' } } },
  ];
}

export const elderGoals = (s: GameState): FirstHour => tierOf(ELDER_HEADING, specs(s));

/** Daily: award each newly finished elder project once, ever. Returns log lines. */
export function elderDay(s: GameState): string[] {
  const out: string[] = [];
  if (!elderOpen(s)) return out;
  const L = s.lineage, done = (L.projects ??= []), open = specs(s);
  for (const d of ELDER_PROJECTS) {
    if (done.includes(d.id) || !open.find(x => x.id === d.id)?.done) continue;
    done.push(d.id); award(L, 'projects', d.points);
    if (d.perk.cash) s.money += d.perk.cash;
    for (const [k, n] of Object.entries(d.perk.stock ?? {})) (s.stock as unknown as Record<string, number>)[k] = ((s.stock as unknown as Record<string, number>)[k] ?? 0) + n;
    const name = open.find(x => x.id === d.id)!.title;
    chronicle(s, 'milestone', `Elder-years project finished: ${name}.`);
    out.push(`Elder-years project finished: ${name} (+${d.points} dynasty points). ${d.perk.line}`);
  }
  return out;
}
