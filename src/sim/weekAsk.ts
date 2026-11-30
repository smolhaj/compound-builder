/**
 * "This week" asks and the yearly chore calendar (pure, seeded; state is the optional `GameState.weekly`, save v113).
 *
 * Why: a playtest log of 3,090 lines was mostly weather and deliveries; after year one the player rarely had a decision, and the seasons
 * pressed thin. Two small things fix that without touching the raid or survival model:
 *
 *  1. A rotating weekly ask (ration, repair, preserve, town trip). Each has three options with a real tradeoff, paid in cash, a few points of
 *     mood, or a small debt that comes due. It never blocks: an ask left alone lapses at the week's end to the free option ("keep as is").
 *  2. A chore calendar with deadlines (harvest before the first frost, the roof and stovepipe before the cold, the woodpile and the larder
 *     before December). A chore is met by the state of the place (wood, food) or by one paid action; a missed deadline costs real money
 *     and mood, scaled by difficulty. Cozy keeps the reminders, takes a fraction of the cost and never takes mood.
 *
 * What it does not do: it never moves anyone out of the house, never starts a raid, never takes health. The only things it changes are cash,
 * a little food, wood, mood (a nudge that drifts back) and, for a missed harvest, field fertility. The arcology rule (sim/domeShelter.ts) is
 * respected: a standing, powered shell turns back the frost and the cold, so the harvest and roof penalties do not apply under it.
 */
import type { GameState } from './state';
import { calendarOf, dayIndex } from './state';
import { mulberry32 } from './rng';
import { regionFor } from './climate';
import { seasons } from './regions';
import { fieldsOf, gardensOf, plotsOf } from './crops';
import { firewoodOutlook } from './heating';
import { addFoodKcal } from './pantry';
import { daysOfFood } from './needs';
import { domeImmune } from './domeShelter';
import { logGate } from './nag';

export type AskKind = 'ration' | 'repair' | 'preserve' | 'town_trip';
export const ASK_KINDS: readonly AskKind[] = ['ration', 'repair', 'preserve', 'town_trip'];

export interface AskOption { id: string; label: string; /** What it costs and gives, for the button's second line. */ detail: string }
export interface WeekAsk { week: number; kind: AskKind; title: string; text: string; options: AskOption[] }

export type ChoreId = 'harvest' | 'roof' | 'woodpile' | 'larder';
export const CHORE_IDS: readonly ChoreId[] = ['harvest', 'roof', 'woodpile', 'larder'];
export interface ChoreMark { y: number; done?: boolean; missed?: boolean; told?: number }

export interface WeeklyState {
  ask: WeekAsk | null;
  /** Repairs put off (each one raises the next fix's price; three at once break something). */
  owed: number;
  /** The last few kinds asked, so the same one does not come twice running. */
  recent: AskKind[];
  answered: number;
  lapsed: number;
  chores: Partial<Record<ChoreId, ChoreMark>>;
}

export const newWeekly = (): WeeklyState => ({ ask: null, owed: 0, recent: [], answered: 0, lapsed: 0, chores: {} });
export const weeklyOf = (s: GameState): WeeklyState => (s.weekly ??= newWeekly());

// ── numbers ──

export const WEEK_DAYS = 7;
export const REPAIR_FIX_USD = 140, REPAIR_PATCH_USD = 40, REPAIR_OWED_STEP = 0.5, REPAIR_BREAK_AT = 3, REPAIR_BREAK_USD = 300;
export const CAN_USD = 25, CAN_KCAL = 30000, DRY_KCAL = 12000;
export const TREAT_USD = 35, LEAN_SAVES = 0.08;
export const ERRANDS_USD = 45, STOCKUP_USD = 60, STOCKUP_KCAL = 25000;
/** Mood nudges (points on the 0 to 100 scale; mood drifts back to its own baseline within a couple of weeks). */
export const MOOD = { lean: -3, treat: 4, can: -1, eat: 2, errands: 2, stockup: 1, harvestDo: -2, harvestMiss: -3, woodMiss: -2, roofMiss: -2 };

