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
import { addFoodKcal, takeFood, FOOD } from './pantry';
import { builtValue } from './moneySinks';
import { recordFavor } from './neighborLedger';
import { addChoreWork } from './daily';
import { daysOfFood } from './needs';
import { domeImmune } from './domeShelter';
import { logGate } from './nag';
import { familyLabel, possessive } from './words';
import { isFinished } from './construction';
import { runFinished, UTILITY_LINES } from './perimeter';

export type AskKind = 'ration' | 'repair' | 'preserve' | 'town_trip' | 'crew' | 'boundary' | 'dispute' | 'major_repair' | 'woodpile' | 'supper' | 'lessons';
/** The first tier: asks any place gets. */
export const ASK_KINDS: readonly AskKind[] = ['ration', 'repair', 'preserve', 'town_trip', 'woodpile', 'supper', 'lessons'];
/** The second tier: asks only a wealthy, established place gets (see `establishedPlace`). */
export const TIER2_KINDS: readonly AskKind[] = ['crew', 'boundary', 'dispute', 'major_repair'];

export interface AskOption { id: string; label: string; /** What it costs and gives, for the button's second line. */ detail: string }
export interface WeekAsk { week: number; kind: AskKind; title: string; text: string; options: AskOption[]; /** The neighbor a dispute or boundary ask is about (a household id). */ who?: string }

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

// ── stakes scale with the place ──

/** Wealth in the ask's eyes: cash plus a quarter of what the buildings cost new. */
export const askWealth = (s: GameState): number => Math.max(0, s.money) + 0.25 * builtValue(s);
export const SCALE_AT = 30000, SCALE_MAX = 3, COZY_SCALE_SHARE = 0.35;
/** How much the stakes are multiplied: 1 at the starting purse, up to 3 for a rich place (capped 2026-12-02; it was 8); Cozy only a third of the way up. Bounded and deterministic. */
export function stakeScale(s: GameState): number {
  const k = Math.max(1, Math.min(SCALE_MAX, askWealth(s) / SCALE_AT - 0.25));
  return s.disaster?.difficulty === 'cozy' ? 1 + (k - 1) * COZY_SCALE_SHARE : k;
}
/** A base price scaled by the place, to the nearest $5. */
export const scaled = (s: GameState, base: number): number => base <= 0 ? 0 : Math.max(5, Math.round(base * stakeScale(s) / 5) * 5);
/** Food and work gains grow with the square root of the scale (costs outrun gains, so a rich place is not made richer by asks). */
const gainScale = (s: GameState): number => Math.sqrt(stakeScale(s));
/** Established: wealthy and built up enough for the second tier of asks. */
export const ESTABLISHED_WEALTH = 90000, ESTABLISHED_BUILT = 12000;
export const establishedPlace = (s: GameState): boolean => askWealth(s) >= ESTABLISHED_WEALTH && builtValue(s) >= ESTABLISHED_BUILT;
export const WOOD_USD = 45, SUPPER_USD = 30, BOOKS_USD = 40, WOOD_CUT = 6, WOOD_BUY = 10, WOOD_LOW_PER_HEAD = 6, CREW_USD = 400, BOUNDARY_USD = 300, DISPUTE_USD = 250, MAJOR_USD = 900, MAJOR_PATCH_USD = 200;
/** Goodwill (neighbor ledger dollars) won or lost by a neighbor ask, before scale. */
export const GOODWILL = 40;
const cozyMode = (s: GameState): boolean => s.disaster?.difficulty === 'cozy';

/** Mood nudges (points on the 0 to 100 scale; mood drifts back to its own baseline within a couple of weeks). */
export const MOOD = { lean: -3, supper: 3, books: 3, lamp: 1, kidsWork: -2, treat: 4, can: -1, eat: 2, errands: 2, stockup: 1, harvestDo: -2, harvestMiss: -3, woodMiss: -2, roofMiss: -2 };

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


// ── a lapsed ask costs something ──

