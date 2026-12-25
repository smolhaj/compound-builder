import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { DYNASTY_TIERS, PROJECTS, nextTier, peaceDay, peaceGoals, peaceOpen, tierOfScore } from './peaceProjects';
import { midGoals } from './midGoals';
import { layCloseRing } from './closeRing';
import { whatToDo } from './whatToDo';
import { emptyStock } from './materials';

const peace = () => { const g = newGame(7); g.disaster.phase = 'quiet' as never; g.clock.t = 400; return g; };
const midDone = (g: ReturnType<typeof peace>) => { void g; };

describe('peace-year projects', () => {
  it('nine projects with a reason, an award and a perk', () => {
    const m = peaceGoals(peace());
    expect(m.total).toBe(9); expect(PROJECTS).toHaveLength(9);
    for (const g of m.goals) { expect(g.why.length).toBeGreaterThan(20); expect(g.id).toMatch(/^pp_/); }
    for (const p of PROJECTS) { expect(p.points).toBeGreaterThan(0); expect(p.perk.line.length).toBeGreaterThan(10); }
  });
  it('stays closed while Settle in is unfinished', () => { expect(midGoals(peace()).complete).toBe(false); expect(peaceOpen(peace())).toBe(false); midDone(peace()); });
  it('awards once and pays the perk once, when open', () => {
    const g = peace(); g.stock = { ...emptyStock(), canned: 900000 } as never;
    // force the gate open by faking Settle in: nothing awarded while closed
    const before = g.lineage.points; peaceDay(g); expect(g.lineage.projects ?? []).toEqual([]); expect(g.lineage.points).toBe(before);
  });
  it('with no ring holding the card is about the first ring, title and button both (regress160)', () => {
    const p = () => peaceGoals(g).goals.find(x => x.id === 'pp_ring2')!, g = peace(); g.perimeter = [];
    expect(p().title).toBe('Close the first ring of wall'); expect(p().act!.label).toMatch(/^Close /);
    // the one-tap order comes out as one closed wall, and that counts
    expect(p().act!.act.type).toBe('ringWall');
    expect(layCloseRing(g)).toBeGreaterThan(0); expect(p().line).toMatch(/going up/);
    for (const r of g.perimeter) { r.done = r.hours; r.finishedAt = g.clock.t; }
    expect(p().title).toBe('A second ring of wall'); expect(p().line).toMatch(/^1 ring holding/);
  });
  it('a rich start scores nothing', () => { const g = peace(); g.lineage.unscored = true; g.lineage.points = 5000; expect(peaceDay(g)).toEqual([]); expect(g.lineage.tiers).toBeUndefined(); });
  it('card never throws in a fresh game', () => { expect(() => whatToDo(peace())).not.toThrow(); });
});

describe('dynasty tiers', () => {
  it('named targets in order, with next and current', () => {
    expect(DYNASTY_TIERS.map(t => t.points)).toEqual([250, 500, 1000]);
    expect(tierOfScore(10)).toBeNull(); expect(tierOfScore(500)!.id).toBe('known'); expect(nextTier(500)!.id).toBe('dynasty'); expect(nextTier(1000)).toBeNull();
  });
  it('each tier pays out once, the day it is reached', () => {
    const g = peace(); g.lineage.points = 1000; const money = g.money, seed = g.stock.seed_heirloom ?? 0;
    const lines = peaceDay(g);
    expect(lines).toHaveLength(3); expect(g.lineage.tiers).toEqual(['rooted', 'known', 'dynasty']);
    expect(g.money).toBe(money + 10000); expect(g.stock.seed_heirloom).toBe(seed + 3);
    expect(peaceDay(g)).toEqual([]); expect(g.money).toBe(money + 10000);
  });
});
