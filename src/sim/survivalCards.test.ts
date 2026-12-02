import { describe, it, expect } from 'vitest';
import { place } from './raidTestKit';
import type { GameState } from './state';
import { survivalDay, survivalOf, survivalCardPending, closeCard, FAMINE_AGAIN_DAYS, famineFacts, rationK, quotaBoost, CARD_DAYS } from './survivalCards';
import { takeLever } from './survivalLevers';
import { feltCardPending } from './felt/state';
import { seasons } from './regions';
import { regionFor } from './climate';
import { calendarOf } from './state';

const small = (seed: number): GameState => {
  const g = place(seed, 'standard', 'bare');
  while (g.people.filter(p => !p.kid).length > 2) { const i = g.people.findIndex((p, k) => !p.kid && k >= 2); if (i < 0) break; g.people.splice(i, 1); g.personState.splice(i, 1); }
  return g;
};
const toDoy = (g: GameState, doy: number) => { const c = calendarOf(g.clock).doy; g.clock.t += (doy - c + 365) % 365; };

describe('small-family card', () => {
  it('comes once a year, holds the clock, and closes; a new year brings it again; no log line', () => {
    const g = small(1);
    g.gate.pending = null; g.gate.incoming = undefined as never;
    expect(survivalDay(g)).toEqual([]);
    expect(survivalCardPending(g)).toBe(true);
    expect(feltCardPending(g)).toBe(true);
    expect(survivalOf(g)!.card!.kind).toBe('small');
    closeCard(g);
    expect(survivalDay(g)).toEqual([]);
    expect(survivalCardPending(g)).toBe(false);
    g.clock.t += 366;
    survivalDay(g);
    expect(survivalCardPending(g)).toBe(true);
  });
  it('times out by itself', () => {
    const g = small(2);
    survivalDay(g);
    g.clock.t += CARD_DAYS + 0.1;
    survivalDay(g);
    expect(survivalCardPending(g)).toBe(false);
  });
  it('is quiet after four years', () => {
    const g = small(1);
    g.clock.t = g.disaster.hitAt + 1500;
    survivalDay(g);
    expect(survivalOf(g)?.card?.kind).not.toBe('small');
  });
});

describe('famine-year card', () => {
  const drought = (): GameState => {
    const g = place(4, 'standard', 'bare');
    g.disaster.kind = 'drought'; g.disaster.hitAt = g.clock.t - 1600;
    g.utilities.storedL = 0;
    toDoy(g, seasons(regionFor(g.site)).harvest[0] - 30);
    g.stock.staples = 0; g.stock.canned = 4; g.stock.fresh = 0; g.stock.frozen = 0;
    return g;
  };
  it('a poor harvest with a short shelf raises the plan once; levers work once each', () => {
    const g = drought();
    expect(famineFacts(g)).not.toBeNull();
    g.stock.canned = 4;
    survivalDay(g);
    expect(survivalOf(g)!.card!.kind).toBe('famine');
    const r = takeLever(g, 'stretch');
    expect('line' in r).toBe(true);
    expect(rationK(g)).toBeCloseTo(0.85);
    expect('why' in takeLever(g, 'stretch')).toBe(true);
    takeLever(g, 'quota');
    expect(quotaBoost(g)).toBeGreaterThan(1);
    closeCard(g);
    survivalDay(g);
    expect(survivalCardPending(g)).toBe(false);   // once a year
  });
  it('left alone, it closes by itself and changes nothing', () => {
    const g = drought();
    survivalDay(g);
    g.clock.t += CARD_DAYS + 0.1;
    survivalDay(g);
    expect(survivalCardPending(g)).toBe(false);
    expect(rationK(g)).toBe(1);
  });
  it('the shelf running out inside 90 days raises it in a good year too; buy ahead and the neighbors work', () => {
    const g = place(4, 'standard', 'bare');
    g.disaster.kind = 'grid_down'; g.disaster.hitAt = g.clock.t - 1600;
    g.stock.staples = 0; g.stock.canned = 0; g.stock.fresh = 0; g.stock.frozen = 0;
    const f = famineFacts(g);
    expect(f?.cause).toBe('shelf');
    survivalDay(g);
    expect(survivalOf(g)?.card?.kind).toBe('famine');
    g.stock.canned = 0;
    expect('line' in takeLever(g, 'help')).toBe(g.neighbors.some(n => n.status === 'home'));
  });
  it('a second plan comes in the same year only when the food is out inside a month and four months have passed', () => {
    const g = place(4, 'standard', 'bare');
    g.disaster.kind = 'grid_down'; g.disaster.hitAt = g.clock.t - 1600;
    g.stock.staples = 0; g.stock.canned = 0; g.stock.fresh = 0; g.stock.frozen = 0;
    survivalDay(g);
    expect(survivalOf(g)?.card?.kind).toBe('famine');
    closeCard(g);
    g.clock.t += 30; survivalDay(g);
    expect(survivalOf(g)?.card).toBeUndefined();   // too soon (and still the same year)
    g.clock.t += FAMINE_AGAIN_DAYS; g.stock.staples = 0; survivalDay(g);
    const year = survivalOf(g)!.famineYear;
    expect(year).toBeDefined();
    expect(survivalOf(g)?.card?.kind === 'famine' || Math.floor((g.clock.t - g.disaster.hitAt) / 365) !== year).toBe(true);
  });
  it('a good year raises nothing', () => {
    const g = place(4, 'standard', 'bare');
    expect(famineFacts(g)).toBeNull();
  });
});
