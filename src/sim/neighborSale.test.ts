import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { step } from './engine';
import { checkState, hashState } from './soak/invariants';
import { LONG_TEST_MS } from '../testTime';
import { closeAllNow } from './landLadder';
import { landClosingDay } from './landDeals';
import { shareEdge } from './land';
import { recordFavor, houseOf } from './neighborLedger';
import { answerSale, bundleFor, distressOf, neighborSaleDay, ripe, saleOf, salePrice, saleProblem, sellable, CARD_DAYS, OFFER_GAP } from './neighborSale';
import { lifeOf } from './neighborLife';
import { feltCardPending } from './felt/state';

/** A game where the owner of the west forty is in trouble. */
function setup(seed = 5) {
  const g = newGame(seed); g.money = 400_000; g.clock.t += 100;
  const p = g.land.parcels.find(q => q.name === 'the west forty')!;
  const n = g.neighbors.find(x => x.id === p.owner)!;
  n.status = 'home'; n.members = 3; n.disposition = 10;
  const l = lifeOf(g, n); l.farm = 'burned'; l.burnedDay = dayIndex(g.clock.t) - 5;
  return { g, p, n };
}
const offer = (g: GameState) => { for (let i = 0; i < 4000 && !g.neighborSale?.card; i++) { g.clock.t += 1; neighborSaleDay(g); } return g.neighborSale?.card; };