export const LAPSE_SPOIL = 0.04, SPOIL_SAFE_DAYS = 45;
/** Kcal of the shelf lost to spoilage, from the staples, bounded by what is on hand. */
function spoil(s: GameState, kcal: number): number {
  if (daysOfFood(s) < SPOIL_SAFE_DAYS) return 0;   // a thin shelf never loses more: spoilage costs a surplus, it does not starve anyone
  const units = kcal / FOOD.rice_bag.kcal;
  return takeFood(s, 'rice_bag', units) * FOOD.rice_bag.kcal;
}
function goodwill(s: GameState, who: string | undefined, usd: number): void { if (who) recordFavor(s, who, usd * stakeScale(s)); }
/** Crew work: hours into the outdoor chores and the repairs, growing with the place. */
function crewWork(s: GameState, share: number): void {
  const hours = 12 * share * gainScale(s);
  for (const d of ['fields', 'garden', 'repairs'] as const) addChoreWork(s, d, hours / 3);
}
/** A repair put off `n` times: the owing grows; at the break point on Standard and Hardcore something gives way and costs real money. Null when nothing broke. */
function putOff(s: GameState, n: number): string | null {
  const w = weeklyOf(s);
  w.owed = Math.min(cozyMode(s) ? 1 : REPAIR_BREAK_AT, w.owed + n);
  if (!cozyMode(s) && w.owed >= REPAIR_BREAK_AT) {
    const pay = Math.min(s.money, scaled(s, REPAIR_BREAK_USD) * (missScale(s)));
    s.money -= pay; w.owed = 0;
    return `The hardware you kept putting off gave way: $${usdN(pay)} to put right.`;
  }
  return null;
}

/**
 * An ask left alone to lapse costs something, in proportion to the place: the pantry spoils a little, a repair goes unpaid (and counts toward
 * a break), a garden glut rots, a neighbor is let down. Cozy keeps the reminders but is gentle: a repair owed never grows past one, no
 * stock is lost, and a neighbor loses only a little goodwill. Never touches health or the people. Returns the log line (or null).
 */
export function lapseAsk(s: GameState, a: WeekAsk): string | null {
  const cozy = cozyMode(s);
  switch (a.kind) {
    case 'ration': {
      if (cozy) return null;
      const lost = spoil(s, weekKcal(s) * LAPSE_SPOIL * Math.min(2, stakeScale(s)));
      return lost > 1 ? 'Nobody set the pantry for the week: some of it went soft and was thrown out.' : null;
    }
    case 'repair': return putOff(s, 1) ?? 'The loose hardware was left another week.';
    case 'major_repair': return putOff(s, cozy ? 1 : 2) ?? 'The big repair was left to the season.';
    case 'preserve': {
      if (cozy) return null;
      const lost = spoil(s, CAN_KCAL * gainScale(s) * 0.3);
      return lost > 1 ? 'The extra picking sat too long and rotted; some of the shelf went with it.' : null;
    }
    case 'boundary': case 'dispute': goodwill(s, a.who, -GOODWILL * (cozy ? 0.25 : 0.5)); return `${nameOf(s, a.who)} noticed nothing was done about the ${a.kind === 'boundary' ? 'fence line' : 'trouble'}.`;
    case 'supper': goodwill(s, a.who, -GOODWILL * (cozy ? 0.15 : 0.3)); return `${nameOf(s, a.who)} kept a place at the table and nobody came.`;
    case 'town_trip': case 'crew': case 'woodpile': case 'lessons': return null;
  }
}

/** One plain line for the card: what happens if this ask is left alone. */
export function lapseNote(s: GameState, kind: AskKind): string {
  const cozy = cozyMode(s);
  switch (kind) {
    case 'ration': return cozy ? 'Left alone, the week passes and nothing changes.' : 'Left alone, a little of the week\'s food spoils.';
    case 'repair': return cozy ? 'Left alone, it counts as a repair put off (one at most).' : 'Left alone, it counts as a repair put off.';
    case 'major_repair': return cozy ? 'Left alone, it counts as one repair put off.' : 'Left alone, it counts as two repairs put off.';
    case 'preserve': return cozy ? 'Left alone, the week passes and nothing changes.' : 'Left alone, the picking rots and takes some of the shelf with it.';
    case 'boundary': case 'dispute': return 'Left alone, the neighbor remembers it and some goodwill is lost.';
    case 'supper': return 'Left alone, they remember the empty chair and a little goodwill is lost.';
    default: return 'Left alone, the week passes and nothing changes.';
  }
}

