/**
 * "What to do now" (docs/UX_AUDIT.md 11.4, layout A): the single most important next action and at most two follow-ups, picked from
 * selectors that already exist. Nothing is worked out again and nothing is saved:
 *   alarms         the compound board's red vitals (food, water, power), people hurt, a project stuck with the money waiting
 *   the goal       a disaster's signature chain (sim/felt/goalLib.ts) while it is up, else the first-hour goal (sim/firstHour.ts)
 *   next steps     held projects and loose wiring from the board's "waiting on you", then the Next-steps suggestions (sim/guidance.ts)
 * Each row has one click (`act`, the same actions the Build tab's buttons run). A row never repeats another's action. Pure (tested).
 */
import type { Pt } from './perimeter';
import { compoundBoard, fitSig, hurtSig, type BoardItem, type CompoundBoard } from './compoundBoard';
import { firstHour, type FirstHour, type GoalAct, type GoalMemory } from './firstHour';
import { fireKey } from './fireResponse';
import { feltChain } from './felt/goalLib';
import { hookupFix, suggestions, type Suggestion } from './guidance';
import { issueOf } from './issueIds';
import { gateSig, ungatedCrossings } from './roadGate';
import { orderProblem, orderShortfall, orderPrice } from './economy';
import { committedCrewWages, foodNudge, livingReserve, monthOfStaples, spendCheck, spendCheckCommitted, staplesToDays, usdShort } from './spendGuard';
import { needsHookup } from './hookups';
import { KIT } from '../game/buildkit/kit';
import { dayIndex, type GameState, type OrderLine } from './state';
import { pluralize } from './words';
import { roadNote } from './stalls';
import { longMendLine } from './longInjury';
import { activeTier, freshCurrent, isTierHeading } from './goalAge';
import { foundedClose, foundedRow } from './founded';
import { legacyRow } from './legacyWorks';
import { pantryLow, spendItPlan, spendItText } from './spendIt';
import { foodDaysAhead } from './foodAhead';
import { homeEta } from './homeEta';
import { nagHidden, snoozable, type NagId } from './nagSnooze';
import { rotateAged } from './cardAge';
import { bedRow } from './bedRow';
import { infectionRow } from './infectionRow';
import { kitUsd } from './homeAdvice';
import { YEAR_OF_FOOD_DAYS } from './midGoals';
import { FOOD_YEARS } from './peaceProjects';
import { courses } from './medical';
import { OP_COVERED, operational, operationalCount } from './operational';
import { reading } from './readOnce';
import { canOrder } from './disaster';

export type TodoTone = 'bad' | 'warn' | 'info';
export type TodoKind = 'alarm' | 'goal' | 'next';
export interface TodoRow {
  id: string;
  kind: TodoKind;
  tone: TodoTone;
  /** "Out of food in 3 days". */
  title: string;
  /** One short line: why, or where it stands. */
  sub?: string;
  /** The one click. `off` is why it cannot be pressed now. */
  act?: { label: string; act: GoalAct; off?: string; note?: string };
  /** A calm, persistent nag the player can put off for a week (sim/nagSnooze.ts): the card draws a "Snooze 7 days" link for it. */
  snooze?: NagId;
}
export interface WhatToDo {
  /** The top row first, then at most two follow-ups. */
  rows: TodoRow[];
  /** Other things that wait (not shown). */
  more: number;
  /** Ids of every next-step row on offer, shown or not (sim/cardAge.ts forgets the ones that are gone). */
  offered?: string[];
  /** "Goal 2 of 6" while a goal row is on the card. */
  progress?: { heading: string; done: number; total: number };
  /** Two or more real alarms are up at once (food out, someone hurt, water short ...): the number of them. The card then reads "Do this first", numbers the rows and shows up to `CRISIS_ROWS`. */
  crisis?: number;
}

export interface TodoCtx {
  drive?: readonly Pt[];
  goalMem?: GoalMemory;
  /** The first-hour card was folded away or finished by the player. */
  goalsClosed?: 'set' | 'dismissed' | null;
  /** The disaster kind whose chain the player folded back to the first-hour goals. */
  feltOff?: string | null;
  /** A board already worked out for this state (the HUD caches one). */
  board?: CompoundBoard;
  /** Issues an open panel already lists (sim/issueIds.ts): their rows are left out, the panel has them. */
  hide?: ReadonlySet<string>;
}

