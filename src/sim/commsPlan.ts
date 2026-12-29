/**
 * The family communication and reunion plan (docs/comms/family_plan.md; DECISIONS 2026-12-11 "Family plan"). Standard only, pure.
 *
 * Preppers and agencies agree on one plan: an out-of-area contact, a near and a far meeting place, and a PACE order of ways to reach
 * each other (primary, alternate, contingency, emergency). Here it is one small record, `GameState.commsPlan`, and a few reads:
 *
 *  Ways      phone (the phone track and some power), radio (handhelds, a mast, a ham rig), a drop note at the near rally point, a runner.
 *  Reunion   `reunion` reads the plan when someone is caught away at the hit (the weekender's "Caught in town" card): how word went, the days
 *            it takes to gather them, and the road odds. No plan agreed only means slower, rougher reunions; nothing fails hard.
 *  Recall    `commsDay` calls back anyone out on a scout or a road sweep when the hit lands or a crew is due, if a live way reaches them.
 *  Readout   `awayRoster` and `wouldDo` for the Family card.
 * Cozy and Hardcore never read or write any of it.
 */
import { dayIndex, type GameState } from './state';
import { log } from './economy';
import { isStandard } from './schoolCore';
import { powered } from './gear';
import { hasMast } from './richSinks';
import { radioSet } from './radio';
import { roadVehicles } from './vehicles';
import { fallbackHouse, isAbsent, residents, whereIs, WHERE_TEXT } from './weekender';
import { watchOf } from './watch';
import { pluralize } from './words';

export type CommMode = 'phone' | 'radio' | 'note' | 'runner';
export type NearPoint = 'gate' | 'house' | 'road';
export type FarPoint = 'town_house' | 'neighbor' | 'cache' | 'none';

export interface CommsPlan {
  near: NearPoint;
  far: FarPoint;
  /** Primary, alternate, contingency, emergency: each way once. */
  order: CommMode[];
  /** A relative out of the area that everyone calls and who relays word. */
  contact: boolean;
  /** The day the plan was agreed. */
  day: number;
}

export const MODES: readonly CommMode[] = ['phone', 'radio', 'note', 'runner'];
export const SLOT_NAME = ['Primary', 'Alternate', 'Contingency', 'Emergency'] as const;
export const MODE_NAME: Record<CommMode, string> = { phone: 'Phone', radio: 'Radio', note: 'Drop note', runner: 'Runner' };
export const NEAR_NAME: Record<NearPoint, string> = { gate: 'the property gate', house: 'the house porch', road: 'the mailbox at the county road' };
export const NEAR_LABEL: Record<NearPoint, string> = { gate: 'The gate', house: 'The porch', road: 'The mailbox' };
export const FAR_LABEL: Record<FarPoint, string> = { town_house: 'The town house', neighbor: 'A neighbor\'s place', cache: 'The buried cache', none: 'None agreed' };

export const COMMS = {
  PHONE_CELL: 0.5, PHONE_CELL_CONTACT: 0.25, PHONE_GRID: 0.25,
  HANDHELD_MILES: 5, MAST_MILES: 10, HAM_MILES: 40,
  GATHER: { phone: 0.1, radio: 0.15, note: 0.4, runner: 0.2 } as Record<CommMode, number>,
  NOTE_WATCH: 0.25,
  /** Days to gather them: a rally point and nothing that reaches, no rally point and nothing that reaches, and no plan at all with a working phone. */
  RALLY_ONLY: 0.4, NOTHING: 0.8, NO_RALLY_ADD: 0.2, UNPLANNED_PHONE: 0.5,
  /** Road odds: word of the roads, and scattered and unreachable. */
  ROAD_WORD: 0.92, ROAD_SCATTER: 1.1,
  /** Morale target off for those on the place while the family is out of touch. */
  WORRY: 4,
  FOOT_MILES_DAY: 14, VEHICLE_MPH: 45,
  /** Distance (miles) of an errand on foot from the place. */
  NEAR_MILES: 3,
} as const;

export const planOf = (s: GameState): CommsPlan | undefined => (isStandard(s) ? s.commsPlan : undefined);

const calendar = (s: GameState) => dayIndex(s.clock.t);

// ── Ways ───────────────────────────────────────────────────────────────────

export interface MethodStatus { mode: CommMode; ok: boolean; why: string; /** Days to gather everyone when this is the way that works. */ gather: number }

/** Is anyone at the place who could be reached or sent: an able adult, resident, or a live-in caretaker. */
function homeAdults(s: GameState): number {
  return s.people.filter((p, i) => !p.kid && p.age >= 16 && s.personState[i]?.needs.died == null && !isAbsent(s, p.id) && s.personState[i]?.task !== 'away' && s.personState[i]?.task !== 'gone').length;
}

