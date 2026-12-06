/**
 * A struggling neighbor sells up (owner decision 2026-12-05, GDS 5.5 "absorbing a neighbor homestead", small scope). A household next door that is
 * in a bad way (a burned barn, a raid, sickness, a bad harvest year, alone and old, deep in your debt or you in theirs) may offer you their place.
 * ONE decision card, three answers:
 *
 *  Buy       sign for the neighbor's adjoining parcel through the land ladder (sim/land.ts, landLadder.ts, landDeals.ts): the closing wait,
 *            survey fees, tax, line upkeep and pasture all apply. The price is the going rate for the land at your rung, cut by how bad off
 *            they are (a quarter to a half) and nudged up for a buyer with cash; the favor / debt ledger with that household is settled in the
 *            price and zeroed. When the deed records the bundle comes with it: a few cases of food, sometimes a goat or two, and (a household of
 *            two or more) one grown person who asks at the gate through the usual arrival card.
 *  Decline   they sell to someone else or hold on: that household cools a point and will not offer again for a long while.
 *  Not yet   no effect; the same household may ask again in 45 days (twice at most, then they sell elsewhere).
 *
 * A card nobody answers closes by itself after `CARD_DAYS` and counts as Not yet. Pure and seeded; state is `GameState.neighborSale` (save v134).
 * No money moves except through `answerSale('buy')`, and only when the whole price and the fees are in hand.
 */
import { mulberry32 } from './rng';
import { log } from './economy';
import { familyLabel, pluralize } from './words';
import { acresOf, LAND_NAME, perAcre, shareEdge, type Parcel } from './land';
import { closingDays, closingFee, rungFactor } from './landLadder';
import { climate } from './effects';
import { houseOf } from './neighborLedger';
import { isHostile } from './neighborGrudge';
import { lifeOf } from './neighborLife';
import { householdPeople, neighborBrings, neighborSecret, trustLine, bringsLine } from './newcomers';
import { nobodyHome } from './orphans';
import { feltCardPending } from './felt/state';
import { caloriesText } from './units';
import { dayIndex, type GameState } from './state';
import type { Neighbor, Encounter } from './encounters';

export const CARD_DAYS = 3;
/** Days between offers (any household), and before the same household offers again after a decline. */
export const OFFER_GAP = 150, DECLINE_GAP = 365, NOT_YET_GAP = 45, NOT_YET_MAX = 2;
/** Chance a day that a ripe household makes the offer. */
export const OFFER_CHANCE = 1 / 40;
/** A household needs this much trouble before it will sell. */
export const DISTRESS_MIN = 2;
/** The cut off the going price per point of trouble, the floor, and the most a buyer's ready cash adds. */
export const CUT_PER_POINT = 0.12, CUT_FLOOR = 0.55, CASH_UP = 0.15, CASH_REF = 50_000;
/** The most the ledger (favors or debts) moves the price, as a share of it. */
export const LEDGER_SHARE = 0.4;
/** Standing with a household: declining cools them this much; a fair deal warms them. */
export const DECLINE_COOL = 1, SOLD_WARM = 5;
/** Days a joiner waits for a free gate before the offer lapses. */
export const JOIN_WAIT = 30;

export interface SaleBundle { canned: number; staples: number; goats: number; joiner: boolean }
export interface SaleOffer {
  nid: string; parcelId: string; price: number; fee: number; days: number;
  /** Why they are selling (plain phrases). */
  why: string[];
  /** What comes with the place. */
  bundle: SaleBundle;
  /** Clock day the card went up. */
  since: number;
  /** The ledger settled in the price (positive: they owed you; negative: you owed them). */
  settled: number;
}
export interface NeighborSale {
  /** The card on screen (the clock holds while it is up). */
  card?: SaleOffer;
  /** Day of the last offer, and per household the day before which it will not offer again. */
  last: number;
  next: Record<string, number>;
  /** Times each household was told "not yet". */
  notYet: Record<string, number>;
  /** Bundles waiting on a deed, by parcel id. */
  deals: Record<string, { nid: string; bundle: SaleBundle; settled: number }>;
  /** A joiner waiting for a free gate: neighbor id, the parcel, the day to give up. */
  joinWait: Array<{ nid: string; parcelId: string; until: number }>;
  bought: number; declined: number;
}

export const newSale = (): NeighborSale => ({ last: -999, next: {}, notYet: {}, deals: {}, joinWait: [], bought: 0, declined: 0 });
export const saleOf = (s: GameState): NeighborSale => (s.neighborSale ??= newSale());
export const salePending = (s: Pick<GameState, 'neighborSale'>): boolean => !!s.neighborSale?.card;

const cap = (x: string) => (x ? x[0].toUpperCase() + x.slice(1) : x);
const who = (n: Neighbor) => cap(familyLabel(n.name));