/** Rows on the card: the top one and two follow-ups. */
export const TODO_ROWS = 3;
/** Rows on the card while two or more alarms are up at once (the ranked "do this first" list). */
export const CRISIS_ROWS = 4;
/** The standing food goal offers the order when the shelf (and what is on order) holds under this many days. */
const FALLING_DAYS = 75;
/** While a goal is up, a Next-steps row shows only at or above this urgency (the Build tab's rule). */
const GUIDED_URGENT = 90;
/** From this day on, with a later-tier goal up, the calm suggestions with something to press may fill the card's empty places (years 2 to 20: one goal and nothing else beside $200k). */
const MIDDLE_YEARS_DAY = 365;
/** A calm suggestion under this urgency is not worth a place on the card. */
const FILL_URGENT = 30;
/** Face cords in one step of the firewood goal (the cold-months row orders at most this many too). */
const WOOD_STEP = 10;
/** Clicks that do something (a jump to a panel or a map view is not a step). */
const DOES = new Set(['stake', 'order', 'crew', 'hookup', 'rent', 'rx', 'focus', 'markTrees', 'fit', 'caretaker', 'enroll', 'gather', 'restDay', 'ringWall', 'roadGate', 'terraces', 'drain', 'drills']);

/** A stable key for a click, so two rows never offer the same one. */
export function actKey(a: GoalAct | undefined): string {
  if (!a) return '';
  switch (a.type) {
    case 'stake': return `stake:${a.kind}`;
    case 'select': return `select:${a.id}`;
    case 'shop': return `shop:${a.tab}`;
    case 'open': return `open:${a.right}:${a.supplies ?? ''}`;
    case 'spendIt': return 'spendIt';
    case 'order': return `order:${a.lines.map(l => `${l.material}x${l.qty}`).join(',')}`;
    case 'crew': return `crew:${a.id}`;
    case 'hookup': return `hookup:${a.what}`;
    case 'tool': return `tool:${a.tool}`;
    case 'fx': return `fx:${a.choice}`;
    case 'fit': return `fit:${a.id}:${a.fit}`;
    case 'medPolicy': return `medPolicy:${a.policy}`;
    default: return a.type;
  }
}

const fix = (a: GoalAct | undefined, s: GameState, label: string): TodoRow['act'] =>
  a ? { label, act: a, ...(a.type === 'order' && orderProblem(s, a.lines) ? { off: orderProblem(s, a.lines) === 'cannot_afford' ? `Need ${usdShort(orderShortfall(s, a.lines))} more` : 'Cannot order that now (nobody is delivering)' } : {}) } : undefined;

/** Everyone hurt is only scratched (no wound at severity 20 or more, nobody under 70 health): on day 0 that is not a red alarm on the very first card; the board still lists it and the Family tab has it. */
function scratchesOnly(s: GameState): boolean {
  return s.personState.every(p => p.needs.died != null || (p.needs.health >= 70 && p.needs.hurt.every(h => h.sev < 20)));
}

