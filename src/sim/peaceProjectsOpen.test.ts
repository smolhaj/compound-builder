import { describe, expect, it, vi } from 'vitest';
vi.mock("./midGoals", async orig => ({ ...(await orig<typeof import("./midGoals")>()), midGoals: () => ({ complete: true, done: 6, goals: [] }) }));
import { newGame } from './state';
import { peaceDay, peaceOpen } from './peaceProjects';
import { whatToDo } from './whatToDo';

const open = () => { const g = newGame(7); g.disaster.phase = 'quiet' as never; g.clock.t = 400; return g; };

describe('peace projects once Settle in is done', () => {
  it('open in peacetime after a year, closed in a collapse or before a year', () => {
    expect(peaceOpen(open())).toBe(true);
    const a = open(); a.disaster.phase = 'survival' as never; expect(peaceOpen(a)).toBe(false);
    const b = open(); b.clock.t = 100; expect(peaceOpen(b)).toBe(false);
  });
  it('awards points and the perk once for a finished project', () => {
    const g = open(); g.stock.firewood = 100000; const pts = g.lineage.points, h = g.stock.fuel;
    const lines = peaceDay(g);
    expect(lines.some(l => /firewood/.test(l))).toBe(true);
    expect(g.lineage.projects).toContain('pp_fuel'); expect(g.lineage.points).toBe(pts + 30); expect(g.lineage.parts.projects).toBe(30); expect(g.stock.fuel).toBe(h + 5);
    expect(peaceDay(g).filter(l => /firewood/.test(l))).toEqual([]); expect(g.lineage.points).toBe(pts + 30);
  });
  it('the goal card shows a project', () => {
    const g = open(); const r = whatToDo(g, { goalMem: { seen: ['roof', 'water', 'food', 'power', 'drive', 'fence'] as never, done: ['roof', 'water', 'food', 'power', 'drive', 'fence'] as never } }).rows.find(x => x.kind === 'goal');
    expect(r?.id).toMatch(/^goal:pp_/);
  });
});
