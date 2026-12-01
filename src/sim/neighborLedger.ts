/**
 * Who owes whom (GDS 5.5: "neighbors remember who you helped, who you snubbed, whether you shared"). A small
 * per-household ledger kept beside disposition: `credit` is dollars-equivalent, positive when the household owes
 * the family. Favors come from generous trades and from helping a neighbor in a bad way; debts come from help
 * the family was given. A credit can be called in (a work party, or food when the table is thin); a debt left
 * unpaid for two months slowly cools the household (never below `DEBT_FLOOR`: a debt makes no enemies) and, if it
 * is large, the others hear of it. Both fade by half in about a year. Pure; no random draws.
 */
import { familyLabel } from './words';
import { addWork, blockedReason, isFinished } from './construction';
import { dayIndex, type GameState } from './state';

export interface HouseLedger {
  /** Dollars-equivalent the household owes the family (negative: the family owes them). */
  credit: number;
  /** Day the balance last changed sign (or left even): the age of the debt. */
  since: number;
  /** Day of the last swap and of the last favor called in (-999: never). */
  lastSwap: number;
  lastFavor: number;
  /** Day the "not forgotten" line was last said (monthly at most). */
  lastCool: number;
  /** Debt grudge (sim/neighborGrudge.ts): stage 0 cool, 1 grudge, 2 demand, 3 hostile; the day the stage began, the demand's deadline, the last theft, the last parley, the last time they rode with a raid. All optional. */
  grudge?: number;
  gAt?: number;
  gDeadline?: number;
  gTheft?: number;
  gParley?: number;
  gJoin?: number;
  /** No new grudge before this day (a successful parley). */
  gPause?: number;
}
export interface NeighborLedger {
  houses: Record<string, HouseLedger>;
  /** Raids held + lost last seen (-1: not yet read), for the relief step. */
  raids: number;
  /** Raids lost last seen. */
  lost: number;
  /** A relief party to send: the day it comes and whether the family lost. */
  relief: { day: number; lost: boolean } | null;
  /** Burned farms already answered, by neighbor id (the day). */
  answered: Record<string, number>;
  /** Day the word of mouth last went round. */
  gossipDay: number;
  /** Tallies. */
  favorsCalled: number;
  debtsRepaid: number;
  /** The head of the family last seen (the eldest living adult), and night thefts by hostile households (sim/neighborGrudge.ts). */
  head?: string;
  thefts?: number;
}

export const newLedger = (): NeighborLedger => ({ houses: {}, raids: -1, lost: 0, relief: null, answered: {}, gossipDay: -999, favorsCalled: 0, debtsRepaid: 0 });
export const ledgerOf = (s: GameState): NeighborLedger => (s.ledger ??= newLedger());
export function houseOf(s: GameState, id: string): HouseLedger {
  const L = ledgerOf(s);
  return (L.houses[id] ??= { credit: 0, since: -1, lastSwap: -999, lastFavor: -999, lastCool: -999 });
}

/** Largest balance either way, a dollars-equivalent. */
export const CREDIT_CAP = 600;
/** A balance this small counts as even. */
export const EVEN = 20;
/** Credit needed to call in a favor; the most one call is worth; days between calls. */
export const FAVOR_MIN = 60, FAVOR_MAX = 240, FAVOR_COOLDOWN = 14;
/** A debt this old (days) starts to cool the household, a point a week, down to this disposition. */
export const DEBT_DAYS = 60, DEBT_FLOOR = 10;
/** A balance this large (either way) is talked about. */
export const TALK_AT = 150;
/** Fade per day: half in about a year. */
export const FADE = 0.998;

const shortName = (s: GameState, id: string) => { const n = s.neighbors.find(x => x.id === id); return n ? familyLabel(n.name).replace(/^the/, 'The') : 'They'; };

/** Add to (or, negative, take from) a household's balance. */
export function recordFavor(s: GameState, id: string, dollars: number): void {
  if (!(Math.abs(dollars) >= 1)) return;
  const h = houseOf(s, id);
  const was = h.credit;
  h.credit = Math.max(-CREDIT_CAP, Math.min(CREDIT_CAP, h.credit + dollars));
  if (Math.abs(was) < EVEN || Math.sign(was) !== Math.sign(h.credit)) h.since = dayIndex(s.clock.t);
}