function boardAlarms(s: GameState, b: CompoundBoard): TodoRow[] {
  const out: TodoRow[] = [];
  const v = (id: string) => b.vitals.find(x => x.id === id);
  const food = v('food');
  if (food?.tone === 'bad' || food?.first || food?.calm) {
    const n = food.n ?? 0, hungry = !s.food.fromStores && s.food.ateKcal < s.food.needKcal * 0.95;
    const nudge = food.calm && s.money >= 20_000 ? foodNudge(s) : null;   // plenty in the bank: the order is one tap (the cost is on the button; pressing it is the consent)
    if (food.first) out.push({ id: 'alarm:food', kind: 'alarm', tone: 'warn', title: n < 1 ? 'The shelf is bare: stock it first' : `Food for ${pluralize(n, 'day')} on the shelf`,
      sub: `${s.people.length} to feed. Stock the shelf first: the trucks are running and nobody is hungry yet.`, act: { label: 'Open food shelf', act: { type: 'shop', tab: 'food' } } });
    else if (food.calm) out.push({ id: 'alarm:food', kind: 'alarm', tone: 'warn', title: n < 1 ? 'Nothing put by' : `Only ${pluralize(n, 'day')} of food put by`,
      sub: `${s.people.length} to feed. Nobody is hungry and no trouble is on the way, but a full shelf is the cheapest insurance.${nudge ? ` One tap orders a month of staples (${usdShort(nudge.cost)}); you have ${usdShort(s.money)}.` : ''}`,
      act: nudge ? fix({ type: 'order', lines: nudge.lines }, s, `Stock a month of staples (${usdShort(nudge.cost)})`) : { label: 'Open food shelf', act: { type: 'shop', tab: 'food' } } });
    else out.push({ id: 'alarm:food', kind: 'alarm', tone: 'bad', title: hungry && n < 1 ? 'Out of food: the family is going hungry' : n < 1 ? 'Out of food today' : `Out of food in ${pluralize(n, 'day')}`,
      sub: `${s.people.length} to feed. ${canOrder(s.disaster, s.clock.t) ? 'Stock the shelf now, while the trucks run.' : 'No trucks come now: trade, hunt, forage, and stretch what is left.'}`, act: { label: 'Open food shelf', act: { type: 'shop', tab: 'food' } } });
  }
  const water = v('water');
  if (water?.tone === 'bad') out.push({ id: 'alarm:water', kind: 'alarm', tone: 'bad', title: 'Water ran short yesterday', sub: 'Check the well, the pump and what is stored.', act: { label: 'Open Utilities', act: { type: 'open', right: 'utilities' } } });
  const power = v('power');
  if (power?.tone === 'bad') out.push({ id: 'alarm:power', kind: 'alarm', tone: 'bad', title: 'Power is short', sub: 'More is used than made. Cut the load or add supply.', act: { label: 'Open Utilities', act: { type: 'open', right: 'utilities' } } });
  const hurt = b.threats.find(t => t.id === 'hurt');
  const inf = hurt ? infectionRow(s) : null;
  if (inf) {
    // an infection is the one thing on the list a kit of dressings does not mend: say what it lacks, with the step that treats it (sim/infectionRow.ts)
    out.push({ id: 'alarm:hurt', kind: 'alarm', tone: inf.tone, title: inf.title, sub: inf.sub, act: inf.act ? (inf.act.act.type === 'order' ? fix(inf.act.act, s, inf.act.label) : { label: inf.act.label, act: inf.act.act }) : { label: 'Open People', act: { type: 'open', right: 'family' } } });
  } else if (hurt && !(openingHour(s) && scratchesOnly(s)) && !longMendLine(s)) {
    // no medical kit on the shelf and someone hurt or ill: the chip's problem gets its one tap (playthru 74: flu on five of six, meds 0, the only button was "Open People")
    const kit: OrderLine[] = [{ material: 'meds', qty: 1 }], kitDue = Math.min(...s.orders.filter(o => o.status === 'ordered' && o.lines.some(l => l.material === 'meds')).map(o => o.dueAt)), kitOnOrder = Number.isFinite(kitDue), noKit = (s.stock.meds ?? 0) < 0.1 && !kitOnOrder, prob = noKit ? orderProblem(s, kit) : null;
    const order = noKit && (prob === null || prob === 'cannot_afford') ? fix({ type: 'order', lines: kit }, s, `Order a medical kit (${usdShort(orderPrice(s, kit))})`) : undefined;
    out.push({ id: 'alarm:hurt', kind: 'alarm', tone: 'bad', title: `${hurt.text[0].toUpperCase()}${hurt.text.slice(1)}`,
      // (playthru 92: the row offered the same kit again on every card for a month while one was already on order)
      sub: order ? 'No medical kit on the shelf. Dressings and medicine help most.' : kitOnOrder && (s.stock.meds ?? 0) < 0.1 ? `A medical kit is on order${kitDue > s.clock.t ? `, due in ${pluralize(Math.max(1, Math.ceil(kitDue - s.clock.t)), 'day')}` : ', late'}. Dressings and rest help meanwhile.` : 'Dressings, rest and medicine help most.',
      act: order ?? { label: 'Open People', act: { type: 'open', right: 'family' } } });
  }
  const air = b.threats.find(t => t.id === 'dome_air');
  if (air) out.push({ id: 'alarm:dome', kind: 'alarm', tone: air.tone === 'bad' ? 'bad' : 'warn', title: air.text, sub: 'Open the vents, restore power, or buy filtering.', act: { label: 'Open the Dome page', act: { type: 'open', right: 'utilities' } } });
  const stuck = b.decisions.find(d => d.id === 'stalled' && d.tone === 'bad');   // (the calm "waiting on you to order" line is a next-step row below)
  if (stuck?.act) out.push({ id: 'alarm:stalled', kind: 'alarm', tone: 'bad', title: stuck.text.replace(/^STUCK: /, ''), ...(roadNote(s) ? { sub: roadNote(s)! } : {}), act: fix(stuck.act.act, s, stuck.act.label) });
  return out;
}

/** The loose-wiring row's one click: the line to draw (or the piece to stake) the Projects page offers, else the board's own button (Utilities). */
function hookupAct(s: GameState): TodoRow['act'] | undefined {
  const first = needsHookup(s)[0];
  const f = first ? hookupFix(s, first) : null;
  if (f) return fix(f.act, s, f.label);
  // power or water already reaches it and only the player's word is missing ("Workshop: Click Wire it" sat for 8 years beside a button that opened Utilities)
  if (first && !first.stake && (first.kind === 'wire' || first.kind === 'plumb') && /^Click /.test(first.todo)) return { label: first.kind === 'wire' ? 'Wire it' : 'Plumb it', act: { type: 'fit', id: first.id, fit: first.kind } };
  return undefined;
}