/** The safe default for a steward answering on the family's behalf (best affordable under the given budget, never a lapse). */
export function safeAnswer(s: GameState, budget: number): string | null {
  const a = weeklyOf(s).ask;
  if (!a) return null;
  const pref: Record<AskKind, string[]> = {
    ration: ['keep'], repair: ['fix', 'patch', 'wait'], preserve: ['dry'], town_trip: ['stay'],
    crew: ['day', 'family'], boundary: ['survey', 'press'], dispute: ['settle', 'talk'], major_repair: ['replace', 'patch', 'defer'],
    woodpile: ['buy', 'cut'], supper: ['go', 'host'], lessons: ['lamp'],
  };
  for (const id of pref[a.kind]) { const usd = optionUsd(s, a.kind, id); if (usd <= budget && usd <= s.money && !answerProblem(s, id)) return id; }
  return null;
}

// ── the weekly ask ──

/** The cold half of the year (October to March): when a thin woodpile is a week's worry. */
const cold = (doy: number): boolean => doy >= 274 || doy <= 90;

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
    case 'crew': return establishedPlace(s) && townOpen(s);
    case 'boundary': case 'dispute': return establishedPlace(s) && neighborFor(s) !== null;
    case 'major_repair': return establishedPlace(s) && s.structures.some(st => st.finishedAt !== null);
    case 'woodpile': return cold(doy) && s.stock.firewood < WOOD_LOW_PER_HEAD * livingIdx(s).length && livingIdx(s).length > 0;
    case 'supper': return neighborFor(s) !== null;
    case 'lessons': return livingIdx(s).some(i => s.people[i].kid);
  }
}

/** The household a neighbor ask is about: the nearest-named one still at home, seeded by the day (null when none). */
function neighborFor(s: GameState): string | null {
  const home = s.neighbors.filter(n => n.status === 'home' && n.members > 0);
  return home.length ? home[Math.floor(dayIndex(s.clock.t) / WEEK_DAYS) % home.length].id : null;
}
/** Whole dollars as every other screen writes them: "2,700". */
const usdN = (n: number): string => Math.round(n).toLocaleString('en-US');
/** "the Ortizes" inside a sentence; `nameOf` is "The Ortizes" at its start. */
const theyOf = (s: GameState, id: string | undefined): string => { const n = s.neighbors.find(x => x.id === id); return n ? familyLabel(n.name) : 'a neighbor'; };
const nameOf = (s: GameState, id: string | undefined): string => { const n = s.neighbors.find(x => x.id === id); return n ? familyLabel(n.name).replace(/^the/, 'The') : 'A neighbor'; };