/** What is wrong at this household, in plain phrases (empty: nothing). Read-only: it never creates a life. */
export function troubles(s: GameState, n: Neighbor): string[] {
  const out: string[] = [];
  const day = dayIndex(s.clock.t), life = s.locals?.lives[n.id];
  const pts: Array<[number, string]> = [];
  if (life?.farm === 'burned') pts.push([2, 'the barn and house burned']);
  if (life?.raidedDay != null && day - life.raidedDay < 200) pts.push([1, 'raiders went through the place']);
  if (life?.sick && life.sick.until > day) pts.push([1, 'sickness in the house']);
  const c = s.ledger?.houses[n.id]?.credit ?? 0;
  if (c >= 100) pts.push([1, 'deep in your debt']);
  else if (c <= -100) pts.push([1, 'owed money they cannot collect from anyone else']);
  if (s.disaster.kind && s.clock.t >= s.disaster.hitAt && climate(s).grow <= 0.7) pts.push([1, 'a poor harvest year']);
  if (n.members <= 1 && (life?.head ?? 0) >= 70) pts.push([1, 'too old to work the place alone']);
  for (const [p, t] of pts) for (let i = 0; i < p; i++) out.push(i === 0 ? t : '');
  return out;
}
/** Trouble points and the phrases that earned them. */
export function distressOf(s: GameState, n: Neighbor): { score: number; why: string[] } {
  const t = troubles(s, n);
  return { score: t.length, why: t.filter(Boolean) };
}

/** The household's parcel the family could buy now: next to land already yours, not under contract. Null if none. */
export function sellable(s: GameState, n: Neighbor): Parcel | null {
  const mine = [s.site.home, ...s.land.parcels.filter(p => p.owner === 'you').map(p => p.rect)];
  const cands = s.land.parcels.filter(p => p.owner === n.id && p.closes == null && mine.some(r => shareEdge(r, p.rect)));
  return cands.sort((a, b) => a.rect.x0 - b.rect.x0 || a.rect.z0 - b.rect.z0 || (a.id < b.id ? -1 : 1))[0] ?? null;
}

/** The ledger share of the price, signed (positive lowers the price). */
const settleOf = (s: GameState, n: Neighbor, base: number): number => {
  const c = s.ledger?.houses[n.id]?.credit ?? 0;
  return Math.round(Math.max(-LEDGER_SHARE * base, Math.min(LEDGER_SHARE * base, c)));
};

/** The price of the place today. Pure; shown on the card and charged on Buy. */
export function salePrice(s: GameState, n: Neighbor, p: Parcel): { price: number; fee: number; settled: number } {
  const d = distressOf(s, n).score;
  const base = acresOf(p.rect) * perAcre(s, p) * rungFactor(s);
  const cut = Math.max(CUT_FLOOR, 1 - CUT_PER_POINT * d);
  const cash = 1 + CASH_UP * Math.min(1, Math.max(0, s.money) / CASH_REF);
  const raw = base * cut * cash;
  const settled = settleOf(s, n, raw);
  const price = Math.max(500, Math.round((raw - settled) / 50) * 50);
  return { price, fee: closingFee(price), settled };
}

/** What comes with the place, drawn once from the seed. */
export function bundleFor(s: GameState, n: Neighbor, p: Parcel): SaleBundle {
  const r = mulberry32(s.seed * 7907 + hash(p.id) + hash(n.id));
  const standing = s.locals?.lives[n.id]?.farm !== 'burned';
  return {
    canned: standing ? 3 + Math.floor(r() * 4) : 1,
    staples: standing ? 1 : 0,
    goats: standing && (p.kind === 'grazing' || p.kind === 'hay') ? Math.floor(r() * 4) : 0,
    joiner: n.members >= 2 && n.status === 'home',
  };
}
const hash = (id: string): number => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };

/** Why the family cannot sign for this place now (null: it can). */
export function saleProblem(s: GameState, n: Neighbor, p: Parcel): string | null {
  if (p.owner !== n.id) return 'that land has changed hands';
  if (p.closes != null) return 'under contract: the county is recording the deed';
  const mine = [s.site.home, ...s.land.parcels.filter(q => q.owner === 'you').map(q => q.rect)];
  if (!mine.some(r => shareEdge(r, p.rect))) return 'buy the land between first';
  if (s.disaster.kind && s.clock.t >= s.disaster.hitAt && s.disaster.tracks.banks < 0.5) return 'nobody sells land for cash now';
  if (s.fin.debt?.lien && s.disaster.tracks.banks >= 0.5) return 'there\'s a judgment lien on your land';
  const q = salePrice(s, n, p);
  if (s.money < q.price + q.fee) return 'not enough money';
  return null;
}