const waiting = (x: BoardItem, s: GameState): TodoRow | null => {
  if (!x.act) return null;
  if (x.id === 'hookups') { const h = hookupAct(s); if (h) return { id: `next:${x.id}`, kind: 'next', tone: 'warn', title: h.act.type === 'fit' ? x.text.replace(/ Click (Wire|Plumb) it:/, '') : x.text[0].toUpperCase() + x.text.slice(1), act: h }; }
  // one line each: "1 project is stuck: waiting for plumbing", "Well drilled: needs a pump line" (the card clamps it to two lines)
  const text = x.text.replace(/^(\d+) projects are stuck/, '$1 projects are stuck');
  return { id: `next:${x.id}`, kind: 'next', tone: 'warn', title: text[0].toUpperCase() + text.slice(1), act: fix(x.act.act, s, x.act.label) };
};

function suggestionRow(x: Suggestion, s: GameState): TodoRow | null {
  // a "Show me" button beside a line to draw (the loose-wiring card, the drainage channel above the worst cut slope): the line is the real fix, one click (the Projects page has both)
  const a = x.acts?.find(y => y.act.type === 'tool' || y.act.type === 'drain') ?? (x.id === 'hookup' ? x.acts?.at(-1) : x.acts?.[0]);
  const why = x.why.charAt(0).toUpperCase() + x.why.slice(1);   // (a kit suggestion's reason is written to follow a colon; here it is its own line)
  const title = x.title ?? (x.kind && KIT[x.kind] ? `Stake ${/^[aeiou]/i.test(KIT[x.kind].name) ? 'an' : 'a'} ${KIT[x.kind].name.toLowerCase()}` : x.kind);
  if (!a && !x.kind) return { id: `next:${x.id}`, kind: 'next', tone: x.tone === 'alarm' ? 'bad' : 'info', title, sub: why };
  const act = a ? fix(a.act, s, a.label) : { label: 'Stake it', act: { type: 'stake' as const, kind: x.kind } };
  return { id: `next:${x.id}`, kind: 'next', tone: x.tone === 'alarm' ? 'bad' : 'info', title, sub: why, act };
}

/** One order toward a peace-year stock goal, in the goods the goal counts: a quarter of food, a stack of cordwood, the courses of medicine still wanted. Null when nothing is wanted or the shelf is shut. */
function stockStep(s: GameState, id: string): { label: string; lines: OrderLine[]; usd: number } | null {
  let label = '', lines: OrderLine[] = [];
  if (id === 'pp_food') { const end = 365 * FOOD_YEARS + 1, to = Math.min(end, Math.floor(foodDaysAhead(s)) + 90), m = staplesToDays(s, to, foodDaysAhead(s)); if (m) { label = to === end ? `Stock the last of ${FOOD_YEARS} years` : 'Stock another 90 days of staples'; lines = m.lines; } }
  else if (id === 'pp_fuel') { label = `Order ${WOOD_STEP} face cords of firewood`; lines = [{ material: 'firewood', qty: WOOD_STEP }]; }
  else if (id === 'pp_clinic') { const n = 6 - courses(s); if (n > 0) { label = `Order ${pluralize(n, 'course')} of antibiotics`; lines = [{ material: 'antibiotics', qty: n }]; } }
  // (one truck at a time: the same goods already on order are not offered again)
  if (!lines.length || s.orders.some(o => o.status === 'ordered' && o.lines.some(l => l.material === lines[0].material)) || orderProblem(s, lines)) return null;
  return { label, lines, usd: orderPrice(s, lines) };
}

/** "About $12k of materials; you have $320k." under a stake button. */
function stakeNote(s: GameState, a: GoalAct): { note?: string } {
  if (a.type !== 'stake') return {};
  const usd = kitUsd(s, a.kind);
  return usd > 0 ? { note: `About ${usdShort(usd)} of materials; you have ${usdShort(s.money)}.` } : {};
}

/** Day 0 and no collapse running: the first hour of a new game. A disaster that has hit (impact, survival) is never "opening". */
export function openingHour(s: GameState): boolean {
  return dayIndex(s.clock.t) < 1 && s.disaster.phase !== 'impact' && s.disaster.phase !== 'survival';
}

/** A nag row that must not show: snoozed, or covered by something in flight (never for a food alarm that is already red: hunger that hurts). */
const isHiddenNag = (s: GameState, n: NagId, r: TodoRow): boolean => (n === 'food' && r.tone === 'bad' ? false : nagHidden(s, n));

