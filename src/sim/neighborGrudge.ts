/**
 * A debt that turns bitter (owner decision 2026-11-30, docs/design/trade_neighbors.md open question 1). A LARGE debt left unpaid for a LONG time
 * can turn a named household hostile, but never at once, and always with a way out:
 *
 *   cool (0)    the usual: an old debt cools a household a point a week (sim/neighborLedger.ts), never to enmity.
 *   grudge (1)  the debt is `GRUDGE_DEBT` or more and `GRUDGE_DAYS` old: a warning line and a Board line. Nothing else changes.
 *   demand (2)  `WARN_DAYS` later they ask for it, with `DEMAND_DAYS` to pay. Repay (goods) or parley (talk it down) puts it back to 1 or 0.
 *   hostile (3) the deadline passed: disposition drops to `HOSTILE_DISP`, they stop swapping and sending relief, and now and then a night
 *               theft takes goods or a goat or sheep from the place, worth at most `THEFT_MAX` and always taken out of the debt (so it ends). The
 *               watch may see them off. A hostile household may ride with a raiding crew (`grudgeCrewHands`). Paying most of the debt, or a
 *               successful parley, makes peace (disposition back to 0).
 *
 * Succession (`successionDay`): when the head of the family (the eldest living adult) dies, every favor and debt halves; old grievances pass
 * down smaller. No peacetime swap day (the owner said no). A standing, powered arcology keeps the thieves out (`domeImmune`). Pure, seeded.
 */
import { familyLabel, countOf } from './words';
import { mulberry32 } from './rng';
import { barterPrices, have, move, type Good, type StockGood } from './barter';
import type { Neighbor } from './encounters';
import { domeImmune } from './domeShelter';
import { houseOf, recordFavor, type HouseLedger } from './neighborLedger';
import { dayIndex, type GameState } from './state';

export const GRUDGE_DEBT = 250, GRUDGE_DAYS = 120, WARN_DAYS = 14, DEMAND_DAYS = 21, HOSTILE_DISP = -25;
export const THEFT_GAP = 14, THEFT_CHANCE = 0.1, THEFT_MAX = 120, LIVESTOCK_USD = 120;
export const PARLEY_GAP = 7;
/** A successful parley wipes the slate for this long (no new grudge starts) and takes this share off the debt. */
export const PARLEY_PAUSE = 150, PARLEY_TRIM = 0.25;
/** "Oct 14" for a sim day (a calendar date, not a day number). */
export const dateOf = (s: GameState, day: number): string => new Date(Date.UTC(s.clock.startYear, 0, ((s.clock.startDoy - 1 + day) % 365) + 1)).toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** The share of a debt that must be paid down (of the grudge line) before a hostile household makes peace. */
export const PEACE_AT = GRUDGE_DEBT / 2;

export type GrudgeStage = 'cool' | 'grudge' | 'demand' | 'hostile';
const STAGES: GrudgeStage[] = ['cool', 'grudge', 'demand', 'hostile'];
export const stageOf = (s: GameState, id: string): GrudgeStage => STAGES[s.ledger?.houses[id]?.grudge ?? 0] ?? 'cool';
export const isHostile = (s: GameState, id: string): boolean => (s.ledger?.houses[id]?.grudge ?? 0) >= 3;
const word = (s: GameState, id: string) => { const n = s.neighbors.find(x => x.id === id); return n ? familyLabel(n.name).replace(/^the/, 'The') : 'They'; };
const postHit = (s: GameState) => !!s.disaster.kind && s.clock.t >= s.disaster.hitAt;
const owes = (h: HouseLedger | undefined) => (h ? Math.max(0, -h.credit) : 0);

/** Does this household's debt meet the line (large and old)? */
function ripe(s: GameState, h: HouseLedger | undefined): boolean {
  const day = dayIndex(s.clock.t);
  return !!h && owes(h) >= GRUDGE_DEBT && day - h.since >= GRUDGE_DAYS && day >= (h.gPause ?? -999);
}

/** A line for the Neighbors panel and the Board (null: nothing to say). */
export function grudgeLine(s: GameState, id: string): string | null {
  const h = s.ledger?.houses[id];
  const st = h?.grudge ?? 0;
  if (!h || st <= 0) return null;
  const who = word(s, id);
  if (st === 1) return `${who} keep bringing up the $${Math.round(owes(h))} you owe them. Settle it, or talk to them, before it festers.`;
  if (st === 2) return `${who} want their $${Math.round(owes(h))} by ${dateOf(s, h.gDeadline ?? 0)}. Repay in goods, or parley.`;
  return `${who} hold a grudge over $${Math.round(owes(h))}. They will not deal, and things go missing. Repay, or parley.`;
}