export interface ChoreDef {
  id: ChoreId;
  name: string;
  /** Plain statement of the deadline's job. */
  job: string;
  /** What doing it by hand costs (USD) and in mood, or 0 when the state of the place settles it. */
  doUsd: (s: GameState) => number;
  doMood: number;
  /** What missing it costs (USD, before difficulty) and the mood. */
  missUsd: (s: GameState) => number;
  missMood: number;
}

/** A chore's day-of-year window [open, due], or null when it does not apply to this place or household. */
export function choreWindow(s: GameState, id: ChoreId): [number, number] | null {
  const r = regionFor(s.site), [, first] = r.frost;
  switch (id) {
    case 'harvest': {
      if (fieldsOf(s, true).length + gardensOf(s).length === 0) return null;
      return [Math.max(1, first - 21), first];
    }
    case 'roof':
      if (r.cold < 0.5) return null;
      return [first - 14, Math.min(330, first + 21)];
    case 'woodpile':
      if (r.cold < 0.3) return null;
      return [Math.min(300, first + 5), 335];
    case 'larder':
      return [Math.min(300, first + 5), 335];
  }
}

const plots = (s: GameState): number => Math.min(5, fieldsOf(s, true).length + gardensOf(s).length);

export const CHORES: Record<ChoreId, ChoreDef> = {
  harvest: { id: 'harvest', name: 'Bring in the late crop', job: 'Pick, dig and crate what is still in the ground before the first hard frost.',
    doUsd: s => 40 * Math.max(1, plots(s)), doMood: MOOD.harvestDo, missUsd: () => 0, missMood: MOOD.harvestMiss },
  roof: { id: 'roof', name: 'Roof and stovepipe', job: 'Sweep the stovepipe and patch the flashing before the cold sets in.',
    doUsd: () => 120, doMood: 0, missUsd: () => 250, missMood: MOOD.roofMiss },
  woodpile: { id: 'woodpile', name: 'Woodpile for winter', job: 'Have enough seasoned wood stacked for the next two months of cold by December 1.',
    doUsd: () => 0, doMood: 0, missUsd: () => 0, missMood: MOOD.woodMiss },
  larder: { id: 'larder', name: 'Winter larder', job: 'Have a month of food on the shelf before the roads and stores get unreliable.',
    doUsd: () => 0, doMood: 0, missUsd: () => 0, missMood: 0 },
};

export const LARDER_DAYS = 30, WINTER_PRICE = 1.4, SCRAMBLE_FRACTION = 0.6;
const WOOD_USD_PER_RICK = 110, STAPLE_USD_PER_KCAL = 19 / 82500;

/** How hard a missed chore lands: Cozy a fraction of the cost and no mood; Hardcore a little more. */
export const MISS_SCALE = { cozy: 0.4, standard: 1, hardcore: 1.25 } as const;
const missScale = (s: GameState): number => MISS_SCALE[s.disaster?.difficulty ?? 'standard'] ?? 1;
const moodScale = (s: GameState): number => (s.disaster?.difficulty === 'cozy' ? 0 : 1);

// ── small effects ──

const livingIdx = (s: GameState): number[] => s.personState.map((ps, i) => (ps.needs.died == null ? i : -1)).filter(i => i >= 0);
/** Nudge everyone's mood (a one-time shift on the 0 to 100 scale). */
export function moodAll(s: GameState, d: number): void {
  if (d === 0) return;
  for (const i of livingIdx(s)) { const n = s.personState[i].needs; n.morale = Math.max(0, Math.min(100, n.morale + d)); }
}
const spend = (s: GameState, usd: number): boolean => { if (usd > s.money + 1e-9) return false; s.money -= usd; return true; };
const weekKcal = (s: GameState): number => livingIdx(s).length * 2000 * WEEK_DAYS;
/** The market is open: the town can be driven to and sells at winter prices. */
export const townOpen = (s: GameState): boolean => s.disaster.phase === 'peace' || s.disaster.phase === 'warning';