/** Build the ask for a kind (pure: prices read the state). */
function buildAskBase(s: GameState, kind: AskKind, week: number): WeekAsk {
  const w = weeklyOf(s);
  switch (kind) {
    case 'ration':
      return { week, kind, title: 'The pantry this week',
        text: 'How well the family eats this week is yours to set.',
        options: [
          { id: 'lean', label: 'Eat lean', detail: `Stretches the stores about ${Math.round(LEAN_SAVES * 100)}%; mood ${MOOD.lean}.` },
          { id: 'treat', label: 'A good Sunday dinner', detail: `$${usdN(scaled(s, TREAT_USD))} of fresh meat and pie; mood +${MOOD.treat}.` },
          { id: 'keep', label: 'Keep as is', detail: 'No change.' },
        ] };
    case 'repair': {
      const fix = optionUsd(s, 'repair', 'fix');
      return { week, kind, title: 'Something is working loose',
        text: w.owed > 0 ? `A hinge, a latch, a gutter. You have put work off before (${w.owed} owing), and it is costing more each time.` : 'A hinge, a latch, a gutter bracket: small today, not small in a hard winter.',
        options: [
          { id: 'fix', label: 'Fix it properly', detail: `$${usdN(fix)}; clears what you owe.` },
          { id: 'patch', label: 'Patch it', detail: `$${usdN(scaled(s, REPAIR_PATCH_USD))}; holds for now, owing stays.` },
          { id: 'wait', label: 'It will keep', detail: `Free; owing goes up${cozyMode(s) ? '' : `, and ${REPAIR_BREAK_AT} owed at once breaks something ($${usdN(scaled(s, REPAIR_BREAK_USD))})`}.` },
        ] };
    }
    case 'preserve':
      return { week, kind, title: 'The garden is giving more than you can eat',
        text: 'A good picking this week. One day of work either puts it by or it goes to the table.',
        options: [
          { id: 'can', label: 'A canning day', detail: `$${usdN(scaled(s, CAN_USD))} of jars and lids; about ${Math.round(CAN_KCAL * gainScale(s) / 2000)} person-days of food on the shelf; mood ${MOOD.can}.` },
          { id: 'dry', label: 'Dry and bundle it', detail: `Free; about ${Math.round(DRY_KCAL * gainScale(s) / 2000)} person-days of food, keeps for years.` },
          { id: 'eat', label: 'Eat it fresh, share a basket', detail: `Nothing put by; mood +${MOOD.eat}.` },
        ] };
    case 'town_trip':
      return { week, kind, title: 'A trip to town?',
        text: 'The truck is gassed and the list is growing. A day in town is a day not spent here.',
        options: [
          { id: 'errands', label: 'Errands and a coffee', detail: `$${usdN(scaled(s, ERRANDS_USD))}; mood +${MOOD.errands}.` },
          { id: 'stock_up', label: 'Cash-and-carry run', detail: `$${usdN(scaled(s, STOCKUP_USD))}; about ${Math.round(STOCKUP_KCAL * gainScale(s) / 2000)} person-days of staples; mood +${MOOD.stockup}.` },
          { id: 'stay', label: 'Stay home', detail: 'No change.' },
        ] };

    case 'crew': {
      const hire = scaled(s, CREW_USD), day = scaled(s, CREW_USD / 3);
      return { week, kind, title: 'A crew is free this week',
        text: 'A contractor with a crew has an open week and is asking if you want the fields, fences and gear brought up to date.',
        options: [
          { id: 'hire', label: 'Hire the crew', detail: `$${usdN(hire)}; a big push on the outdoor chores and the repairs; clears what you owe.` },
          { id: 'day', label: 'Two day laborers', detail: `$${usdN(day)}; a smaller push on the chores.` },
          { id: 'family', label: 'Do it yourselves', detail: `Free; the family loses a few points of mood (${MOOD.lean}).` },
        ] };
    }
    case 'boundary': {
      const who = neighborFor(s) ?? undefined, survey = scaled(s, BOUNDARY_USD);
      return { week, kind, title: 'The county is reassessing boundaries', who,
        text: `The assessor's office is redrawing lines in the valley, and ${theyOf(s, who)} dispute where the fence belongs. A survey would settle it for good.`,
        options: [
          { id: 'survey', label: 'Pay for a survey', detail: `$${usdN(survey)}; the line is settled fairly and ${theyOf(s, who)} think better of you.` },
          { id: 'press', label: 'Press your claim', detail: `Free; you hold the line and ${theyOf(s, who)} take it badly.` },
          { id: 'ignore', label: 'Let it lie', detail: 'Free; nothing changes yet.' },
        ] };
    }
    case 'dispute': {
      const who = neighborFor(s) ?? undefined, pay = scaled(s, DISPUTE_USD);
      return { week, kind, title: 'A dispute with the neighbors', who,
        text: `Stock got through a fence, or a ditch ran where it should not. ${nameOf(s, who)} want it made right.`,
        options: [
          { id: 'settle', label: 'Make it right', detail: `$${usdN(pay)}; ${theyOf(s, who)} come away owing you a good word.` },
          { id: 'talk', label: 'Talk it over', detail: `Free; a draw: little changes and the family loses a point of mood.` },
          { id: 'stand', label: 'Stand your ground', detail: `Free; ${theyOf(s, who)} resent it. ` },
        ] };
    }
    case 'woodpile': {
      const buy = scaled(s, WOOD_USD);
      return { week, kind, title: 'The woodpile is thin',
        text: 'There is a stack along the wall, and it will not see the family through a hard week. A day with the saw now saves a cold night later.',
        options: [
          { id: 'cut', label: 'A day with the saw', detail: `Free; about ${Math.round(WOOD_CUT * gainScale(s))} face cords of firewood; mood ${MOOD.kidsWork}.` },
          { id: 'buy', label: 'Buy a load from the woodlot', detail: `$${usdN(buy)}; about ${Math.round(WOOD_BUY * gainScale(s))} face cords of firewood, split and dry.` },
          { id: 'later', label: 'Make do with what is there', detail: 'Free; no change.' },
        ] };
    }
    case 'supper': {
      const who = neighborFor(s) ?? undefined, host = scaled(s, SUPPER_USD);
      return { week, kind, title: 'Supper at the neighbors\'', who,
        text: `${nameOf(s, who)} have asked the family to supper on Sunday: a ham, a pie, and an evening of talk about the road. It is the kind of thing that does not get asked twice.`,
        options: [
          { id: 'go', label: 'Go, with a dish', detail: `Free; mood +${MOOD.supper}; ${theyOf(s, who)} think the better of you.` },
          { id: 'host', label: 'Have them to yours instead', detail: `$${usdN(host)}; mood +${MOOD.supper - 1}; they think a good deal better of you.` },
          { id: 'regrets', label: 'Send your regrets', detail: `Free; ${theyOf(s, who)} will notice.` },
        ] };
    }
    case 'lessons': {
      const books = scaled(s, BOOKS_USD);
      return { week, kind, title: 'The children are behind on their lessons',
        text: 'There has been too much to do and not enough lamp oil, and the primers are worn through. A week of lessons now is a year of reading later.',
        options: [
          { id: 'books', label: 'A box of primers and slates', detail: `$${usdN(books)}; real lessons all week; mood +${MOOD.books}.` },
          { id: 'lamp', label: 'Evenings by the lamp', detail: `Free; the old books and a patient adult; mood +${MOOD.lamp}.` },
          { id: 'work', label: 'Let them work instead', detail: `Free; about ${Math.round(4 * gainScale(s))} face cords of firewood stacked; mood ${MOOD.kidsWork}.` },
        ] };
    }
    case 'major_repair': {
      const big = scaled(s, MAJOR_USD), patch = scaled(s, MAJOR_PATCH_USD);
      return { week, kind, title: 'A major repair is due',
        text: 'The inspector, or the weather, has found something that cannot be a hinge and a prayer: a sagging beam, a failing flue, a cracked well cap.',
        options: [
          { id: 'replace', label: 'Do it properly', detail: `$${usdN(big)}; clears everything you owe.` },
          { id: 'patch', label: 'Shore it up', detail: `$${usdN(patch)}; holds a season, owing stays.` },
          { id: 'defer', label: 'Defer it', detail: cozyMode(s) ? 'Free; owing goes up one.' : `Free; owing goes up by two, and ${REPAIR_BREAK_AT} owed at once breaks something ($${usdN(scaled(s, REPAIR_BREAK_USD))}).` },
        ] };
    }
  }
}

