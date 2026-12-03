import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { suggestions } from './guidance';
import { firewoodLead, leadWatch, GREEN_VALUE } from './heating';
import { shoppingList, WOOD_WARN_CAP } from './autopilot';
import { heatOn } from './housing';
import { burnRick, burnsGreen } from './upkeep';

/** A cold-region place in high summer with the warning signs up (or the collapse on), the woodpile as asked. */
function summerWarning(phase: 'warning' | 'impact' | 'survival', wood: number, seed = 21): GameState {
  const g = newGame(seed, 190, 2027, { mode: 'scenario', peace: 'short', kind: 'ash_winter' });
  g.disaster.phase = phase;
  g.disaster.warnAt = g.clock.t - 3;
  g.disaster.hitAt = phase === 'warning' ? g.clock.t + 20 : g.clock.t - 3;
  g.stock.firewood = wood;
  return g;
}

describe('the long look at the woodpile (late wipes: froze in the first ash winter of the second era)', () => {
  it('in the warning, a summer with an empty pile gets a card to order and to mark trees; the cold is months away', () => {
    const g = summerWarning('warning', 0);
    expect(leadWatch(g)).toBe(true);
    expect(firewoodLead(g).short).toBeGreaterThan(5);
    const f = suggestions(g, 40).find(x => x.id === 'firewood');
    expect(f).toBeDefined();
    expect(f!.title).toBe('Wood for the winter ahead');
    expect(f!.why).toMatch(/nine months/);
    expect(f!.acts!.map(a => a.act.type)).toEqual(['order', 'markTrees']);
  });

  it('after the hit the shop is closed: the card offers trees only', () => {
    const g = summerWarning('survival', 0);
    const f = suggestions(g, 40).find(x => x.id === 'firewood')!;
    expect(f.title).toBe('Wood for the winter ahead');
    expect(f.acts!.map(a => a.act.type)).toEqual(['markTrees']);
  });

  it('a woodpile for the winter, or none needed, shows nothing; green wood counts for two thirds', () => {
    const g = summerWarning('warning', 80);
    expect(suggestions(g, 40).find(x => x.id === 'firewood')).toBeUndefined();
    const h = summerWarning('warning', 0);
    const need = firewoodLead(h).need;
    h.upkeep.green = [{ ricks: need, at: h.clock.t }];
    expect(firewoodLead(h).have).toBeCloseTo(need * GREEN_VALUE, 5);
  });

  it('in peacetime, nothing changes: the two-month look still decides', () => {
    const g = newGame(21, 190, 2027, { mode: 'scenario', peace: 'long', kind: 'ash_winter' });
    g.stock.firewood = 0;
    expect(leadWatch(g)).toBe(false);
    expect(suggestions(g, 40).find(x => x.id === 'firewood')).toBeUndefined();
  });

  it('the caretaker lays in the winter in the warning, in any season, and stops at the cap', () => {
    const g = summerWarning('warning', 0);
    g.autopilot = { policy: 'caretaker' } as never;
    const w = shoppingList(g, { care: 1, steward: 0, heads: 4, foodKcal: 0 } as never).find(l => l.material === 'firewood');
    expect(w).toBeDefined();
    expect(w!.qty).toBeGreaterThanOrEqual(5);
    expect(w!.qty).toBeLessThanOrEqual(WOOD_WARN_CAP);
    const peace = newGame(21, 190, 2027, { mode: 'scenario', peace: 'long', kind: 'ash_winter' });
    expect(shoppingList(peace, { care: 1, steward: 0, heads: 4, foodKcal: 0 } as never).find(l => l.material === 'firewood')).toBeUndefined();
  });

  it('the stove is going on green wood: a house with no seasoned wood but a stack of green is not an unheated house', () => {
    const g = summerWarning('survival', 0);
    g.upkeep.green = [{ ricks: 1.2, at: g.clock.t }];
    expect(burnsGreen(g)).toBe(false);
    expect(heatOn(g)).toBe(false);
    g.upkeep.green = [{ ricks: 6, at: g.clock.t }];
    expect(burnsGreen(g)).toBe(true);
    expect(heatOn(g)).toBe(true);
    expect(burnRick(g)).toBe(true);   // the same test burnRick makes
    g.upkeep.green = [];
    expect(heatOn(g)).toBe(false);
  });
});