// ── the weekly ask ──

function eligible(s: GameState, kind: AskKind): boolean {
  const doy = calendarOf(s.clock).doy;
  switch (kind) {
    case 'ration': return livingIdx(s).length > 0;
    case 'repair': return s.structures.some(st => st.finishedAt !== null);
    case 'preserve': {
      const h = seasons(regionFor(s.site)).harvest;
      return doy >= h[0] - 14 && doy <= h[1] && fieldsOf(s, true).length + gardensOf(s).length > 0;
    }
    case 'town_trip': return townOpen(s) && s.money >= STOCKUP_USD;
  }
}

/** Build the ask for a kind (pure: prices read the state). */
export function buildAsk(s: GameState, kind: AskKind, week: number): WeekAsk {
  const w = weeklyOf(s);
  switch (kind) {
    case 'ration':
      return { week, kind, title: 'The pantry this week',
        text: 'The shelves are fine, but how you eat this week is yours to set.',
        options: [
          { id: 'lean', label: 'Eat lean', detail: `Stretches the stores about ${Math.round(LEAN_SAVES * 100)}%; mood ${MOOD.lean}.` },
          { id: 'treat', label: 'A good Sunday dinner', detail: `$${TREAT_USD} of fresh meat and pie; mood +${MOOD.treat}.` },
          { id: 'keep', label: 'Keep as is', detail: 'No change.' },
        ] };
    case 'repair': {
      const fix = Math.round(REPAIR_FIX_USD * (1 + REPAIR_OWED_STEP * w.owed));
      return { week, kind, title: 'Something is working loose',
        text: w.owed > 0 ? `A hinge, a latch, a gutter. You have put work off before (${w.owed} owing), and it is costing more each time.` : 'A hinge, a latch, a gutter bracket: small today, not small in a hard winter.',
        options: [
          { id: 'fix', label: 'Fix it properly', detail: `$${fix}; clears what you owe.` },
          { id: 'patch', label: 'Patch it', detail: `$${REPAIR_PATCH_USD}; holds for now, owing stays.` },
          { id: 'wait', label: 'It will keep', detail: `Free; owing goes up${s.disaster?.difficulty === 'cozy' ? '' : `, and ${REPAIR_BREAK_AT} owed at once breaks something ($${REPAIR_BREAK_USD})`}.` },
        ] };
    }
    case 'preserve':
      return { week, kind, title: 'The garden is giving more than you can eat',
        text: 'A good picking this week. One day of work either puts it by or it goes to the table.',
        options: [
          { id: 'can', label: 'A canning day', detail: `$${CAN_USD} of jars and lids; about ${Math.round(CAN_KCAL / 2000)} person-days of food on the shelf; mood ${MOOD.can}.` },
          { id: 'dry', label: 'Dry and bundle it', detail: `Free; about ${Math.round(DRY_KCAL / 2000)} person-days of food, keeps for years.` },
          { id: 'eat', label: 'Eat it fresh, share a basket', detail: `Nothing put by; mood +${MOOD.eat}.` },
        ] };
    case 'town_trip':
      return { week, kind, title: 'A trip to town?',
        text: 'The truck is gassed and the list is growing. A day in town is a day not spent here.',
        options: [
          { id: 'errands', label: 'Errands and a coffee', detail: `$${ERRANDS_USD}; mood +${MOOD.errands}.` },
          { id: 'stock_up', label: 'Cash-and-carry run', detail: `$${STOCKUP_USD}; about ${Math.round(STOCKUP_KCAL / 2000)} person-days of staples; mood +${MOOD.stockup}.` },
          { id: 'stay', label: 'Stay home', detail: 'No change.' },
        ] };
  }
}