const calm = (s: GameState): boolean => !s.gate.pending && !s.gate.incoming && !s.gate.card && !s.gate.aftermath && !(s.ending && !s.ending.continued) && !nobodyHome(s) && !feltCardPending(s);

/** Is this household ready to offer (trouble, willing, a parcel to sell, not cooling off)? */
export function ripe(s: GameState, n: Neighbor): { p: Parcel; why: string[] } | null {
  if (n.status !== 'home' || n.members <= 0 || n.disposition < -20 || isHostile(s, n.id)) return null;
  if (dayIndex(s.clock.t) < (s.neighborSale?.next[n.id] ?? -999)) return null;
  const d = distressOf(s, n);
  if (d.score < DISTRESS_MIN) return null;
  const p = sellable(s, n);
  return p ? { p, why: d.why } : null;
}

/** The text of the card's lead (one paragraph). */
export function offerText(s: GameState, o: SaleOffer): string {
  const n = s.neighbors.find(x => x.id === o.nid), p = s.land.parcels.find(x => x.id === o.parcelId);
  if (!n || !p) return 'The offer is gone.';
  const why = o.why.length > 1 ? `${o.why.slice(0, -1).join(', ')} and ${o.why[o.why.length - 1]}` : o.why[0] ?? 'hard times';
  const b = o.bundle, bits: string[] = [];
  if (b.canned) bits.push(pluralize(b.canned, 'case') + ' of canned food');
  if (b.staples) bits.push('a sack of staples');
  if (b.goats) bits.push(pluralize(b.goats, 'goat'));
  if (b.joiner) bits.push('one grown person who would like to stay on with you');
  return `${who(n)} are selling up: ${why}. They offer ${p.name} (${pluralize(acresOf(p.rect), 'acre')} of ${LAND_NAME[p.kind]}) next to your land for $${o.price.toLocaleString('en-US')}, `
    + `plus $${o.fee.toLocaleString('en-US')} for the survey and recording; the county records the deed in ${pluralize(o.days, 'day')}. `
    + (o.settled > 0 ? `That already takes off the $${o.settled.toLocaleString('en-US')} they owe you. ` : o.settled < 0 ? `That already includes the $${(-o.settled).toLocaleString('en-US')} you owe them. ` : '')
    + (bits.length ? `With the deed come ${bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits[0]}.` : '');
}

/** Close the card (the clock is released). */
export function closeSale(s: GameState): void { if (s.neighborSale) delete s.neighborSale.card; }

/** The answer to the card. Returns a reason it could not be taken (null: done). */
export function answerSale(s: GameState, how: 'buy' | 'decline' | 'later'): string | null {
  const N = s.neighborSale, o = N?.card;
  if (!N || !o) return 'nothing to answer';
  const n = s.neighbors.find(x => x.id === o.nid), p = s.land.parcels.find(x => x.id === o.parcelId);
  const day = dayIndex(s.clock.t);
  if (!n || !p) { delete N.card; return null; }
  if (how === 'buy') {
    const why = saleProblem(s, n, p);
    if (why) return why;
    const q = salePrice(s, n, p), days = closingDays(s);
    s.money -= q.price + q.fee;
    p.forSale = false; p.paid = q.price; p.fee = q.fee; p.closes = day + days;
    N.deals[p.id] = { nid: n.id, bundle: o.bundle, settled: q.settled };
    // the ledger is settled in the price
    const h = houseOf(s, n.id); h.credit = 0; h.since = day;
    n.disposition = Math.min(100, n.disposition + SOLD_WARM);
    N.bought++; N.next[n.id] = day + DECLINE_GAP; delete N.card;
    lifeOf(s, n).history.push({ day, text: 'Sold their place to the family.', known: true, how: 'seen' });
    log(s, `Signed for ${p.name} with ${familyLabel(n.name)}: $${q.price.toLocaleString('en-US')} plus $${q.fee.toLocaleString('en-US')} survey and recording. The county records the deed in ${pluralize(days, 'day')}.`);
    return null;
  }
  if (how === 'decline') {
    n.disposition = Math.max(-100, n.disposition - DECLINE_COOL);
    N.declined++; N.next[n.id] = day + DECLINE_GAP; delete N.card;
    log(s, `You told ${familyLabel(n.name)} no. They will look for another buyer.`);
    return null;
  }
  // not yet
  const k = (N.notYet[n.id] = (N.notYet[n.id] ?? 0) + 1);
  N.next[n.id] = day + (k >= NOT_YET_MAX ? DECLINE_GAP : NOT_YET_GAP);
  delete N.card;
  return null;
}

