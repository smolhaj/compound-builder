/**
 * What an infection needs, on the card (playthru 111: a wound read "(infected)" for 900 days while the row said "No medical kit on the shelf" and sold
 * a kit every ten days). A kit is dressings first: they use it up a tenth at a time, and a kit under 0.4 no longer holds a course of antibiotics,
 * so the infection went on beside a shelf that did not read as empty. Dressings do not cure it. This says which of the three it is (no course on
 * the shelf, a course held back for serious cases, a course running) and offers the one step that treats it. No rule of illness changes. Pure.
 */
import { casesOf, courses, medicalOf } from './medical';
import { MATERIALS } from './materials';
import { orderCost, orderProblem, prices } from './economy';
import { usdShort } from './spendGuard';
import { dayIndex, type GameState, type OrderLine } from './state';
import { joinNames } from './kin';
import { MD, depthOn } from './medicalDepth';
import { pluralize } from './words';
import type { GoalAct } from './firstHour';

/** Courses to order for one infected person: the course, and one more in case it is not finished. */
export const COURSES_EACH = 2;

export interface InfectionRow { title: string; sub: string; tone: 'bad' | 'warn'; act?: { label: string; act: GoalAct } }

export function infectionRow(s: GameState): InfectionRow | null {
  const day = dayIndex(s.clock.t);
  const sick = s.people.filter((_, i) => { const n = s.personState[i]?.needs; return n && n.died == null && !n.left && !n.taken; })
    .map(p => ({ p, cs: casesOf(s, p.id).filter(h => h.med!.kind === 'infection') })).filter(x => x.cs.length);
  if (!sick.length) return null;
  const on = (h: typeof sick[number]['cs'][number]) => h.med!.abx !== undefined && day - h.med!.abx < MD.COURSE && h.med!.early === undefined;
  const open = sick.filter(x => x.cs.some(h => !on(h) && h.med!.early === undefined));
  const who = (xs: typeof sick) => joinNames(xs.map(x => x.p.first));
  if (!open.length) {
    const running = sick.filter(x => x.cs.some(on));
    return { tone: 'warn', title: running.length ? `${who(running)} on antibiotics for an infection` : `${who(sick)} stopped the antibiotics early`,
      sub: running.length ? `A course takes about ${pluralize(MD.COURSE, 'day')}. Rest does the remainder.` : 'It may come back within a week. Keep a course on the shelf.' };
  }
  const have = courses(s), title = `${who(open)}: an infection that needs antibiotics`;
  // a course is on the shelf, and the household keeps it for the serious cases (the People tab's switch): one tap uses it now
  const held = open.every(x => x.cs.some(h => h.med!.care === 'waiting: saved for worse cases'));
  if (have >= 1) return { tone: 'bad', title, sub: held && medicalOf(s).policy === 'serious'
      ? `${pluralize(have, 'course')} on the shelf, held back for serious cases.${depthOn(s) ? ' Used on every mild case they work less well next time.' : ''} People has the switch.` : `${pluralize(have, 'course')} on the shelf: the next round of care starts it.`,
    ...(held && medicalOf(s).policy === 'serious' ? { act: { label: 'Give the antibiotics now', act: { type: 'medPolicy' as const, policy: 'all' as const } } } : {}) };
  const due = s.orders.filter(o => o.status === 'ordered' && o.lines.some(l => l.material === 'antibiotics' || l.material === 'meds'));
  if (due.length) { const d = Math.ceil(Math.min(...due.map(o => o.dueAt)) - s.clock.t); return { tone: 'bad', title, sub: `Medicine is on order${d > 0 ? `, due in ${pluralize(d, 'day')}` : ', late'}. Dressings alone do not cure it.` }; }
  const lines: OrderLine[] = [{ material: 'antibiotics', qty: open.length * COURSES_EACH }], prob = orderProblem(s, lines);
  const one: OrderLine[] = [{ material: 'antibiotics', qty: 1 }], pick = prob === 'cannot_afford' && !orderProblem(s, one) ? one : lines, n = pick[0].qty;
  // someone else's open wound wants dressings too, and the shelf has none: the kit goes on the same truck
  const both: OrderLine[] = [...pick, { material: 'meds', qty: 1 }];
  if (s.stock.meds < 0.1 && !orderProblem(s, both) && s.people.some(p => casesOf(s, p.id).some(h => h.med!.kind === 'wound' || h.med!.kind === 'burn'))) pick.push({ material: 'meds', qty: 1 });
  return { tone: 'bad', title, sub: `No course on the shelf${s.stock.meds >= 0.1 ? ': what is left of the kit is dressings' : ''}. Dressings alone do not cure it.`,
    ...(!orderProblem(s, pick) ? { act: { label: `Order ${pluralize(n, 'course')} of ${MATERIALS.antibiotics.name.toLowerCase()}${pick.length > 1 ? ' and a kit' : ''} (${usdShort(orderCost(pick, prices(s)))})`, act: { type: 'order' as const, lines: pick } } } : {}) };
}
