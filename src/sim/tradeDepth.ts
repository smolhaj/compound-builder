/**
 * Neighbors, trade and markets, depth (docs/depth/trade.md). Standard difficulty only; every entry point is quiet otherwise.
 *   Standing     a derived 0 to 100 score of how the neighbors see you (no stored field).
 *   Rumors       a neighbor passes on word that a good will go dear; sources are right or wrong, their record is kept.
 *   Specialists  a household's trade for hire: a lesson (practice at quality 1.6 for 4 hours of owed work) or a mending.
 * Price shocks themselves are in `tradeShocks.ts` (barterPrices reads them). No random draws: hash01 only. Pure.
 */
import { hash01 } from './daily';
import { familyLabel, countOf } from './words';
import { barterPrices, have, move, moneyWorks, type Good, type StockGood } from './barter';
import type { Neighbor, NeighborKind } from './encounters';
import { houseOf, owedToUs, recordFavor, weOwe } from './neighborLedger';
import { isHostile } from './neighborGrudge';
import { levelOf, practice, SKILL_NAME } from './skills';
import { errandOf } from './deliveryTrips';
import { kitOf, TOOLS } from './tools';
import { log } from './economy';
import { dayIndex, type GameState } from './state';
import type { SkillId } from './family';
import { depthOf, depthOn, shockMult, shocksDay, type Rumor, type ShockGood } from './tradeShocks';

export { depthOn };

const word = (n: Neighbor) => familyLabel(n.name).replace(/^the/, 'The');
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ─────────────────────────────────────────────────────────────────────────
// Standing
// ─────────────────────────────────────────────────────────────────────────

export const TIERS: ReadonlyArray<{ at: number; name: string }> = [{ at: 0, name: 'Strangers' }, { at: 30, name: 'Known' }, { at: 60, name: 'Trusted' }, { at: 80, name: 'Kin' }];
export interface Standing { score: number; tier: string; hostile: number }
/** How the neighbors see the family: the mean goodwill of the households at home, the favors, less each hostile house. */
export function standingOf(s: GameState): Standing {
  const homes = s.neighbors.filter(n => n.status === 'home' && n.members > 0);
  if (!homes.length) return { score: 0, tier: TIERS[0].name, hostile: 0 };
  const mean = homes.reduce((a, n) => a + n.disposition, 0) / homes.length;
  const hostile = homes.filter(n => isHostile(s, n.id)).length;
  const score = Math.round(clamp(50 + mean * 0.5 + clamp((owedToUs(s) - weOwe(s)) / 20, -15, 15) - 10 * hostile, 0, 100));
  return { score, tier: [...TIERS].reverse().find(t => score >= t.at)!.name, hostile };
}

// ─────────────────────────────────────────────────────────────────────────
// Rumors
// ─────────────────────────────────────────────────────────────────────────

/** How often a source of each kind has it right (before standing and warmth). */
export const ACCURACY: Record<NeighborKind, number> = { prepper: 0.85, widow: 0.78, old_farmer: 0.75, ranch: 0.7, young_family: 0.6, loner: 0.5 };
export const RUMOR_EVERY = 9, RUMOR_CHECK_LAG = 3, KEEP_RUMORS = 8;
const GOSSIP: readonly ShockGood[] = ['fuel', 'meds', 'canned', 'staples', 'firewood', 'seed', 'hygiene', 'ammo'];
export const GOOD_WORD: Record<ShockGood, string> = { fresh: 'fresh food', frozen: 'freezer meat', canned: 'canned food', staples: 'staples', fuel: 'fuel', firewood: 'firewood', meds: 'meds', seed: 'seed', hygiene: 'hygiene kits', ammo: 'ammunition', lumber: 'lumber' };

export function accuracyOf(s: GameState, n: Neighbor): number {
  return clamp(ACCURACY[n.kind] + (standingOf(s).score - 50) / 400 + 0.08 * clamp(n.disposition / 100, 0, 1), 0.35, 0.95);
}

/** Where an event has a good's price now. Rumors are about events, so the calendar's swings are left out: a made-up rumor cannot come true by the season. */
export function trendOf(s: GameState, good: ShockGood): 'dear' | 'cheap' | 'flat' {
  return shockMult(s, good) > 1.08 ? 'dear' : 'flat';
}

export const recordOf = (s: GameState, nid: string): { right: number; wrong: number } => s.tradeDepth?.track[nid] ?? { right: 0, wrong: 0 };