/** The card's rows for this state. */
export const whatToDo = (s: GameState, ctx: TodoCtx = {}): WhatToDo => reading(s, () => readCard(s, ctx));
function readCard(s: GameState, ctx: TodoCtx): WhatToDo {
  const board = ctx.board ?? compoundBoard(s, ctx.drive);
  const alarms = boardAlarms(s, board);
  // the pantry early warning (sim/spendIt.ts): about 90 days out the shelf and the trusted harvest run short; a food alarm above already says it
  if (!alarms.some(a => a.id === 'alarm:food')) {
    const low = pantryLow(s);
    if (low) alarms.push({ id: 'alarm:pantry', kind: 'alarm', tone: 'warn', title: `The pantry runs short in about ${pluralize(low.runOutDays, 'day')}`,
      sub: 'The shelf and the harvest you can count on will not last. ' + (canOrder(s.disaster, s.clock.t) ? 'Top it up while the trucks run.' : 'No trucks come now: plant more, trade and put up what the land gives.'),
      act: low.lines.length ? fix({ type: 'order', lines: low.lines }, s, `Top up the pantry (${usdShort(low.usd)})`) : { label: 'Open food shelf', act: { type: 'shop', tab: 'food' } } });
  }

  // the goal: the disaster's chain while it is up (and not folded back), else the first-hour goals unless the player closed them
  const chain = feltChain(s), chainUp = !!chain && ctx.feltOff !== s.disaster.kind;
  const first: FirstHour = chainUp ? chain : firstHour(s, ctx.drive, ctx.goalMem);
  // "Get operational" all ticked: the second tier ("Settle in", sim/midGoals.ts) leads, unless the player dismissed the goals
  const tier = activeTier(s, first, chainUp, ctx.goalsClosed === 'dismissed');
  const fh: FirstHour = isTierHeading(tier.heading) ? { ...tier, current: freshCurrent(s, tier) } : tier;
  const tiered = isTierHeading(tier.heading);
  const middle = tiered && dayIndex(s.clock.t) >= MIDDLE_YEARS_DAY;
  const goalUp = tiered ? !!fh.current : (chainUp ? true : (ctx.goalsClosed ?? null) === null) && !fh.complete && fh.goals.length > 0 && !!fh.current;
  // the food goal wears the same tone as the top-bar food chip (one threshold, the board's), and says why it is calm when nobody is hungry yet
  const foodV = fh.current?.id === 'food' ? board.vitals.find(x => x.id === 'food') : undefined;
  const foodThin = !!foodV && foodV.tone !== 'good', hungryNow = !s.food.fromStores && s.food.ateKcal < s.food.needKcal * 0.95;
  const goal: TodoRow | null = goalUp ? {
    id: `goal:${fh.current!.id}`, kind: 'goal', tone: foodThin ? foodV!.tone as TodoTone : 'info', title: fh.current!.title, sub: foodThin && foodV!.tone === 'warn' && !hungryNow && !/nobody is hungry/i.test(fh.current!.line) ? `${fh.current!.line}. Nobody is hungry yet.` : fh.current!.line,
    ...(fh.current!.act ? { act: { label: fh.current!.act.label, act: fh.current!.act.act, ...(fh.current!.act.off ? { off: fh.current!.act.off } : {}), ...(fh.current!.act.note ? { note: fh.current!.act.note } : {}) } } : {}),
  } : null;
  if (middle && goal?.act && !goal.act.off && !goal.act.note) Object.assign(goal.act, stakeNote(s, goal.act.act));   // years on, the row says what the thing costs

  // the standing "A year of food put by" goal only opens a panel: while the pantry is falling and the bank can pay, it carries the order too (a month of staples, the same one-tap as the calm food row)
  if (goal && fh.current?.id === 'mid_year_food' && goal.act?.act.type === 'open' && (pantryLow(s) || foodDaysAhead(s) < FALLING_DAYS) && !alarms.some(a => a.act?.act.type === 'order')) {
    const m = monthOfStaples(s);
    if (m && !spendCheck(s.money, m.cost).below) goal.act = { ...fix({ type: 'order', lines: m.lines }, s, `Stock a month of staples (${usdShort(m.cost)})`)!, note: 'The pantry is falling: a month on the shelf buys time. The pantry page has the rest.' };
  }

  // the same goal with cash sitting idle (UX 115: it led the card for 15 to 20 years with only "Open the pantry"): the row offers the buy, to 90 days, then a quarter at a time to the year
  if (goal && fh.current?.id === 'mid_year_food' && goal.act?.act.type === 'open' && !alarms.some(a => a.act?.act.type === 'order')) {
    const have = foodDaysAhead(s), to = have < 90 ? 90 : Math.min(YEAR_OF_FOOD_DAYS + 1, Math.floor(have) + 90), m = staplesToDays(s, to, have);
    if (m && s.money >= m.cost * 3 && !spendCheckCommitted(s.money, m.cost, committedCrewWages(s)).below) goal.act = { ...fix({ type: 'order', lines: m.lines }, s, `Stock to ${to > YEAR_OF_FOOD_DAYS ? 'a year' : `${to} days`} (about ${usdShort(m.cost)})`)!, note: 'Cash is sitting idle: staples keep, and each quarter on the shelf is a start on the year. The pantry page has the rest.' };
  }

  // the long-stock projects (wood, a second year of food, the medicine shelf) only opened a panel too: with the cash idle they carry a step of the same goods
  if (goal && middle && goal.act?.act.type === 'open' && !alarms.some(a => a.act?.act.type === 'order')) {
    const b = stockStep(s, fh.current!.id);
    if (b && s.money >= b.usd * 3 && !spendCheckCommitted(s.money, b.usd, committedCrewWages(s)).below) goal.act = { ...fix({ type: 'order', lines: b.lines }, s, `${b.label} (about ${usdShort(b.usd)})`)!, note: 'One order of several: the bank can spare it.' };
  }

  // next steps: what the board says waits on the player, then the suggestions; while a goal is up only the urgent ones
  const nextRows: Array<{ row: TodoRow; urgency: number }> = [];
  const etaUp = homeEta(s) !== null;   // (a project held for the county permit is not a problem to act on once the card says when the house is ready)
  for (const x of board.decisions) { if (x.id === 'held' && etaUp && /county permit/.test(x.text)) continue; if (x.id === 'held' || x.id === 'hookups' || (x.id === 'stalled' && x.tone === 'warn')) { const r = waiting(x, s); if (r) nextRows.push({ row: r, urgency: x.id === 'hookups' ? 55 : 62 }); } }
  const skip = goalUp ? new Set([...OP_COVERED, 'house_crew', 'road_pile']) : OP_COVERED;
  for (const x of suggestions(s, dayIndex(s.clock.t) >= MIDDLE_YEARS_DAY ? 14 : 6, skip)) {
    if (x.id === 'stalled') continue;   // (an alarm above)
    if (goalUp && x.urgency < GUIDED_URGENT && x.tone !== 'alarm' && !(middle && x.urgency >= FILL_URGENT && x.acts?.length !== 0 && DOES.has(x.acts?.[0].act.type ?? 'stake'))) continue;
    const r = suggestionRow(x, s);
    if (r) nextRows.push({ row: r, urgency: x.urgency });
  }
  // people with no bed and the cash for one (sim/bedRow.ts): never left to the Shelter chip alone. Ahead of a later-tier goal (a year of food can wait for a bed), behind a first-hour one
  let beds: TodoRow | null = null;
  { const b = goal?.id === 'goal:roof' ? null : bedRow(s); if (b) beds = { id: 'next:beds', kind: 'next', tone: 'warn', title: b.title, sub: b.sub, act: b.act.act.type === 'order' ? fix(b.act.act, s, b.act.label) : { label: b.act.label, act: b.act.act } }; }
  // the drive runs into a wall with no gate: trucks, guests and the family's own cars come that way (Defense, Walls & towers has the same button)
  { const n = ungatedCrossings(s, ctx.drive).length; if (n) nextRows.push({ urgency: 96, row: { id: 'next:roadgate', kind: 'next', tone: 'warn', title: n > 1 ? `The drive runs into the wall in ${n} places with no gate` : 'The drive runs into a wall with no gate', sub: 'Trucks and guests come in that way.', act: { label: n > 1 ? 'Add gates on the drive' : 'Add a gate on the drive', act: { type: 'roadGate' } } } }); }
  // the middle years: a second open goal the bank can pay for today, when the tier has one
  if (middle && goal) {
    const g2 = tier.goals.filter(x => x.status === 'todo' && x.id !== fh.current?.id && x.act?.act.type === 'stake' && !x.act.off && s.money - kitUsd(s, x.act.act.kind) >= livingReserve(s.money))
      .map(x => ({ id: `next:goal_${x.id}`, kind: 'next' as const, tone: 'info' as const, title: x.title, sub: x.line, act: { label: x.act!.label, act: x.act!.act, ...stakeNote(s, x.act!.act) } }));
    rotateAged(s, g2).slice(0, 2).forEach((row, i) => nextRows.push({ row, urgency: 26 - i }));
  }
  { const mend = longMendLine(s); if (mend) nextRows.push({ row: { id: 'next:mending', kind: 'next', tone: 'info', title: mend, act: { label: 'Open People', act: { type: 'open', right: 'family' } } }, urgency: 30 }); }
  { const fr = foundedClose(s) || (s.lineage.established && !s.lineage.founded) ? foundedRow(s) : null; if (fr && !s.lineage.unscored) nextRows.push({ row: { id: 'next:founded', kind: 'next', tone: 'info', title: fr.title, sub: fr.sub }, urgency: 35 }); }
  // the legacy works (sim/legacyWorks.ts): a choice or a stage waits, or a first work is open and the cash idle. It opens the Works page; it never buys
  { const lr = legacyRow(s); if (lr) nextRows.push({ row: { id: 'next:legacy', kind: 'next', tone: 'info', title: lr.title, sub: lr.sub, act: { label: 'Open the works (Years)', act: { type: 'open', right: 'chronicle', page: 'works' } } }, urgency: 34 }); }
  // the county fair, in its last week (sim/countyFair.ts): what is on the sheet, and the way back to it
  { const f = s.fair, left = f?.at !== undefined && !f.out && f.plan?.go ? f.at - dayIndex(s.clock.t) : -1;
    if (f && left >= 0 && left <= 7) nextRows.push({ urgency: 34, row: { id: 'next:fair', kind: 'next', tone: 'info', title: left === 0 ? 'The county fair is today' : `County fair in ${pluralize(left, 'day')}`, sub: f.plan!.entries.length ? `${pluralize(f.plan!.entries.length, 'thing')} on the entry sheet.` : 'Nothing on the entry sheet yet.', act: { label: 'Open Supplies, Season', act: { type: 'open', right: 'supplies', supplies: 'farm', page: 'season' } } } }); }
  // "Spend it now": the warning is up and the cash is large (sim/spendIt.ts); the list and the total are on the button's note
  { const bundle = spendItPlan(s);
    if (bundle) nextRows.push({ urgency: 95, row: { id: 'next:spend_it', kind: 'next', tone: 'warn', title: 'Trouble is coming and the cash is idle', sub: 'Turn it into food, water, a first gun and a guard while the shop is open.',
      act: { label: `Spend it now (${usdShort(bundle.total)})`, act: { type: 'spendIt' }, note: spendItText(bundle) } } }); }
  nextRows.sort((a, b) => b.urgency - a.urgency);
  const steps = rotateAged(s, nextRows.map(n => n.row));   // a row that has sat for two months lets the next one through

  // assemble: alarms (at most two, so the goal still shows), the goal, the rest; no two rows share a click or a title
  // day 0, before the clock has first run: the first-hour goal leads and a food alarm follows it, unless food is at 0 or a collapse is already running
  const early = goal !== null && openingHour(s), soft0 = (a: TodoRow) => early && a.id === 'alarm:food' && (board.vitals.find(v => v.id === 'food')?.n ?? 0) >= 1;
  // a warning or an impact with the disaster's own chain up: its action ("dig a firebreak", "get inside a hardened room") leads; a stuck order, the pantry and the food-shelf note wait behind it
  const disasterLead = goal !== null && chainUp && (s.disaster.phase === 'warning' || s.disaster.phase === 'impact');
  const routine = (a: TodoRow) => disasterLead && (a.id === 'alarm:stalled' || a.id === 'alarm:pantry' || (a.id === 'alarm:food' && !a.title.includes('hungry')));
  const soft = (a: TodoRow) => soft0(a) || routine(a);
  // the first-hour Food goal already carries the one-tap order: a calm thin-shelf alarm beside it would be the same line twice (a red hunger alarm always stays)
  const dupFood = (a: TodoRow) => goal?.id === 'goal:food' && a.id === 'alarm:food' && a.tone === 'warn';
  const lead = alarms.filter(a => !soft(a) && !dupFood(a)), later = alarms.filter(a => soft(a) && !dupFood(a));
  // calm nags: snoozed or already dealt with by an order, a crew or a permit in flight, they are left out; the rest carry a Snooze link
  const calm = (r: TodoRow): TodoRow | null => {
    const n = snoozable(r.id, r.tone === 'bad' ? 'alarm' : undefined);
    if (!n) return r;
    if (isHiddenNag(s, n, r)) return null;
    return { ...r, snooze: n };
  };
  const all: TodoRow[] = [...lead.slice(0, 2), ...(beds && tiered ? [beds] : []), ...(goal ? [goal] : []), ...(beds && !tiered ? [beds] : []), ...later, ...lead.slice(2), ...steps].flatMap(r => { const c = r.kind === 'goal' ? r : calm(r); return c ? [c] : []; });
  // (UX 120) the goal row already says "Pump has no power": the row for the well under it says nothing new and goes, its button to the goal unless the goal offers the starter compound, whose plan has the power in it (it is back when the goal moves on, in its own words)
  { const said = !!goal && /pump has no power/i.test(`${goal.title} ${goal.sub ?? ''}`), dry = needsHookup(s)[0]?.text === 'Pump has no power', at = all.findIndex(r => r.id === 'next:hookups');
    if (dry && at >= 0) { if (said) { const [w] = all.splice(at, 1), k = all.findIndex(r => r.kind === 'goal'); if (w.act && k >= 0 && all[k].act?.act.type !== 'starter' && !DOES.has(all[k].act?.act.type ?? '')) all[k] = { ...all[k], act: w.act }; } else all[at] = { ...all[at], title: 'The well pump has no power', sub: all[at].title.replace(/^[^:]+: /, '') }; } }
  const seenIssue = new Set<string>(), seenAct = new Set<string>(), seenTitle = new Set<string>(), rows: TodoRow[] = [];
  let dropped = 0, orderRow = false;
  for (const r of all) {
    if (beds && r.act?.act.type === 'stake' && r.id !== 'next:beds' && beds.act?.act.type === 'stake' && r.act.act.kind === beds.act.act.kind) continue;   // (the same home twice under two titles)
    if (ctx.hide?.has(issueOf(r.id))) continue;
    const k = actKey(r.act?.act), t = r.title.toLowerCase(), iss = r.kind === 'next' ? issueOf(r.id) : '';
    // one order row on the card: a second "order this" row (a different basket of the same shop run) is the same errand twice; a red alarm still shows
    const isOrder = r.act?.act.type === 'order';
    if (isOrder && orderRow && r.tone !== 'bad') { dropped++; continue; }
    if ((k && seenAct.has(k)) || seenTitle.has(t) || (iss && seenIssue.has(iss))) { dropped++; continue; }
    if (isOrder) orderRow = true;
    if (k) seenAct.add(k); seenTitle.add(t); if (iss) seenIssue.add(iss); rows.push(r);
  }
  // at first sight: the lead row stays; the follow-ups prefer a one-tap action over a bare note; only the first snoozable row carries a Snooze link (the rest follow once it is put off)
  const tap = (r: TodoRow): boolean => !!r.act && !r.act.off;
  const tail = rows.slice(1), ordered = rows.length > 1 ? [rows[0], ...tail.filter(r => r.kind !== 'next' || r.id === 'next:beds'), ...tail.filter(r => r.kind === 'next' && r.id !== 'next:beds' && tap(r)), ...tail.filter(r => r.kind === 'next' && r.id !== 'next:beds' && !tap(r))] : rows;
  let snoozeShown = false;
  const capped = ordered.map(r => { if (!r.snooze) return r; if (snoozeShown) { const { snooze: _s, ...rest } = r; void _s; return rest as TodoRow; } snoozeShown = true; return r; });
  // two or more live alarms at once: one ranked list, red before amber, every alarm with its own click, nothing else ahead of them
  const leadIds = new Set(lead.map(a => a.id)), isLead = (r: TodoRow) => leadIds.has(r.id) && !!r.act;
  const nLead = capped.filter(isLead).length, crisis = nLead >= 2;
  const ranked = crisis ? [...capped.filter(isLead).sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'bad' ? -1 : 1)), ...capped.filter(r => !isLead(r))] : capped;
  const shown = ranked.slice(0, crisis ? CRISIS_ROWS : TODO_ROWS);
  const out: WhatToDo = { rows: shown, more: Math.max(0, ranked.length - shown.length), offered: steps.map(r => r.id), ...(crisis ? { crisis: nLead } : {}) };
  // "Get operational: N of M" counts the same five things as the chips under it (sim/operational.ts); the other tiers have their own heading
  if (shown.some(r => r.kind === 'goal')) out.progress = fh.heading ? { heading: fh.heading, done: fh.done, total: fh.total } : { heading: 'Get operational', ...operationalCount(operational(s, ctx.drive)) };
  void dropped;
  return out;
}