export const owedToUs = (s: GameState): number => s.neighbors.reduce((a, n) => a + (n.status === 'home' ? Math.max(0, s.ledger?.houses[n.id]?.credit ?? 0) : 0), 0);
export const weOwe = (s: GameState): number => s.neighbors.reduce((a, n) => a + (n.status === 'home' ? Math.max(0, -(s.ledger?.houses[n.id]?.credit ?? 0)) : 0), 0);

/** A short line for one household: what stands between you (null: even). */
export function balanceLine(s: GameState, id: string): string | null {
  const h = s.ledger?.houses[id];
  if (!h || Math.abs(h.credit) < EVEN) return null;
  const d = dayIndex(s.clock.t) - h.since;
  return h.credit > 0 ? `They owe you about $${Math.round(h.credit)} in favors.` : `You owe them about $${Math.round(-h.credit)}${d >= DEBT_DAYS ? `, ${d} days now` : ''}.`;
}

/** Why a favor cannot be called in from this household (null: it can). */
export function favorProblem(s: GameState, id: string): string | null {
  const n = s.neighbors.find(x => x.id === id);
  if (!n || n.status !== 'home' || n.members <= 0) return 'Nobody is home there.';
  const h = s.ledger?.houses[id];
  if (!h || h.credit < FAVOR_MIN) return 'They owe you nothing worth asking for.';
  if (n.disposition < 0) return `${shortName(s, id)} are not on speaking terms.`;
  if (dayIndex(s.clock.t) - h.lastFavor < FAVOR_COOLDOWN) return 'You called one in a short while ago; let it rest.';
  return null;
}

/** Call a favor in: a work party on the next building, or cases of canned food when the table is under a week. Returns the message to show. */
export function callInFavor(s: GameState, id: string): string | null {
  const why = favorProblem(s, id);
  if (why) return why;
  const n = s.neighbors.find(x => x.id === id)!, h = houseOf(s, id);
  const worth = Math.min(FAVOR_MAX, h.credit);
  let line: string;
  if (s.food.daysLeft < 7) {
    const cases = Math.max(1, Math.min(n.members + 1, Math.round(worth / 40)));
    s.stock.canned += cases;
    line = `${shortName(s, id)} sent ${cases} ${cases === 1 ? 'case' : 'cases'} of canned food to square a favor.`;
  } else {
    const st = s.structures.find(x => !isFinished(x) && blockedReason(s, x) === null);
    if (!st) return 'There is nothing being built for them to help with.';
    addWork(s, st, Math.round(worth / 20));
    line = `${shortName(s, id)} came over to work off a favor.`;
  }
  h.credit -= worth;
  h.lastFavor = dayIndex(s.clock.t);
  ledgerOf(s).favorsCalled++;
  return line;
}

/**
 * Daily: balances fade; an old debt cools its household a point a week (never under `DEBT_FLOOR`); once a month a
 * household that owes the family a lot warms every other one by a point, and one the family has left in debt a
 * long time cools them by one (praise stops at 60, scorn at 0).
 */
export function ledgerDay(s: GameState): string[] {
  const L = s.ledger;
  if (!L) return [];
  const out: string[] = [];
  const day = dayIndex(s.clock.t);
  for (const n of s.neighbors) {
    const h = L.houses[n.id];
    if (!h) continue;
    h.credit *= FADE;
    if (Math.abs(h.credit) < 1) h.credit = 0;
    if (n.status !== 'home' || n.members <= 0) continue;
    if (h.credit <= -EVEN && day - h.since >= DEBT_DAYS && day % 7 === 0 && n.disposition > DEBT_FLOOR) {
      n.disposition = Math.max(DEBT_FLOOR, n.disposition - 1);
      if (day - h.lastCool >= 120) { h.lastCool = day; out.push(`${shortName(s, n.id)} have not forgotten what you owe them.`); }
    }
  }
  if (day - L.gossipDay >= 30) {
    L.gossipDay = day;
    const home = s.neighbors.filter(n => n.status === 'home' && n.members > 0);
    for (const n of home) {
      const h = L.houses[n.id];
      const c = h?.credit ?? 0;
      const aged = day - (h?.since ?? day) >= DEBT_DAYS;
      const sign = c >= TALK_AT ? 1 : c <= -TALK_AT && aged ? -1 : 0;
      if (!sign) continue;
      for (const o of home) {
        if (o.id === n.id) continue;
        if (sign > 0 && o.disposition < 60) o.disposition += 1;
        if (sign < 0 && o.disposition > 0) o.disposition -= 1;
      }
    }
  }
  return out;
}