/** Why the family cannot parley with this household now (null: it can). */
export function parleyProblem(s: GameState, id: string): string | null {
  const n = s.neighbors.find(x => x.id === id);
  if (!n || n.status !== 'home' || n.members <= 0) return 'Nobody is home there.';
  const h = s.ledger?.houses[id];
  if (!h) return 'There is no grudge to talk down.';
  const left = PARLEY_GAP - (dayIndex(s.clock.t) - (h.gParley ?? -999));
  if (left > 0 && h.gParley !== undefined) return `You talked with ${word(s, id)} a short while ago; give it ${left} ${left === 1 ? 'day' : 'days'}.`;
  if ((h.grudge ?? 0) < 1) return 'There is no grudge to talk down.';
  return null;
}

/** The best negotiator among the living adults (0 to 10). */
const talker = (s: GameState): number => Math.max(0, ...s.people.filter((p, i) => !p.kid && s.personState[i]?.needs.died == null).map(p => p.skills.negotiator ?? 0));

/** Parley: go over and talk it down. A good talker, and a household that does not hate you yet, make it likely. Success: a month more and the grudge drops to a warning; failure: nothing lost but a week. Returns the message. */
export function parley(s: GameState, id: string): string {
  const why = parleyProblem(s, id);
  if (why) return why;
  const n = s.neighbors.find(x => x.id === id)!, h = houseOf(s, id), day = dayIndex(s.clock.t);
  h.gParley = day;
  const hostile = (h.grudge ?? 0) >= 3;
  const chance = Math.min(0.9, (0.4 + 0.05 * talker(s) + Math.max(0, n.disposition) / 400) * (hostile ? 0.7 : 1));
  const u = mulberry32(s.seed * 5381 + day * 37 + id.length * 11 + Math.round(owes(h)))();
  if (u < chance) {
    h.credit *= 1 - PARLEY_TRIM; h.grudge = 0; h.gPause = day + PARLEY_PAUSE;
    if (hostile && n.disposition < 0) n.disposition = 0;
    return `${word(s, id)} heard you out. They took a quarter off, and will let the remaining $${Math.round(owes(h))} lie for five months.`;
  }
  return `${word(s, id)} would not be talked round. Pay what you can, or try again in a week.`;
}

const PRICE_KEYS: readonly StockGood[] = ['canned', 'fuel', 'firewood', 'staples'];
const LIVESTOCK = ['goat', 'sheep'] as const;

/** What a night's theft takes: a goat or sheep, or goods worth at most `THEFT_MAX`, never more than the debt. Returns the line and the value (0: nothing worth taking). */
function takeThing(s: GameState, h: HouseLedger, pickAnimal: boolean): { text: string; value: number } {
  const cap = Math.min(THEFT_MAX, owes(h));
  const stock = s.stock as unknown as Record<string, number>;
  if (pickAnimal && cap >= 60) for (const a of LIVESTOCK) if ((stock[a] ?? 0) >= 1) { stock[a] -= 1; return { text: `a ${a}`, value: LIVESTOCK_USD }; }
  const p = barterPrices(s);
  for (const g of PRICE_KEYS) {
    const q = Math.min(Math.floor(have(s, g)), Math.max(1, Math.floor(cap / Math.max(1, p[g]))));
    if (q <= 0) continue;
    move(s, g as Good, -q);
    return { text: countOf(q, g === 'canned' ? 'cases of canned food' : g === 'fuel' ? 'cans of fuel' : g === 'firewood' ? 'face cords of firewood' : 'sacks of staples'), value: q * p[g] };
  }
  return { text: '', value: 0 };
}

/**
 * Daily: step each household's grudge and, for hostile ones, roll a night theft. `detect` (0 to 100) is the watch's detection (lazy: only asked on
 * a theft day). Returns log lines.
 */
