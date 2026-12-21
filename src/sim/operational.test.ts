import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { planStructure } from './construction';
import { defenseLine, operational, operationalCount } from './operational';
import type { DefenseReport } from './defenseReport';

const fresh = () => { const g = newGame(11); g.structures = []; g.perimeter = []; g.site = { ...g.site, gwDepth: 5 }; return g; };
const done = (g: ReturnType<typeof fresh>, kind: string) => { const st = planStructure(g, kind, 0, 0, 0)!; st.finishedAt = 0; return st; };

describe('the operational checklist', () => {
  it('lists shelter, water, power, food and defense, each unmet one with a one-line status', () => {
    const g = fresh();
    const items = operational(g);
    expect(items.map(i => i.id)).toEqual(['shelter', 'water', 'power', 'food', 'defense']);
    for (const i of items.filter(x => !x.done)) { expect(i.line.length).toBeLessThan(48); expect(i.line).not.toContain('\n'); }
    expect(items.find(i => i.id === 'shelter')!.act?.act).toEqual({ type: 'stake', kind: 'timber_cabin' });
    expect(items.find(i => i.id === 'water')!.act?.act).toEqual({ type: 'stake', kind: 'well_hand' });
    expect(items.find(i => i.id === 'food')!.act?.act).toEqual({ type: 'stake', kind: 'garden' });
  });

  it('ticks an item only when the thing is finished, and drops its button', () => {
    const g = fresh();
    planStructure(g, 'well_hand', 4, 4, 0);
    expect(operational(g).find(i => i.id === 'water')).toMatchObject({ done: false, line: 'Well going in' });
    expect(operational(g).find(i => i.id === 'water')!.act).toBeUndefined();
    done(g, 'solar_array');
    const o = operational(g);
    expect(o.find(i => i.id === 'power')).toMatchObject({ done: true });
    expect(o.find(i => i.id === 'power')!.act).toBeUndefined();
    expect(operationalCount(o).done).toBeGreaterThanOrEqual(1);
  });

  it('a wind turbine or a micro-hydro plant counts as power', () => {
    for (const kind of ['wind_turbine', 'micro_hydro', 'solar_farm']) {
      const g = fresh();
      g.site = { ...g.site, improvements: { ...g.site.improvements, power: false } };
      expect(operational(g).find(i => i.id === 'power')!.done).toBe(false);
      done(g, kind).stage = 99;
      expect(operational(g).find(i => i.id === 'power')).toMatchObject({ done: true, line: 'Power on the place' });
    }
  });
});

describe('the Food row with a garden and a thin shelf', () => {
  it('does not tick on a finished garden alone when under a month is put by, and offers the shelf', () => {
    const g = fresh();
    done(g, 'garden').stage = 99;
    g.stock.fresh = g.stock.frozen = g.stock.canned = g.stock.staples = 0; g.stock.staples = 0.3; g.money = 50_000;
    const row = operational(g).find(i => i.id === 'food')!;
    expect(row.done).toBe(false);
    expect(row.line).toMatch(/^Growing, but only \d+ days? on hand/);
    expect(row.act?.act).toEqual({ type: 'shop', tab: 'food' });
    g.stock.staples = 4;   // about a month for four
    expect(operational(g).find(i => i.id === 'food')!.done).toBe(true);
  });
});

describe('the Defense row says what is missing', () => {
  const rep = (o: Partial<DefenseReport>) => ({ label: 'Vulnerable', score: 30, detection: 50, walls: [], fight: [], ...o }) as DefenseReport;
  const chk = (id: string, ok: boolean) => ({ id, label: id, ok, tone: ok ? 'good' : 'bad', detail: '' }) as DefenseReport['walls'][number];
  it('names no fence on a bare place, and stays short', () => {
    const g = fresh();
    const row = operational(g).find(i => i.id === 'defense')!;
    expect(row.done).toBe(false);
    expect(row.line).toMatch(/: no fence yet$/);
    expect(row.line.length).toBeLessThan(48);
  });
  it('names the next gap once a fence stands, and says nothing extra when done', () => {
    const g = fresh();
    g.perimeter = [{ finishedAt: 0, gates: [] } as never];
    expect(defenseLine(g, rep({ walls: [chk('line', false)] }), false)).toMatch(/fence has gaps/);
    expect(defenseLine(g, rep({ walls: [chk('line', true)], detection: 10 }), false)).toMatch(/nobody on watch/);
    expect(defenseLine(g, rep({ walls: [chk('line', true)], fight: [chk('adults', false)] }), false)).toMatch(/too few armed/);
    expect(defenseLine(g, rep({ walls: [chk('line', true)] }), false)).toMatch(/fence is weak/);
    expect(defenseLine(g, rep({ label: 'Guarded', score: 50 }), true)).toBe('Guarded, 50 of 100');
  });
});