/** What the phone needs: the phone track, and some way to keep them charged. */
function phoneWhy(s: GameState, contact: boolean, down: boolean): string | null {
  const tr = s.disaster.tracks;
  if (down || tr.phone < (contact ? COMMS.PHONE_CELL_CONTACT : COMMS.PHONE_CELL)) return 'the phone lines are down';
  if (tr.grid < COMMS.PHONE_GRID && !powered(s)) return 'no power to keep the phones charged';
  return null;
}

/** How far the family's radios reach (0 with none). */
export function radioReach(s: GameState): number {
  const hand = Math.floor(s.stock.radios ?? 0), mast = hasMast(s) ? COMMS.MAST_MILES : 0;
  const ham = radioSet(s) === 'ham' && hand >= 1 ? COMMS.HAM_MILES : 0;
  const walkie = hand >= 2 ? COMMS.HANDHELD_MILES + mast : 0;
  return Math.max(ham, walkie);
}

export function methodStatus(s: GameState, mode: CommMode, miles: number, o: { phoneDown?: boolean } = {}): MethodStatus {
  const plan = s.commsPlan, contact = !!plan?.contact;
  const watch = !!watchOf(s) && (watchOf(s)!.members.length > 0);
  const base = COMMS.GATHER[mode];
  if (mode === 'phone') {
    const why = phoneWhy(s, contact, !!o.phoneDown);
    return { mode, ok: !why, why: why ?? 'works', gather: base };
  }
  if (mode === 'radio') {
    const r = radioReach(s);
    if (r <= 0) return { mode, ok: false, why: (s.stock.radios ?? 0) < 2 ? 'no pair of handheld radios' : 'no radios', gather: base };
    if (miles > r) return { mode, ok: false, why: `out of range (${pluralize(Math.round(miles), 'mile')} against ${r})`, gather: base };
    return { mode, ok: true, why: r >= COMMS.HAM_MILES ? 'the ham net carries it' : 'handhelds reach', gather: base };
  }
  if (mode === 'note') {
    if (!plan) return { mode, ok: false, why: 'no rally point agreed', gather: base };
    return { mode, ok: true, why: watch ? 'left at the rally point; the watch passes it on' : 'left at the rally point', gather: watch ? COMMS.NOTE_WATCH : base };
  }
  // runner
  if (homeAdults(s) < 1 && !(s.weekend?.caretaker?.kind === 'live_in')) return { mode, ok: false, why: 'nobody on the place to send', gather: base };
  const car = roadVehicles(s).some(v => v.fuel > 3);
  const days = car ? miles / COMMS.VEHICLE_MPH / 24 : miles / COMMS.FOOT_MILES_DAY;
  const gather = base + days;
  if (gather >= COMMS.NOTHING) return { mode, ok: false, why: `too far on foot (${pluralize(Math.round(miles), 'mile')})`, gather };
  return { mode, ok: true, why: car ? 'someone drives out' : 'someone walks out', gather };
}

const UNPLANNED_ORDER: readonly CommMode[] = ['phone'];

/** The first way, in the plan's order, that reaches (no plan: only phones are tried). */
export function reach(s: GameState, miles: number, o: { phoneDown?: boolean; liveOnly?: boolean } = {}): { how: CommMode | null; rows: MethodStatus[] } {
  const order = s.commsPlan?.order ?? UNPLANNED_ORDER;
  const rows = order.map(m => methodStatus(s, m, miles, o));
  const how = rows.find(r => r.ok && (!o.liveOnly || r.mode === 'phone' || r.mode === 'radio'))?.mode ?? null;
  return { how, rows };
}

// ── The far rally point ────────────────────────────────────────────────────

/** Is the far rally point still somewhere to go. */
export function farOk(s: GameState, far: FarPoint | undefined = s.commsPlan?.far): boolean {
  if (far === 'town_house') return !!fallbackHouse(s) || (!!s.weekend && s.weekend.mode === 'split' && s.weekend.town.status !== 'sold');
  if (far === 'neighbor') return s.neighbors.some(n => n.status === 'home' && n.disposition >= 0);
  if (far === 'cache') return (s.stock.bugout_cache ?? 0) >= 1;
  return false;
}

export function farName(s: GameState, far: FarPoint): string {
  if (far === 'neighbor') { const n = s.neighbors.filter(x => x.status === 'home').sort((a, b) => b.disposition - a.disposition)[0]; return n ? `the ${n.name} place` : 'a neighbor\'s place'; }
  if (far === 'town_house') return 'the town house';
  if (far === 'cache') return 'the buried cache';
  return 'nowhere agreed';
}

// ── Setting the plan ───────────────────────────────────────────────────────