/**
 * Other ways to say the same ask (mid-game variety, docs/review/MID_GAME.md): each kind has two more titles and openings, same options and prices.
 * Which one shows follows how many asks the place has seen (answered or lapsed), so one kind never reads the same twice running. Pure; `who` is a
 * neighbor's name where the ask is about one.
 */
export const ASK_VARIANTS: Partial<Record<AskKind, ReadonlyArray<(who: string, owed: number) => [string, string]>>> = {
  ration: [
    () => ['What goes in the pot', 'How hungry the week is going to be is the family\'s to say.'],
    () => ['The larder, this Sunday', 'A hard week behind and a hard week ahead. Somebody has to decide how the table looks.'],
  ],
  repair: [
    (_w, owed) => ['A gate that will not latch', owed > 0 ? `The latch again, and the fence behind it. You have put work off before (${owed} owing), and each time it costs more.` : 'The gate drags in the mud and the latch will not catch. Small today, and not small in a hard winter.'],
    (_w, owed) => ['The stovepipe is rattling', owed > 0 ? `A bracket gone and a seam opening (${owed} owing already). It is cheaper the first time.` : 'A bracket has gone on the stovepipe and a seam is starting to open. It would be a bad thing to find out in January.'],
  ],
  preserve: [
    () => ['The rows are coming in all at once', 'Beans, squash and tomatoes ripe the same week. A day of work now, or a lot of waste.'],
    () => ['Too much from the orchard', 'The branches are bending. One day puts it by or it goes to the hogs.'],
  ],
  town_trip: [
    () => ['The truck and a list', 'The tank is full and the list is long. A day in town is a day not spent here.'],
    () => ['Market day', 'Somebody is going down to the county road with a truck. There is room for one more, if you want it.'],
  ],
  crew: [
    () => ['A crew with an open week', 'A contractor\'s crew finished early and is looking for a week of work: fences, gates, the long list.'],
    () => ['Somebody to do the heavy work', 'A crew with a truck and a trailer is making the rounds. The long list is a lot shorter with them.'],
  ],
  boundary: [
    (w) => ['A survey stake turned up', `The county man pulled a pin from the ditch, and ${w.replace(/^The /, 'the ')} say the line is not where it has always been. A survey would settle it for good.`],
    (w) => ['The fence line is in question', `${w} want to know whose rail it is. They would rather ask than argue, and they are asking.`],
  ],
  dispute: [
    (w) => ['A ditch and a grievance', `${w} say your water is running onto their side. It was running there before either of you, but they would like it dealt with.`],
    (w) => ['Stock on the wrong side of the fence', `${w} are sore about a cow, a goat and a hole in somebody's wire, and want it made right.`],
  ],
  major_repair: [
    () => ['The beam is sagging', 'Something has moved in the frame overnight. It cannot be a hinge and a prayer.'],
    () => ['A cracked flue', 'The smoke is not all going up. It is a thing to find now, not in the first deep freeze.'],
  ],
  woodpile: [
    () => ['The stack is shrinking', 'The woodshed is half empty and the nights are getting colder. A saw, a load, or a prayer for a mild week.'],
    () => ['Wood for the week', 'The kindling is gone and the splits are going fast. It is a small thing to fix now.'],
  ],
  supper: [
    (w) => ['A table with a chair for you', `${w} are putting out their good dishes on Sunday and asked you to come. They do not ask idly.`],
    (w) => ['An invitation down the road', `${w} are cooking for a crowd and said there is room for the family. It is a long walk home in the dark.`],
  ],
  lessons: [
    () => ['The children and the books', 'Nobody has opened a book in a week. The children can read, and they should be reading.'],
    () => ['A slate and a lamp', 'The children are fidgeting at the table. A week of lessons now is worth more than it looks.'],
  ],
};