/** Make the joiner's gate card (one grown person from the sold place), or false when the gate is busy. */
function raiseJoiner(s: GameState, n: Neighbor, parcel: Parcel): boolean {
  if (s.gate.pending || n.members <= 0 || nobodyHome(s)) return false;
  const day = dayIndex(s.clock.t);
  const r = mulberry32(s.seed * 5059 + hash(n.id) + day);
  const two = householdPeople(s, n, Math.min(2, n.members), mulberry32(s.seed * 1913 + hash(n.id)), i => `ps_${n.id}_sale_${i}`);
  const people = [two[two.length - 1]];
  const carried = neighborBrings(n, r);
  const brings = { canned: 1, ...carried.brings };
  const e: Encounter = {
    id: `e${s.nextId++}`, kind: 'arrival', day, title: `${people[0].first} of ${familyLabel(n.name)} at the gate`,
    dossier: [
      `${cap(familyLabel(n.name))} sold ${parcel.name} to you. ${people[0].first} would rather work for the family than for a stranger.`,
      `${people[0].first}, ${people[0].age}. Good at: ${n.skill}.`, trustLine(n),
      `They carry: ${bringsLine(brings, carried.extras)}.`, `1 more to feed: about ${caloriesText(2200)} a day.`,
    ],
    size: 1, armed: false, strength: 0, people, brings, extras: carried.extras, arche: 'neighbor', neighbor: n.id,
    secret: neighborSecret(n.disposition, mulberry32(s.seed * 3169 + hash(n.id) + 1)),
    stances: ['take_in', 'trial', 'turn_away'],
  };
  s.gate.pending = e;
  n.members = Math.max(1, n.members - 1);
  log(s, `${e.title}.`);
  return true;
}

/** The deed on a bought-out place is recorded (called by landDeals.landClosingDay): the bundle comes with it. */
export function onDeed(s: GameState, p: Parcel): void {
  const N = s.neighborSale, deal = N?.deals[p.id];
  if (!N || !deal) return;
  delete N.deals[p.id];
  const n = s.neighbors.find(x => x.id === deal.nid);
  const b = deal.bundle, parts: string[] = [];
  if (b.canned) { s.stock.canned += b.canned; parts.push(pluralize(b.canned, 'case') + ' of canned food'); }
  if (b.staples) { s.stock.staples += b.staples; parts.push('a sack of staples'); }
  if (b.goats) { s.stock.goat = (s.stock.goat ?? 0) + b.goats; parts.push(pluralize(b.goats, 'goat')); }
  if (parts.length) log(s, `With the deed on ${p.name} came ${parts.join(', ')}.`);
  if (b.joiner && n && !raiseJoiner(s, n, p)) N.joinWait.push({ nid: n.id, parcelId: p.id, until: dayIndex(s.clock.t) + JOIN_WAIT });
}

/** The deal fell through (the county is gone): drop the bundle. */
export function onFallThrough(s: GameState, p: Parcel): void { if (s.neighborSale) delete s.neighborSale.deals[p.id]; }

/** Once a day: time out a stale card, retry a waiting joiner, or raise the next offer. Returns log lines (none today). */
export function neighborSaleDay(s: GameState): string[] {
  const N = s.neighborSale;
  const day = dayIndex(s.clock.t);
  if (N?.card) {
    if (s.clock.t - N.card.since >= CARD_DAYS) answerSale(s, 'later');
    return [];
  }
  if (N?.joinWait.length) {
    N.joinWait = N.joinWait.filter(w => {
      if (day > w.until) return false;
      const n = s.neighbors.find(x => x.id === w.nid), p = s.land.parcels.find(x => x.id === w.parcelId);
      return !(n && p && raiseJoiner(s, n, p));
    });
  }
  if (day < 40 || day - (N?.last ?? -999) < OFFER_GAP || !calm(s)) return [];
  if (s.disaster.kind && s.clock.t >= s.disaster.warnAt && s.clock.t < s.disaster.hitAt) return [];
  if (s.disaster.phase === 'impact') return [];
  if (s.disaster.kind && s.clock.t >= s.disaster.hitAt && s.disaster.tracks.banks < 0.5) return [];
  const r = mulberry32(s.seed * 6203 + day * 31);
  if (r() > OFFER_CHANCE) return [];
  const homes = s.neighbors.filter(n => ripe(s, n));
  if (!homes.length) return [];
  const n = homes[Math.floor(r() * homes.length)], hit = ripe(s, n)!;
  const q = salePrice(s, n, hit.p);
  if (s.money < q.price + q.fee) return [];
  const M = saleOf(s);
  M.last = day;
  M.card = { nid: n.id, parcelId: hit.p.id, price: q.price, fee: q.fee, days: closingDays(s), why: hit.why, bundle: bundleFor(s, n, hit.p), since: s.clock.t, settled: q.settled };
  return [];
}