/** Pick the week's kind: seeded, never the last two kinds when another is eligible. */
export function pickKind(s: GameState, week: number): AskKind | null {
  const w = weeklyOf(s), rnd = mulberry32(s.seed * 7919 + week * 31);
  const ok = ASK_KINDS.filter(k => eligible(s, k));
  if (!ok.length) return null;
  const fresh = ok.filter(k => !w.recent.slice(-2).includes(k));
  const pool = fresh.length ? fresh : ok;
  return pool[Math.floor(rnd() * pool.length)];
}

/** Why an option cannot be taken (cash short), or null. */
export function answerProblem(s: GameState, optionId: string): string | null {
  const a = weeklyOf(s).ask;
  if (!a) return 'There is no ask this week.';
  if (!a.options.some(o => o.id === optionId)) return 'That is not on offer.';
  const usd = optionUsd(s, a.kind, optionId);
  return usd > s.money ? `You need $${usd} for that.` : null;
}

function optionUsd(s: GameState, kind: AskKind, id: string): number {
  if (kind === 'ration' && id === 'treat') return TREAT_USD;
  if (kind === 'repair') return id === 'fix' ? Math.round(REPAIR_FIX_USD * (1 + REPAIR_OWED_STEP * weeklyOf(s).owed)) : id === 'patch' ? REPAIR_PATCH_USD : 0;
  if (kind === 'preserve' && id === 'can') return CAN_USD;
  if (kind === 'town_trip') return id === 'errands' ? ERRANDS_USD : id === 'stock_up' ? STOCKUP_USD : 0;
  return 0;
}

/** Take an option on this week's ask. Returns the line for the log (or null when it cannot be done: read `answerProblem`). */
export function answerAsk(s: GameState, optionId: string): string | null {
  if (answerProblem(s, optionId)) return null;
  const w = weeklyOf(s), a = w.ask!;
  const usd = optionUsd(s, a.kind, optionId);
  if (usd > 0) spend(s, usd);
  const cozy = s.disaster?.difficulty === 'cozy';
  let line = '';
  switch (`${a.kind}:${optionId}`) {
    case 'ration:lean': addFoodKcal(s, 'rice_bag', weekKcal(s) * LEAN_SAVES); moodAll(s, MOOD.lean); line = 'A lean week: second helpings skipped, the shelves hold a little longer.'; break;
    case 'ration:treat': moodAll(s, MOOD.treat); line = 'A big Sunday dinner. It did everyone good.'; break;
    case 'ration:keep': line = ''; break;
    case 'repair:fix': w.owed = 0; line = `The loose hardware is fixed properly ($${usd}).`; break;
    case 'repair:patch': line = `A quick patch ($${usd}): it holds, for now.`; break;
    case 'repair:wait': {
      w.owed = Math.min(cozy ? 1 : REPAIR_BREAK_AT, w.owed + 1);
      line = 'You let the repair go for another week.';
      if (!cozy && w.owed >= REPAIR_BREAK_AT) { const pay = Math.min(s.money, REPAIR_BREAK_USD); s.money -= pay; w.owed = 0; line = `The hardware you kept putting off gave way: $${Math.round(pay)} to put right.`; }
      break;
    }
    case 'preserve:can': addFoodKcal(s, 'home_canned', CAN_KCAL); moodAll(s, MOOD.can); line = 'A day at the jars: the shelf is fuller.'; break;
    case 'preserve:dry': addFoodKcal(s, 'home_dry', DRY_KCAL); line = 'The surplus is drying in bundles and trays.'; break;
    case 'preserve:eat': moodAll(s, MOOD.eat); line = 'The extra picking went on the table and over the fence to a neighbor.'; break;
    case 'town_trip:errands': moodAll(s, MOOD.errands); line = 'A day in town: errands done, a coffee with someone not in the family.'; break;
    case 'town_trip:stock_up': addFoodKcal(s, 'rice_bag', STOCKUP_KCAL); moodAll(s, MOOD.stockup); line = 'Back from the cash-and-carry with the truck low on its springs.'; break;
    case 'town_trip:stay': line = ''; break;
  }
  w.ask = null; w.answered++;
  return line || null;
}