/** The plan the family would agree on with no argument. */
export function defaultPlan(s: GameState): CommsPlan {
  const far: FarPoint = farOk(s, 'town_house') ? 'town_house' : farOk(s, 'neighbor') ? 'neighbor' : 'none';
  return { near: 'gate', far, order: [...MODES], contact: true, day: calendar(s) };
}

export function agreePlan(s: GameState): string | null {
  if (!isStandard(s)) return 'not in this difficulty';
  if (s.commsPlan) return 'the family already has a plan';
  s.commsPlan = defaultPlan(s);
  log(s, `The family agreed a plan: meet at ${NEAR_NAME[s.commsPlan.near]}, the far place is ${farName(s, s.commsPlan.far)}, and everyone knows who to call first.`);
  return null;
}

export function setNear(s: GameState, near: NearPoint): string | null {
  if (!s.commsPlan) return 'agree on a plan first';
  s.commsPlan.near = near; return null;
}
export function setFar(s: GameState, far: FarPoint): string | null {
  if (!s.commsPlan) return 'agree on a plan first';
  if (far !== 'none' && !farOk(s, far)) return 'that is not available';
  s.commsPlan.far = far; return null;
}
export function setContact(s: GameState, on: boolean): string | null {
  if (!s.commsPlan) return 'agree on a plan first';
  s.commsPlan.contact = on; return null;
}
/** Move a slot up (-1) or down (+1) in the order. */
export function moveSlot(s: GameState, slot: number, dir: -1 | 1): string | null {
  const p = s.commsPlan;
  if (!p) return 'agree on a plan first';
  const to = slot + dir;
  if (slot < 0 || slot >= p.order.length || to < 0 || to >= p.order.length) return null;
  [p.order[slot], p.order[to]] = [p.order[to], p.order[slot]];
  return null;
}

// ── The reunion at the hit ─────────────────────────────────────────────────

export interface Reunion {
  /** The way that got word through, or none. */
  how: CommMode | null;
  /** Days to gather them before they start for home. */
  gather: number;
  /** Word of the roads (or the plan was agreed, scattered or not): the road odds multiplier. */
  roadMult: number;
  /** Someone on the place (or the contact) was reached: the family is not out of touch. */
  word: boolean;
  lines: string[];
}

const NEUTRAL: Reunion = { how: null, gather: 0, roadMult: 1, word: true, lines: [] };

/** How word and the gathering go for people caught `miles` away when it hits. Off Standard, nothing changes. */
export function reunion(s: GameState, miles: number): Reunion {
  if (!isStandard(s)) return NEUTRAL;
  const plan = s.commsPlan, { how, rows } = reach(s, miles);
  const rally = !!plan && farOk(s, plan.far);
  const row = rows.find(r => r.mode === how);
  const live = how === 'phone' || how === 'radio';
  const someone = homeAdults(s) > 0 || (residents(s).length > 0) || s.weekend?.caretaker?.kind === 'live_in';
  const word = live && (someone || !!plan?.contact);
  const lines: string[] = [];
  let gather: number;
  if (!plan) {
    gather = how === 'phone' ? COMMS.UNPLANNED_PHONE : COMMS.NOTHING;
    lines.push(how === 'phone'
      ? 'There was no plan, but the phones still work: they spent the morning calling around for the kids and each other, with nowhere agreed to meet.'
      : 'There was no plan and nothing reaches anyone. The kids are at school, the others at work across town, and nobody knows where to meet.');
  } else if (how && row) {
    gather = row.gather + (rally ? 0 : COMMS.NO_RALLY_ADD);
    lines.push(`${waysLine(how, plan.contact)} ${rally ? `They gather at ${farName(s, plan.far)} as agreed.` : 'No far place was agreed, so they had to settle where to meet first.'}`);
    if (word) lines.push(someone ? 'Word came through from the place, and what the roads are doing.' : 'The out-of-area contact relayed what is on the news about the roads.');
  } else {
    gather = rally ? COMMS.RALLY_ONLY : COMMS.NOTHING;
    lines.push(rally ? `Nothing in the plan reaches anyone, so each of them headed for ${farName(s, plan.far)} on their own, as agreed.` : 'Nothing in the plan reaches anyone and no far place was agreed. They scattered looking for each other.');
  }
  const roadMult = word ? COMMS.ROAD_WORD : (!plan || !how) && !rally ? COMMS.ROAD_SCATTER : 1;
  return { how, gather: Math.round(gather * 100) / 100, roadMult, word, lines };
}

function waysLine(how: CommMode, contact: boolean): string {
  if (how === 'phone') return contact ? 'They called the out-of-area contact and each other.' : 'They called each other.';
  if (how === 'radio') return 'They raised each other on the radios.';
  if (how === 'note') return 'Word went by the note left at the rally point.';
  return 'Someone from the place went out to find them.';
}

