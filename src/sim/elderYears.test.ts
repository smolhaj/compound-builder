import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { ELDER_PROJECTS, elderDay, elderGoals, elderOpen } from './elderYears';
import { latePressure } from './eraPressure';
import { whatToDo } from './whatToDo';
import { raidPressure } from './opsec';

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
    const f = g.people.find(p => !p.kid)!; f.skills.farmer = 9 as never; for (const k of Object.keys(f.skills)) (f.skills as Record<string, number>)[k] = 9;
    const money = g.money, pts = g.lineage.points;
    const first = elderDay(g); expect(first.length).toBe(1); expect(g.lineage.projects).toContain('el_master');
    expect(g.lineage.points).toBe(pts + 30); expect(g.stock.meds).toBeGreaterThanOrEqual(2); expect(g.money).toBe(money);
    expect(elderDay(g)).toEqual([]); expect(g.lineage.points).toBe(pts + 30);
  });
  it('the card never throws on an established place', () => { const g = place(); g.lineage.established = { day: 4400, year: 12 }; expect(() => whatToDo(g)).not.toThrow(); });
});

describe('late pressure', () => {
  const at = (years: number, diff: 'cozy' | 'standard' | 'hardcore') => { const g = place(); g.disaster.difficulty = diff; g.clock.t = years * 365 + 10; return g; };
  it('flat to year 10, steps up on Standard, capped, absent on Cozy and Hardcore', () => {
    expect(latePressure(at(10, 'standard'))).toBe(1);
    expect(latePressure(at(15, 'standard'))).toBeCloseTo(1.15, 5);
    expect(latePressure(at(40, 'standard'))).toBe(1.2);
    expect(latePressure(at(30, 'cozy'))).toBe(1); expect(latePressure(at(30, 'hardcore'))).toBe(1);
  });
  it('raises raid pressure, never lowers it', () => { expect(raidPressure(at(20, 'standard'))).toBeGreaterThan(raidPressure(at(8, 'standard'))); });
});