/** A wording that names something needs the thing on the place (play 189: the gate that will not latch, on open ground): by title; every other one fits anywhere. */
const VARIANT_NEEDS: Readonly<Record<string, (s: GameState) => boolean>> = {
  'A gate that will not latch': s => s.perimeter.some(r => runFinished(r) && !UTILITY_LINES.includes(r.kind)),
  'Stock on the wrong side of the fence': s => (['goat', 'cow', 'steer'] as const).some(k => (s.stock[k] ?? 0) >= 1),
  'Too much from the orchard': s => s.structures.some(x => /^orchard/.test(x.kind) && isFinished(x)),
};

/** Build the ask for a kind (pure: prices read the state): the base card, in one of its wordings. */
export function buildAsk(s: GameState, kind: AskKind, week: number): WeekAsk {
  const a = buildAskBase(s, kind, week), w = weeklyOf(s), vs = ASK_VARIANTS[kind];
  if (!vs) return a;
  let h = 7; for (let i = 0; i < kind.length; i++) h = (Math.imul(h, 31) + kind.charCodeAt(i)) | 0;
  const i = ((w.answered + w.lapsed + Math.abs(h)) % (vs.length + 1)) - 1;   // -1: the original wording
  if (i < 0) return a;
  const [title, text] = vs[i](a.who ? nameOf(s, a.who) : 'The neighbors', w.owed);
  if (VARIANT_NEEDS[title] && !VARIANT_NEEDS[title](s)) return a;
  return { ...a, title, text };
}

/** Pick the week's kind: seeded, never the last two kinds when another is eligible. */
export function pickKind(s: GameState, week: number): AskKind | null {
  const w = weeklyOf(s), rnd = mulberry32(s.seed * 7919 + week * 31);
  const ok = [...ASK_KINDS, ...TIER2_KINDS].filter(k => eligible(s, k));
  if (!ok.length) return null;
  const fresh = ok.filter(k => !w.recent.slice(-3).includes(k));   // (never one of the last three kinds when another is eligible: with five kinds in season the same two came every other week)
  const pool = fresh.length ? fresh : ok;
  return pool[Math.floor(rnd() * pool.length)];
}

/** Why an option cannot be taken (cash short), or null. */
export function answerProblem(s: GameState, optionId: string): string | null {
  const a = weeklyOf(s).ask;
  if (!a) return 'There is no ask this week.';
  if (!a.options.some(o => o.id === optionId)) return 'That is not on offer.';
  const usd = optionUsd(s, a.kind, optionId);
  return usd > 0 && usd > s.money ? `You need $${usdN(usd)} for that.` : null;
}