/** Morale target off for a person on the place while the family is caught away and out of touch (Standard). */
export function commsWorry(s: GameState, pid: string): number {
  if (!isStandard(s)) return 0;
  const w = s.weekend, st = w?.stranded;
  if (!w || !st || !st.comms || st.comms.word || w.travelers.includes(pid)) return 0;
  return COMMS.WORRY;
}

// ── Calling people in ──────────────────────────────────────────────────────

interface Out { pid: string; kind: 'scout' | 'sweep'; back: number }
function outNow(s: GameState): Out[] {
  const r = s.radio, out: Out[] = [];
  if (r?.scout) out.push({ pid: r.scout.pid, kind: 'scout', back: r.scout.back });
  if (r?.sweep) out.push({ pid: r.sweep.pid, kind: 'sweep', back: r.sweep.back });
  return out;
}

/** Called each day: when the hit lands or a crew is due, anyone out on foot who can be reached live comes in today. */
export function commsDay(s: GameState, hostileSoon: boolean): string[] {
  if (!isStandard(s) || !s.commsPlan) return [];
  const day = calendar(s), hit = s.disaster.phase === 'impact' && day - Math.floor(s.disaster.hitAt) <= 1;
  if (!hit && !hostileSoon) return [];
  const lines: string[] = [];
  for (const o of outNow(s)) {
    if (o.back <= day) continue;
    const { how } = reach(s, COMMS.NEAR_MILES, { liveOnly: true });
    const p = s.people.find(x => x.id === o.pid);
    if (!how || !p) continue;
    if (o.kind === 'scout' && s.radio?.scout) s.radio.scout.back = day;
    if (o.kind === 'sweep' && s.radio?.sweep) s.radio.sweep.back = day;
    lines.push(`${p.first} was called in on the ${how === 'phone' ? 'phone' : 'radio'}: ${hit ? 'it has happened' : 'a crew is on the road'}.`);
  }
  return lines;
}

// ── The readout ────────────────────────────────────────────────────────────

export type Standing = 'reachable' | 'out of touch' | 'overdue';
export interface AwayRow { id: string; name: string; where: string; standing: Standing; via: CommMode | null; note: string }

/** Everyone who is away from the place, and whether the plan would reach them. */
export function awayRoster(s: GameState): AwayRow[] {
  const rows: AwayRow[] = [];
  const w = s.weekend;
  for (const [i, p] of s.people.entries()) {
    if (s.personState[i]?.needs.died != null) continue;
    if (isAbsent(s, p.id) && w) {
      const where = WHERE_TEXT[whereIs(s, p.id) as Exclude<ReturnType<typeof whereIs>, 'here'>];
      const late = w.lateUntil !== undefined && s.clock.t < w.lateUntil && !w.stranded;
      const { how } = reach(s, w.driveMiles);
      const st = w.stranded?.comms;
      const standing: Standing = late ? 'overdue' : (w.stranded ? !!st?.word : !!how) ? 'reachable' : 'out of touch';
      rows.push({ id: p.id, name: p.first, where, standing, via: w.stranded ? st?.how ?? null : how, note: late ? 'held up on the road' : '' });
    }
  }
  for (const o of outNow(s)) {
    const p = s.people.find(x => x.id === o.pid);
    if (!p) continue;
    const { how } = reach(s, COMMS.NEAR_MILES, { liveOnly: true });
    rows.push({ id: p.id, name: p.first, where: o.kind === 'scout' ? 'Checking a rumor on foot' : 'Walking the road', standing: o.back < calendar(s) ? 'overdue' : how ? 'reachable' : 'out of touch', via: how, note: '' });
  }
  return rows;
}

/** One line for the card: what the plan would do if it hit now, and the next one down if the phones were dead. */
export function wouldDo(s: GameState, miles: number): { now: string; dark: string } {
  const say = (o: { phoneDown?: boolean }): string => {
    const { how } = reach(s, miles, o), plan = s.commsPlan;
    if (!how) return plan ? `nothing in the plan reaches ${pluralize(Math.round(miles), 'mile')} out${farOk(s) ? `: they head for ${farName(s, plan.far)} on their own` : ''}` : 'with no plan, nothing reaches them but a phone call';
    const g = methodStatus(s, how, miles, o).gather;
    return `${MODE_NAME[how].toLowerCase()} (everyone gathered ${g < 0.2 ? 'within hours' : `in about ${pluralize(Math.round(g * 10) / 10, 'day')}`})`;
  };
  return { now: say({}), dark: say({ phoneDown: true }) };
}
