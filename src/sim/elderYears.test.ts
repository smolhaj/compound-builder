import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { ELDER_PROJECTS, elderDay, elderGoals, elderOpen } from './elderYears';
import { foundedProgress } from './founded';
import { whatToDo } from './whatToDo';

const place = () => { const g = newGame(7); g.disaster.difficulty = 'standard'; g.clock.t = 400; return g; };

describe('elder years', () => {
  it('six projects with a reason and an award', () => {
    const m = elderGoals(place());
    expect(m.total).toBe(6); expect(ELDER_PROJECTS).toHaveLength(6);
    for (const g of m.goals) { expect(g.why.length).toBeGreaterThan(20); expect(g.id).toMatch(/^el_/); }
  });
  it('closed until Established, on Standard, for a scored run', () => {
    const g = place(); expect(elderOpen(g)).toBe(false); expect(elderDay(g)).toEqual([]);
    g.lineage.established = { day: 4400, year: 12 }; expect(elderOpen(g)).toBe(true);
    g.disaster.difficulty = 'hardcore'; expect(elderOpen(g)).toBe(false);
    g.disaster.difficulty = 'cozy'; expect(elderOpen(g)).toBe(false);
    g.disaster.difficulty = 'standard'; g.lineage.unscored = true; expect(elderOpen(g)).toBe(false);
  });
  it('pays once, to the dynasty score and the perk', () => {
    const g = place(); g.lineage.established = { day: 4400, year: 12 };
    const f = g.people.find(p => !p.kid)!; for (const k of Object.keys(f.skills)) (f.skills as Record<string, number>)[k] = 9;
    const money = g.money, pts = g.lineage.points;
    const first = elderDay(g); expect(first.length).toBe(1); expect(g.lineage.projects).toContain('el_master');
    expect(g.lineage.points).toBe(pts + 30); expect(g.stock.meds).toBeGreaterThanOrEqual(2); expect(g.money).toBe(money);
    expect(elderDay(g)).toEqual([]); expect(g.lineage.points).toBe(pts + 30);
  });
  it('the card never throws on an established place', () => { const g = place(); g.lineage.established = { day: 4400, year: 12 }; expect(() => whatToDo(g)).not.toThrow(); });
});


describe('elder points and the long goals', () => {
  it('total is 205 points, under the first tier gap, and only after Established', () => {
    expect(ELDER_PROJECTS.reduce((a, p) => a + p.points, 0)).toBe(205);
    const g = place(); expect(elderOpen(g)).toBe(false);
  });
  it('Founded needs no points: elder points cannot make it earlier', () => {
    const a = place(), b = place(); a.lineage.established = b.lineage.established = { day: 4400, year: 12 };
    b.lineage.points += 205;
    expect(foundedProgress(b).tests.map(t => t.ok)).toEqual(foundedProgress(a).tests.map(t => t.ok));
    expect(foundedProgress(b).met).toBe(foundedProgress(a).met);
  });
});