// ── the chore calendar ──

/** Is the chore met right now by the state of the place (wood and food are, by being there)? */
export function choreMet(s: GameState, id: ChoreId): boolean {
  const y = calendarOf(s.clock).year, m = weeklyOf(s).chores[id];
  if (m && m.y === y && m.done) return true;
  if (id === 'woodpile') return firewoodOutlook(s, 60).short <= 0.5;
  if (id === 'larder') return daysOfFood(s) >= LARDER_DAYS;
  return false;
}

export interface ChoreRow { id: ChoreId; name: string; job: string; open: number; due: number; daysLeft: number; met: boolean; missed: boolean; /** USD to do it by hand (0: settled by the state of the place). */ doUsd: number; canDo: boolean }

/** The chores that matter now: open (or opening within three weeks) and not yet past this year's deadline. */
export function choreRows(s: GameState): ChoreRow[] {
  const { doy, year } = calendarOf(s.clock), w = weeklyOf(s), out: ChoreRow[] = [];
  for (const id of CHORE_IDS) {
    const win = choreWindow(s, id);
    if (!win) continue;
    const [open, due] = win, m = w.chores[id], thisYear = m && m.y === year ? m : undefined;
    if (doy < open - 21 || doy > due + 7) continue;
    const def = CHORES[id], usd = def.doUsd(s);
    out.push({ id, name: def.name, job: def.job, open, due, daysLeft: due - doy, met: choreMet(s, id), missed: !!thisYear?.missed, doUsd: usd, canDo: usd > 0 && !thisYear?.done && !thisYear?.missed && doy >= open - 21 && usd <= s.money });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Do a hand-done chore now (pay the cost, take the mood). Null on success, else why not. */
export function doChore(s: GameState, id: ChoreId): string | null {
  const row = choreRows(s).find(r => r.id === id);
  if (!row || row.doUsd <= 0) return 'There is nothing to do for that one by hand.';
  if (row.missed) return 'The deadline has passed.';
  if (row.met) return 'It is already done.';
  if (row.doUsd > s.money) return `You need $${row.doUsd} for that.`;
  const { year } = calendarOf(s.clock), w = weeklyOf(s);
  s.money -= row.doUsd;
  w.chores[id] = { ...(w.chores[id]?.y === year ? w.chores[id] : { y: year }), y: year, done: true };
  moodAll(s, CHORES[id].doMood * moodScale(s));
  if (id === 'harvest') {
    // the late crop comes in: a modest basket into the cellar
    addFoodKcal(s, 'cellar_roots', Math.min(5, Math.max(1, plots(s))) * 6000);
  }
  return null;
}

function remind(s: GameState, id: ChoreId, daysLeft: number, out: string[]): void {
  const def = CHORES[id];
  const cozy = s.disaster?.difficulty === 'cozy';
  const marks = cozy ? [28, 14, 7, 2] : [21, 7, 2];
  const mark = marks.find(m => daysLeft <= m && daysLeft >= m - 1);
  if (mark === undefined) return;
  if (!logGate(s, `chore:${id}:${mark}`, 300)) return;
  out.push(`${def.name}: ${daysLeft <= 2 ? 'due in a couple of days' : `${daysLeft} days to the deadline`}. ${def.job}`);
}

/** The deadline passed with the chore undone: the cost lands (once a year). */
function missed(s: GameState, id: ChoreId, out: string[]): void {
  const { year } = calendarOf(s.clock), w = weeklyOf(s);
  w.chores[id] = { y: year, missed: true };
  const k = missScale(s), mood = CHORES[id].missMood * moodScale(s);
  const sheltered = domeImmune(s, 'cold');
  switch (id) {
    case 'harvest': {
      if (sheltered) { out.push('A hard frost came, but the crops under the shell never felt it.'); w.chores[id] = { y: year, done: true }; return; }
      for (const p of Object.values(plotsOf(s))) if (p && p.fert !== undefined) p.fert = Math.max(0, p.fert - 0.05 * k);
      moodAll(s, mood);
      out.push('The hard frost came before the last of the crop was in: the squash went black and the roots were left in half-frozen ground. The soil is a little poorer for it.');
      break;
    }
    case 'roof': {
      if (sheltered) { w.chores[id] = { y: year, done: true }; return; }
      const pay = Math.min(s.money, Math.round(CHORES.roof.missUsd(s) * k));
      s.money -= pay; moodAll(s, mood);
      out.push(`The cold came with the stovepipe uncleaned: a smoky cold night, a chimney sweep called out at winter rates ($${pay}).`);
      break;
    }
    case 'woodpile': {
      const o = firewoodOutlook(s, 60);
      if (o.short <= 0.5) { w.chores[id] = { y: year, done: true }; return; }
      if (!townOpen(s)) { moodAll(s, mood); out.push('December came with the woodpile short and nobody to sell you any. It will be a cold month.'); break; }
      const usd = Math.round(o.short * WOOD_USD_PER_RICK * WINTER_PRICE * k), pay = Math.min(s.money, usd);
      // pay what you can: the wood that comes is what the money buys, at winter prices, damp and half-seasoned
      const got = Math.min(o.short, (pay / (WOOD_USD_PER_RICK * WINTER_PRICE * Math.max(k, 0.01))) * SCRAMBLE_FRACTION);
      s.money -= pay; s.stock.firewood += got; moodAll(s, mood);
      out.push(`December and the woodpile was short: a scramble for wood at winter prices ($${pay}), ${got.toFixed(1)} ricks of it half-seasoned.`);
      break;
    }
    case 'larder': {
      const need = Math.max(0, LARDER_DAYS - daysOfFood(s)) * livingIdx(s).length * 2000;
      if (need <= 0) { w.chores[id] = { y: year, done: true }; return; }
      if (!townOpen(s)) { out.push('The larder went into winter thin and the stores are not selling. Make it last.'); break; }
      const usd = Math.round(need * STAPLE_USD_PER_KCAL * WINTER_PRICE * 3 * k), pay = Math.min(s.money, usd);
      const got = usd > 0 ? need * (pay / usd) : 0;
      s.money -= pay; addFoodKcal(s, 'rice_bag', got);
      out.push(`The larder went into December thin: a hurried run for staples at winter prices ($${pay}).`);
      break;
    }
  }
}

/** Once a day: expire a stale ask, raise this week's, remind and settle the chores. Returns log lines. */
export function weeklyDay(s: GameState): string[] {
  const out: string[] = [];
  const w = weeklyOf(s), day = dayIndex(s.clock.t), week = Math.floor(day / WEEK_DAYS);
  if (w.ask && w.ask.week < week) { w.ask = null; w.lapsed++; }
  if (!w.ask && day % WEEK_DAYS === 2 && day >= 7) {
    const kind = pickKind(s, week);
    if (kind) { w.ask = buildAsk(s, kind, week); w.recent = [...w.recent, kind].slice(-4); }
  }
  const { doy, year } = calendarOf(s.clock);
  for (const id of CHORE_IDS) {
    const win = choreWindow(s, id);
    if (!win) continue;
    const m = w.chores[id], thisYear = m && m.y === year ? m : undefined;
    if (thisYear?.done || thisYear?.missed) continue;
    const [open, due] = win, daysLeft = due - doy;
    if (doy < open - 21 || doy > due) continue;
    if (doy === due) { if (choreMet(s, id)) { w.chores[id] = { y: year, done: true }; out.push(`${CHORES[id].name}: done in time.`); } else missed(s, id, out); continue; }
    if (choreMet(s, id)) { if (id === 'woodpile' || id === 'larder') continue; }
    remind(s, id, daysLeft, out);
  }
  return out;
}