describe('a struggling neighbor sells up', () => {
  it('a burned-out household next door is ripe; a content one is not', () => {
    const { g, p, n } = setup();
    expect(distressOf(g, n).score).toBeGreaterThanOrEqual(2);
    expect(sellable(g, n)?.id).toBe(p.id);
    expect(ripe(g, n)).not.toBeNull();
    const calmOne = g.neighbors.find(x => x.id !== n.id)!;
    expect(ripe(g, calmOne)).toBeNull();
  });
  it('raises one card, holds the clock, and a stale card closes as Not yet', () => {
    const { g } = setup();
    const o = offer(g)!;
    expect(o).toBeTruthy();
    expect(feltCardPending(g)).toBe(true);
    const nid = o.nid;
    neighborSaleDay(g); expect(g.neighborSale!.card).toBeTruthy();
    g.clock.t += CARD_DAYS + 1; neighborSaleDay(g);
    expect(g.neighborSale!.card).toBeUndefined();
    expect(feltCardPending(g)).toBe(false);
    expect(g.neighborSale!.notYet[nid]).toBe(1);
    // the same household does not offer again at once, and no other offer inside the gap
    const last = g.neighborSale!.last;
    for (let i = 0; i < OFFER_GAP - 10; i++) { g.clock.t = last + i; neighborSaleDay(g); expect(g.neighborSale!.card).toBeUndefined(); }
  });
  it('Buy signs through the land ladder, settles the ledger, and the bundle comes at the deed', () => {
    const { g, p, n } = setup();
    recordFavor(g, n.id, 200);
    const o = offer(g)!;
    expect(o.settled).toBeGreaterThan(0);
    const m = g.money, goats0 = g.stock.goat ?? 0, canned0 = g.stock.canned;
    expect(answerSale(g, 'buy')).toBeNull();
    expect(g.money).toBe(m - o.price - o.fee);
    expect(p.closes).toBeGreaterThan(dayIndex(g.clock.t) - 1);
    expect(p.owner).toBe(n.id);
    expect(houseOf(g, n.id).credit).toBe(0);
    expect(g.neighborSale!.card).toBeUndefined();
    g.clock.t = p.closes! + 1; g.gate.pending = null; landClosingDay(g);
    expect(p.owner).toBe('you');
    expect(g.stock.canned).toBe(canned0 + o.bundle.canned);
    expect(g.stock.goat ?? 0).toBe(goats0 + o.bundle.goats);
    if (o.bundle.joiner) expect((g.gate.pending as { kind: string } | null)?.kind).toBe('arrival');
  });
  it('the price is cut by trouble, never below the floor, and never takes cash the family lacks', () => {
    const { g, p, n } = setup();
    const q = salePrice(g, n, p);
    const l = lifeOf(g, n); l.farm = 'standing'; l.raidedDay = undefined;
    expect(salePrice(g, n, p).price).toBeGreaterThanOrEqual(q.price);
    g.money = q.price;           // cannot also pay the fee
    expect(saleProblem(g, n, p)).toBe('not enough money');
    g.neighborSale = undefined;
  });
  it('declining cools them a point and shuts the door for a year; Not yet is free twice', () => {
    const { g, n } = setup();
    offer(g); const d0 = n.disposition;
    expect(answerSale(g, 'decline')).toBeNull();
    expect(n.disposition).toBe(d0 - 1);
    expect(saleOf(g).next[n.id]).toBeGreaterThan(dayIndex(g.clock.t) + 300);
    const h = setup(6);
    offer(h.g); const dn = h.n.disposition;
    answerSale(h.g, 'later');
    expect(h.n.disposition).toBe(dn);
  });
  it('a failed deal drops the bundle and refunds', () => {
    const { g, p } = setup();
    offer(g); const m = g.money;
    answerSale(g, 'buy');
    g.disaster.tracks.banks = 0; landClosingDay(g);
    expect(g.money).toBe(m);
    expect(g.neighborSale!.deals[p.id]).toBeUndefined();
  });
  it('bundleFor is deterministic', () => {
    const { g, p, n } = setup();
    expect(bundleFor(g, n, p)).toEqual(bundleFor(g, n, p));
  });
  it('property: over seeds and cash levels no offer or sale leaves negative cash or an overlapping parcel', () => {
    let bought = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = newGame(seed); g.money = 100_000 + (seed * 7919) % 300_000; g.clock.t += 60;
      for (const n of g.neighbors) { const l = lifeOf(g, n); l.farm = 'burned'; l.raidedDay = dayIndex(g.clock.t) - 3; recordFavor(g, n.id, ((seed * 131) % 400) - 200); }
      for (let i = 0; i < 3000; i++) {
        g.clock.t += 1; neighborSaleDay(g);
        const c = g.neighborSale?.card;
        if (c) { answerSale(g, (i + seed) % 3 === 0 ? 'buy' : (i + seed) % 3 === 1 ? 'later' : 'decline'); expect(g.money).toBeGreaterThanOrEqual(0); }
        landClosingDay(g); g.gate.pending = null;
        if (i % 500 === 499) { g.money += 120_000; }
      }
      bought += g.neighborSale?.bought ?? 0;
      closeAllNow(g);
      expect(g.money).toBeGreaterThanOrEqual(0);
      const mine = [g.site.home, ...g.land.parcels.filter(p => p.owner === 'you').map(p => p.rect)];
      for (let a = 0; a < mine.length; a++) for (let b = a + 1; b < mine.length; b++) {
        const A = mine[a], B = mine[b];
        const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), oz = Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0);
        expect(ox > 0.01 && oz > 0.01).toBe(false);
      }
      // everything bought touches what was yours before it
      for (const p of g.land.parcels.filter(q => q.owner === 'you')) expect(mine.some(r => r !== p.rect && shareEdge(r, p.rect))).toBe(true);
    }
    expect(bought).toBeGreaterThan(10);
  });
});

describe('a bought-out neighbor place through a full year', () => {
  const year = () => {
    let g = setup(9).g;
    g.disaster.mode = 'god';
    offer(g);
    expect(g.neighborSale?.card).toBeTruthy();
    const pid = g.neighborSale!.card!.parcelId;
    expect(answerSale(g, 'buy')).toBeNull();
    const checks: string[] = [];
    for (let k = 0; k < 13; k++) {
      g = step(g, 28);
      if (g.gate.pending?.kind === 'arrival' && g.gate.pending.neighbor) g.gate.pending = null;   // (turned away, only to keep the year moving)
      if (g.neighborSale?.card) answerSale(g, 'later');
      checks.push(hashState(g));
    }
    return { g, pid, hash: checks.join('|'), v: checkState(g) };
  };
  it('the deed records, the bundle lands, nothing breaks, and a second run hashes the same', { timeout: LONG_TEST_MS }, () => {
    const a = year(), b = year();
    expect(a.g.land.parcels.find(p => p.id === a.pid)!.owner).toBe('you');
    expect(a.v).toEqual([]);
    expect(a.hash).toBe(b.hash);
  });
});