export function optionUsd(s: GameState, kind: AskKind, id: string): number {
  if (kind === 'ration' && id === 'treat') return scaled(s, TREAT_USD);
  if (kind === 'repair') return id === 'fix' ? scaled(s, REPAIR_FIX_USD * (1 + REPAIR_OWED_STEP * weeklyOf(s).owed)) : id === 'patch' ? scaled(s, REPAIR_PATCH_USD) : 0;
  if (kind === 'preserve' && id === 'can') return scaled(s, CAN_USD);
  if (kind === 'town_trip') return id === 'errands' ? scaled(s, ERRANDS_USD) : id === 'stock_up' ? scaled(s, STOCKUP_USD) : 0;
  if (kind === 'crew') return id === 'hire' ? scaled(s, CREW_USD) : id === 'day' ? scaled(s, CREW_USD / 3) : 0;
  if (kind === 'boundary' && id === 'survey') return scaled(s, BOUNDARY_USD);
  if (kind === 'dispute' && id === 'settle') return scaled(s, DISPUTE_USD);
  if (kind === 'woodpile' && id === 'buy') return scaled(s, WOOD_USD);
  if (kind === 'supper' && id === 'host') return scaled(s, SUPPER_USD);
  if (kind === 'lessons' && id === 'books') return scaled(s, BOOKS_USD);
  if (kind === 'major_repair') return id === 'replace' ? scaled(s, MAJOR_USD) : id === 'patch' ? scaled(s, MAJOR_PATCH_USD) : 0;
  return 0;
}