function rumorsDay(s: GameState): string[] {
  const d = depthOf(s), t = s.clock.t, day = dayIndex(t), out: string[] = [];
  for (const r of d.rumors) {
    if (r.done || t < r.check) continue;
    const trend = trendOf(s, r.good), ok = trend === r.claim;
    r.done = ok ? 'right' : 'wrong';
    const tr = (d.track[r.nid] ??= { right: 0, wrong: 0 });
    if (ok) tr.right++; else tr.wrong++;
    const n = s.neighbors.find(x => x.id === r.nid);
    out.push(`${n ? word(n) : 'Someone'} said ${GOOD_WORD[r.good]} would go ${r.claim}; ${ok ? 'it has' : 'nothing has changed'}.`);
  }
  if (d.rumors.length > KEEP_RUMORS) { const gone = d.rumors.filter(r => r.done).slice(0, d.rumors.length - KEEP_RUMORS); d.rumors = d.rumors.filter(r => !gone.includes(r)); }
  if (d.nextRumor < 0) d.nextRumor = day + 5;
  if (day < d.nextRumor) return out;
  const srcs = s.neighbors.filter(n => n.status === 'home' && n.members > 0 && n.disposition >= 0 && !isHostile(s, n.id));
  d.nextRumor = day + RUMOR_EVERY - 1 + Math.floor(hash01(`rum:${day}:gap`, s.seed) * 4);
  if (!srcs.length) return out;
  const n = srcs[Math.floor(hash01(`rum:${day}:src`, s.seed) * srcs.length)];
  const truthful = hash01(`rum:${day}:acc`, s.seed) < accuracyOf(s, n);
  const up = d.shocks.find(x => x.from > t && !d.rumors.some(r => r.id === x.id));
  let r: Rumor | null = null;
  if (up && truthful) r = { id: up.id, nid: n.id, good: up.good, claim: 'dear', said: day, check: up.from + RUMOR_CHECK_LAG };
  else if (up) {
    const flip = hash01(`rum:${day}:flip`, s.seed) < 0.5;
    const others = GOSSIP.filter(x => x !== up.good);
    const g = flip ? up.good : others[Math.floor(hash01(`rum:${day}:g`, s.seed) * others.length)];
    r = { id: `f${day}`, nid: n.id, good: g, claim: flip ? 'cheap' : 'dear', said: day, check: up.from + RUMOR_CHECK_LAG };
  } else if (!truthful) {
    const quiet = GOSSIP.filter(x => !d.shocks.some(y => y.good === x && y.until > t));   // idle talk is about a good nothing is moving
    r = { id: `f${day}`, nid: n.id, good: quiet[Math.floor(hash01(`rum:${day}:g`, s.seed) * quiet.length)], claim: 'dear', said: day, check: t + 12 };
  } else d.nextRumor = day + 4;   // a source with nothing true to say stays quiet
  if (r) { d.rumors.push(r); out.push(`${word(n)} says ${GOOD_WORD[r.good]} will go ${r.claim} soon.`); }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────
// Specialists
// ─────────────────────────────────────────────────────────────────────────

export const SERVICE_DAYS = 14, LESSON_HOURS = 4, LESSON_QUALITY = 1.6, LESSON_USD = 90, MEND_USD = 60, TEACHER_LEVEL = 5, MEND_TO = 0.85, REVIVE_TO = 0.7, REVIVE_TOLL = 0.05;
export const KNOWN_AT = 30, SERVICE_MIN_DISPOSITION = 20;
export type ServiceId = 'lesson' | 'mend';
export const TRADE_OF: Record<NeighborKind, { role: string; skill: SkillId | null; mend?: boolean }> = {
  old_farmer: { role: 'old farmer', skill: 'gardener' },
  young_family: { role: 'young family', skill: null },
  prepper: { role: 'radio operator', skill: 'radio' },
  widow: { role: 'retired nurse', skill: 'medic' },
  ranch: { role: 'rancher', skill: 'hunter' },
  loner: { role: 'mechanic', skill: 'mechanic', mend: true },
};
export const servicesOf = (n: Neighbor): ServiceId[] => { const t = TRADE_OF[n.kind]; return [...(t.skill ? ['lesson' as const] : []), ...(t.mend ? ['mend' as const] : [])]; };
export const priceOf = (id: ServiceId): number => (id === 'lesson' ? LESSON_USD : MEND_USD);

const PAY_WITH: readonly StockGood[] = ['staples', 'hygiene', 'firewood', 'fuel', 'canned'];
/** What the family could pay in goods, in dollars-equivalent. */
function goodsValue(s: GameState): number { const p = barterPrices(s); return PAY_WITH.reduce((a, g) => a + Math.floor(have(s, g)) * p[g], 0); }

const present = (s: GameState, id: string) => { const n = s.personState.find(x => x.id === id)?.needs; return !!n && n.died == null && !n.taken && !n.left; };
/** The family member a lesson would go to: the one who knows least of it (anyone 10 or older who is here). */
export function pupilFor(s: GameState, skill: SkillId): { id: string; first: string; level: number } | null {
  let best: { id: string; first: string; level: number } | null = null;
  for (const p of s.people) {
    if (p.age < 10 || !present(s, p.id)) continue;
    const level = levelOf(s, p.id, skill);
    if (!best || level < best.level) best = { id: p.id, first: p.first, level };
  }
  return best;
}

/** Why this household cannot do this service now (null: it can). */
export function serviceProblem(s: GameState, nid: string, id: ServiceId, goods: () => number = () => goodsValue(s)): string | null {
  if (!depthOn(s)) return 'Nobody offers that here.';
  const n = s.neighbors.find(x => x.id === nid);
  if (!n || n.status !== 'home' || n.members <= 0) return 'Nobody is home there.';
  if (!servicesOf(n).includes(id)) return `${word(n)} do not offer that.`;
  if (isHostile(s, nid) || n.disposition < SERVICE_MIN_DISPOSITION) return `${word(n)} do not know you well enough to be hired.`;
  if (standingOf(s).score < KNOWN_AT) return 'The neighbors do not know you well enough yet: trade and help more first.';
  const left = SERVICE_DAYS - (dayIndex(s.clock.t) - (s.tradeDepth?.svc[nid] ?? -999));
  if (left > 0) return `${word(n)} have helped you lately; try again in ${left} ${left === 1 ? 'day' : 'days'}.`;
  const price = priceOf(id), credit = s.ledger?.houses[nid]?.credit ?? 0;
  if (credit < price && !(moneyWorks(s) ? s.money >= price : goods() >= price)) return `It costs about $${price} in goods or favors; you do not have that to spare.`;
  if (id === 'lesson') {
    const sk = TRADE_OF[n.kind].skill!, pu = pupilFor(s, sk);
    if (!pu) return 'There is nobody here to teach.';
    if (pu.level >= TEACHER_LEVEL) return `${pu.first} already knows as much ${SKILL_NAME[sk].toLowerCase()} as they can teach.`;
  } else {
    const kit = kitOf(s);
    if (!kit.items.some(t => t.cond < 0.5 && t.max > 0.35) && !kit.items.some(t => TOOLS[t.kind].dull > 0 && t.cond > 0 && t.sharp < 0.6)) return 'Nothing needs mending or sharpening.';
  }
  return null;
}

/** Pay a price: favors they owe first, then cash while money works, then goods. Returns what was paid in words. */
function pay(s: GameState, nid: string, price: number): string {
  const h = houseOf(s, nid);
  if (h.credit >= price) { recordFavor(s, nid, -price); return 'favors they owed you'; }
  if (moneyWorks(s)) { s.money -= price; return `$${price}`; }
  const p = barterPrices(s), gave: string[] = [];
  let left = price;
  for (const g of PAY_WITH) {
    if (left <= 0) break;
    const q = Math.min(Math.floor(have(s, g)), Math.ceil(left / p[g]));
    if (q <= 0) continue;
    move(s, g as Good, -q); left -= q * p[g]; gave.push(countOf(q, g));
  }
  return gave.join(' and ');
}

/** Hire a specialist. Returns the message to show. */
export function hire(s: GameState, nid: string, id: ServiceId): string {
  const why = serviceProblem(s, nid, id);
  if (why) return why;
  const n = s.neighbors.find(x => x.id === nid)!, d = depthOf(s), price = priceOf(id);
  let line: string;
  if (id === 'lesson') {
    const sk = TRADE_OF[n.kind].skill!, pu = pupilFor(s, sk)!;
    practice(s, pu.id, sk, LESSON_HOURS, LESSON_QUALITY);
    errandOf(s).owed += LESSON_HOURS;
    d.tally.lessons++;
    line = `${pu.first} spent a day with ${word(n)} learning ${SKILL_NAME[sk].toLowerCase()} (${LESSON_HOURS} hours off the work).`;
  } else {
    const kit = kitOf(s);
    const worst = kit.items.filter(t => t.cond < 0.5 && t.max > 0.35).sort((a, b) => a.cond - b.cond)[0];
    let did = '';
    if (worst) {
      const was = worst.cond <= 0;
      if (was) worst.max = Math.max(0.35, worst.max - REVIVE_TOLL);
      worst.cond = Math.min(worst.max, was ? REVIVE_TO : MEND_TO);
      did = `${was ? 'brought the broken' : 'mended the worn'} ${TOOLS[worst.kind].name.toLowerCase()}`;
    }
    let edges = 0;
    for (const t of kit.items) if (TOOLS[t.kind].dull > 0 && t.cond > 0 && t.sharp < 0.6) { t.sharp = 0.9; edges++; }
    d.tally.mends++;
    line = `${word(n)} ${[did, edges ? `put an edge on ${edges} ${edges === 1 ? 'blade' : 'blades'}` : ''].filter(Boolean).join(' and ')}.`;
  }
  const paid = pay(s, nid, price);
  d.svc[nid] = dayIndex(s.clock.t);
  d.tally.paid += price;
  n.disposition = Math.min(100, n.disposition + 0.5);
  const said = `${line} Paid ${paid}.`;
  log(s, said);
  return said;
}

// ─────────────────────────────────────────────────────────────────────────
// Day step and the card
// ─────────────────────────────────────────────────────────────────────────

/** Once a day: events start shocks, rumors go round and are checked. Quiet (and no state made) off Standard. */
export function tradeDay(s: GameState): string[] {
  if (!depthOn(s)) return [];
  return [...shocksDay(s), ...rumorsDay(s)];
}

export interface CardRow { nid: string; who: string; role: string; record: string | null; can: Array<{ id: ServiceId; label: string; why: string | null }> }
export interface TradeCard {
  standing: Standing;
  moving: Array<{ good: string; pct: number; days: number; why: string; coming: boolean }>;
  rumors: Array<{ text: string; source: string; state: string }>;
  households: CardRow[];
  tally: { lessons: number; mends: number };
}
export const SERVICE_LABEL: Record<ServiceId, (n: Neighbor) => string> = {
  lesson: n => `Lesson in ${SKILL_NAME[TRADE_OF[n.kind].skill!].toLowerCase()} ($${LESSON_USD}, ${LESSON_HOURS} h)`,
  mend: () => `Mend and sharpen ($${MEND_USD})`,
};
/** Everything the card shows; null off Standard or with nobody to deal with. */
export function cardOf(s: GameState): TradeCard | null {
  if (!depthOn(s) || !s.neighbors.some(n => n.status === 'home' && n.members > 0)) return null;
  let gv: number | null = null;
  const goods = () => (gv ??= goodsValue(s));   // one barterPrices pass for the whole card
  const d = s.tradeDepth, t = s.clock.t, homes = s.neighbors.filter(n => n.status === 'home' && n.members > 0);
  const name = (id: string) => { const n = s.neighbors.find(x => x.id === id); return n ? word(n) : 'Someone'; };
  return {
    standing: standingOf(s),
    moving: (d?.shocks ?? []).filter(x => x.until > t).map(x => ({ good: GOOD_WORD[x.good], pct: Math.round((x.mult - 1) * 100), days: Math.ceil(x.until - t), why: x.why, coming: x.from > t })),
    rumors: (d?.rumors ?? []).slice(-5).reverse().map(r => ({ text: `${GOOD_WORD[r.good]} will go ${r.claim}`, source: name(r.nid), state: r.done ?? 'unchecked' })),
    households: homes.map(n => {
      const rec = recordOf(s, n.id), tot = rec.right + rec.wrong;
      return { nid: n.id, who: word(n), role: TRADE_OF[n.kind].role, record: tot ? `right ${rec.right} of ${tot}` : null, can: servicesOf(n).map(id => ({ id, label: SERVICE_LABEL[id](n), why: serviceProblem(s, n.id, id, goods) })) };
    }),
    tally: { lessons: d?.tally.lessons ?? 0, mends: d?.tally.mends ?? 0 },
  };
}