/**
 * A cheap key: the card is worked out again only when one of these changes (the game, the day, a build, a card, a person, the cash in 50 steps). Every click a row offers must change it
 * with the clock stopped, or the pressed row stays up as if nothing had happened: `clicks` holds the ones that leave the rest alone (a fitting, marked trees, a course, drills, a quarantine, a day off).
 */
export function todoKey(s: GameState, ctxKey = ''): string {
  const fin = s.structures.reduce((a, st) => a + (st.finishedAt !== null ? 1 : 0), 0);
  const clicks = `${fitSig(s)}.${s.forestry.jobs.length}.${s.courses?.enrolled.length ?? 0}.${s.courses?.drills.perWeek ?? 0}.${s.medical?.epidemic ? (s.medical.epidemic.quarantine ? 2 : 1) : 0}.${s.mind?.restDay ?? ''}.${fireKey(s)}.${s.fair?.plan?.go ? `f${s.fair.plan.entries.length}` : ''}${s.legacy ? `.${s.legacy.works.map(w => `${w.paid}${w.stone ? 1 : 0}${w.names ? 1 : 0}${w.door ? 1 : 0}`).join('_')}` : ''}${s.lineage.established ? 'e' : ''}`;
  return `${s.seed}|${clicks}|${hurtSig(s)}|${Math.floor((s.stock.meds ?? 0) * 10)}.${s.stock.antibiotics ?? 0}${s.medical?.policy ?? ''}|${s.guards?.staff.length ?? 0}${s.guards?.wage ?? ''}|${dayIndex(s.clock.t)}|${s.structures.length}|${fin}|${s.crews?.length ?? 0}|${s.orders.length}|${s.rental ? 1 : 0}|${Object.keys(s.nagSnooze ?? {}).join(',')}|${s.people.length}|${s.gate.pending ? 1 : 0}|${s.perimeter.map(gateSig).join(';')}|${s.disaster.phase}|${Math.floor(s.money / 50)}|${Math.floor(s.clock.t * 4)}|${ctxKey}`;
}