export function grudgeDay(s: GameState, detect: () => number = () => 0): string[] {
  const L = s.ledger;
  if (!L || !postHit(s)) return [];
  const out: string[] = [];
  const day = dayIndex(s.clock.t);
  for (const n of s.neighbors) {
    const h = L.houses[n.id];
    if (!h) continue;
    const st = h.grudge ?? 0;
    const home = n.status === 'home' && n.members > 0;
    if (!home) { if (st) h.grudge = 0; continue; }
    const who = word(s, n.id);
    if (st === 0) {
      if (ripe(s, h)) { h.grudge = 1; h.gAt = day; out.push(`${who} have started to say what you owe them. $${Math.round(owes(h))} and counting. Settle it, or talk to them, before it festers.`); }
    } else if (st === 1) {
      if (owes(h) < GRUDGE_DEBT) { h.grudge = 0; out.push(`${who} let the matter of the debt drop.`); }
      else if (day - (h.gAt ?? day) >= WARN_DAYS) { h.grudge = 2; h.gDeadline = day + DEMAND_DAYS; out.push(`${who} came to the gate: they want the $${Math.round(owes(h))} by ${dateOf(s, h.gDeadline)}. Repay in goods, or parley.`); }
    } else if (st === 2) {
      if (owes(h) < GRUDGE_DEBT) { h.grudge = 0; out.push(`${who} are satisfied with what you paid.`); }
      else if (day >= (h.gDeadline ?? day)) {
        h.grudge = 3; h.gTheft = day;
        if (n.disposition > HOSTILE_DISP) n.disposition = HOSTILE_DISP;
        out.push(`${who} have given up waiting on the $${Math.round(owes(h))}. They will not deal with you now, and they will not come when you are in trouble.`);
      }
    } else {
      if (owes(h) < PEACE_AT) { h.grudge = 0; if (n.disposition < 0) n.disposition = 0; out.push(`${who} call it square. The bad blood is gone.`); continue; }
      if (day - (h.gTheft ?? -999) < THEFT_GAP) continue;
      const r = mulberry32(s.seed * 7919 + day * 31 + n.id.length * 101 + n.members);
      if (r() >= THEFT_CHANCE) continue;
      h.gTheft = day;
      if (domeImmune(s, 'raid')) continue;   // nobody gets in under a standing, powered arcology: they stay out
      if (r() < Math.max(0.05, Math.min(0.85, detect() / 100 * 0.8))) {
        out.push(`The dogs and the watch turned somebody off the place in the night. You think it was one of ${who}.`);
        continue;
      }
      const t = takeThing(s, h, r() < 0.5);
      if (t.value <= 0) continue;
      recordFavor(s, n.id, t.value);   // taken out of what the family owes
      L.thefts = (L.thefts ?? 0) + 1;
      out.push(`In the night somebody took ${t.text} from the place. The tracks lead toward ${who}. They have helped themselves to what they say you owe.`);
    }
  }
  return out;
}

/** Hostile households, for a raid to draw from (home, with someone able). */
export const hostileHouses = (s: GameState): Neighbor[] => s.neighbors.filter(n => n.status === 'home' && n.members >= 2 && isHostile(s, n.id));

/**
 * A hostile household may ride with a raiding crew: one or two more hands and a face the family knows. Returns the neighbor id and the hands added (null: none).
 * Seeded by the raid day; at most once a month per household.
 */
export function grudgeCrewHands(s: GameState, day: number): { id: string; hands: number; line: string } | null {
  const L = s.ledger;
  if (!L) return null;
  const r = mulberry32(s.seed * 6113 + day * 17 + 3);
  const who = hostileHouses(s).filter(n => day - (L.houses[n.id]?.gJoin ?? -999) >= 30);
  if (!who.length || r() >= 0.3) return null;
  const n = who[Math.floor(r() * who.length)];
  const hands = n.members >= 3 ? 2 : 1;
  houseOf(s, n.id).gJoin = day;
  return { id: n.id, hands, line: `Among them, ${hands} ${hands === 1 ? 'man' : 'men'} you know: ${word(s, n.id)}, still sore over the $${Math.round(owes(L.houses[n.id]))} you owe them.` };
}

/** The head of the family: the eldest living adult. */
export function headOf(s: GameState): string | null {
  let best: { id: string; age: number } | null = null;
  s.people.forEach((p, i) => { if (!p.kid && s.personState[i]?.needs.died == null && (!best || p.age > best.age)) best = { id: p.id, age: p.age }; });
  return (best as { id: string } | null)?.id ?? null;
}

/** Daily: when the head of the family has died, every favor and debt halves (old accounts pass down smaller). Returns log lines. */
export function successionDay(s: GameState): string[] {
  const L = s.ledger;
  if (!L) return [];
  const now = headOf(s);
  if (!now) return [];
  if (!L.head) { L.head = now; return []; }
  if (L.head === now) return [];
  const prev = s.people.findIndex(p => p.id === L.head);
  const gone = prev < 0 || s.personState[prev]?.needs.died != null;
  L.head = now;
  if (!gone) return [];
  let any = false;
  const day = dayIndex(s.clock.t);
  for (const [id, h] of Object.entries(L.houses)) {
    if (Math.abs(h.credit) >= 1) any = true;
    h.credit *= 0.5; if (Math.abs(h.credit) < 1) h.credit = 0;
    // a grievance passes down a step milder, with fresh warning time (a hostile household is a demand again)
    const st = h.grudge ?? 0;
    if (st > 0) {
      h.grudge = st - 1; h.gAt = day; h.gDeadline = day + DEMAND_DAYS;
      const n = s.neighbors.find(x => x.id === id);
      if (st === 3 && n && n.disposition < 0) n.disposition = 0;
    }
  }
  return any ? ['With the head of the family gone, the old favors and debts are not what they were: every account with the neighbors is cut in half, and old grudges ease.'] : [];
}