/** Take an option on this week's ask. Returns the line for the log (or null when it cannot be done: read `answerProblem`). */
export function answerAsk(s: GameState, optionId: string): string | null {
  if (answerProblem(s, optionId)) return null;
  const w = weeklyOf(s), a = w.ask!;
  const usd = optionUsd(s, a.kind, optionId);
  if (usd > 0) spend(s, usd);
  let line = '';
  switch (`${a.kind}:${optionId}`) {
    case 'ration:lean': addFoodKcal(s, 'rice_bag', weekKcal(s) * LEAN_SAVES); moodAll(s, MOOD.lean); line = 'A lean week: second helpings skipped, the shelves hold a little longer.'; break;
    case 'ration:treat': moodAll(s, MOOD.treat); line = 'A big Sunday dinner. It did everyone good.'; break;
    case 'ration:keep': line = ''; break;
    case 'repair:fix': w.owed = 0; line = `The loose hardware is fixed properly ($${usdN(usd)}).`; break;
    case 'repair:patch': line = `A quick patch ($${usdN(usd)}): it holds, for now.`; break;
    case 'repair:wait': line = putOff(s, 1) ?? 'You let the repair go for another week.'; break;
    case 'major_repair:replace': w.owed = 0; line = `The big repair is done properly ($${usdN(usd)}).`; break;
    case 'major_repair:patch': line = `Shored up for the season ($${usdN(usd)}).`; break;
    case 'major_repair:defer': line = putOff(s, 2) ?? 'The big repair waits another season.'; break;
    case 'crew:hire': w.owed = 0; crewWork(s, 1); line = `The crew spent the week on the fields, fences and gear ($${usdN(usd)}).`; break;
    case 'crew:day': crewWork(s, 0.4); line = `Two laborers put in a few good days ($${usdN(usd)}).`; break;
    case 'crew:family': moodAll(s, MOOD.lean * moodScale(s)); line = 'The family took the chores on themselves, and it showed.'; break;
    case 'boundary:survey': goodwill(s, a.who, GOODWILL); line = `The survey settled the line ($${usdN(usd)}); it was fair to both sides.`; break;
    case 'boundary:press': goodwill(s, a.who, -GOODWILL); line = 'You held the line, and the neighbors will not forget how.'; break;
    case 'boundary:ignore': line = lapseAsk(s, a) ?? ''; break;
    case 'dispute:settle': goodwill(s, a.who, GOODWILL); line = `You made it right ($${usdN(usd)}) and parted on good terms.`; break;
    case 'dispute:talk': moodAll(s, -1 * moodScale(s)); line = 'A long talk over the fence: a draw, and a tired evening.'; break;
    case 'dispute:stand': goodwill(s, a.who, -GOODWILL); line = 'You stood your ground. The neighbors took it as an insult.'; break;
    case 'preserve:can': addFoodKcal(s, 'home_canned', CAN_KCAL * gainScale(s)); moodAll(s, MOOD.can); line = 'A day at the jars: the shelf is fuller.'; break;
    case 'preserve:dry': addFoodKcal(s, 'home_dry', DRY_KCAL * gainScale(s)); line = 'The surplus is drying in bundles and trays.'; break;
    case 'preserve:eat': moodAll(s, MOOD.eat); line = 'The extra picking went on the table and over the fence to a neighbor.'; break;
    case 'town_trip:errands': moodAll(s, MOOD.errands); line = 'A day in town: errands done, a coffee with someone not in the family.'; break;
    case 'town_trip:stock_up': addFoodKcal(s, 'rice_bag', STOCKUP_KCAL * gainScale(s)); moodAll(s, MOOD.stockup); line = 'Back from the cash-and-carry with the truck low on its springs.'; break;
    case 'town_trip:stay': line = ''; break;
    case 'woodpile:cut': s.stock.firewood += WOOD_CUT * gainScale(s); moodAll(s, MOOD.kidsWork); line = 'A day with the saw and the splitter: the pile along the wall is a good deal taller.'; break;
    case 'woodpile:buy': s.stock.firewood += WOOD_BUY * gainScale(s); line = `A load of split, dry wood from the woodlot ($${usdN(usd)}).`; break;
    case 'woodpile:later': line = ''; break;
    case 'supper:go': goodwill(s, a.who, GOODWILL * 0.5); moodAll(s, MOOD.supper); line = `Supper at ${possessive(theyOf(s, a.who))}: a ham, a pie, a long evening, and the whole road's news.`; break;
    case 'supper:host': goodwill(s, a.who, GOODWILL); moodAll(s, MOOD.supper - 1); line = `${nameOf(s, a.who)} came to supper ($${usdN(usd)}) and stayed late.`; break;
    case 'supper:regrets': goodwill(s, a.who, -GOODWILL * 0.25); line = `You sent regrets. ${nameOf(s, a.who)} said they understood.`; break;
    case 'lessons:books': moodAll(s, MOOD.books); line = `A box of primers and slates ($${usdN(usd)}): lessons at the kitchen table all week.`; break;
    case 'lessons:lamp': moodAll(s, MOOD.lamp); line = 'Evenings by the lamp with the old books, one page at a time.'; break;
    case 'lessons:work': s.stock.firewood += 4 * gainScale(s); moodAll(s, MOOD.kidsWork); line = 'The children worked the woodpile instead of the books. It showed in the pile, and in their faces.'; break;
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
  if (row.doUsd > s.money) return `You need $${usdN(row.doUsd)} for that.`;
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
      out.push(`The cold came with the stovepipe uncleaned: a smoky cold night, a chimney sweep called out at winter rates ($${usdN(pay)}).`);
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
      out.push(`December and the woodpile was short: a scramble for wood at winter prices ($${usdN(pay)}), ${got.toFixed(1)} ricks of it half-seasoned.`);
      break;
    }
    case 'larder': {
      const need = Math.max(0, LARDER_DAYS - daysOfFood(s)) * livingIdx(s).length * 2000;
      if (need <= 0) { w.chores[id] = { y: year, done: true }; return; }
      if (!townOpen(s)) { out.push('The larder went into winter thin and the stores are not selling. Make it last.'); break; }
      const usd = Math.round(need * STAPLE_USD_PER_KCAL * WINTER_PRICE * 3 * k), pay = Math.min(s.money, usd);
      const got = usd > 0 ? need * (pay / usd) : 0;
      s.money -= pay; addFoodKcal(s, 'rice_bag', got);
      out.push(`The larder went into December thin: a hurried run for staples at winter prices ($${usdN(pay)}).`);
      break;
    }
  }
}

/** Once a day: expire a stale ask, raise this week's, remind and settle the chores. Returns log lines. */
export function weeklyDay(s: GameState): string[] {
  const out: string[] = [];
  const w = weeklyOf(s), day = dayIndex(s.clock.t), week = Math.floor(day / WEEK_DAYS);
  if (w.ask && w.ask.week < week) { const lapsed = w.ask; w.ask = null; w.lapsed++; const l = lapseAsk(s, lapsed); if (l) out.push(l); }
  if (!w.ask && day % WEEK_DAYS === 2 && day >= 7) {
    const kind = pickKind(s, week);
    if (kind) { w.ask = buildAsk(s, kind, week); w.recent = [...w.recent, kind].slice(-4); out.push(`This week: ${w.ask.title}${/[?!.]$/.test(w.ask.title) ? '' : '.'} It waits on the Supplies tab, on the Season page.`); }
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

/** A mark on the Supplies tab while this week's ask is unanswered (it sits on the Season page, which a player rarely opens unprompted). */
export function weekAskAlert(s: GameState): { tone: 'warn'; why: string } | undefined {
  const a = s.weekly?.ask;
  return a ? { tone: 'warn', why: `This week's ask is waiting: ${a.title}. Open Supplies, then Season.` } : undefined;
}
