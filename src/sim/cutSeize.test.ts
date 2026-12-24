import { describe, expect, it } from 'vitest';
import { boxWorld, routeBattle } from './cutNav';
import type { Battle, BattleEvent } from './battleTypes';

const of = (events: BattleEvent[]): Battle => ({ id: 's', duration: 30, night: false, terrainSeed: 1, units: [
  { id: 'h_a', side: 'home', name: 'A', weapon: 'rifle', x: 0, z: 0 }, { id: 'h_b', side: 'home', name: 'B', weapon: 'rifle', x: -3, z: 0 }, { id: 'r1', side: 'raider', name: 'R', weapon: 'rifle', x: 6, z: 0 },
], events } as unknown as Battle);

describe('someone seized stands until the raider has them (raids135)', () => {
  it('gives up at once, does not run off, and is led away only when the raider has reached them, whatever the crew is told meanwhile', () => {
    const b = of([{ t: 1, kind: 'taken', unit: 'h_a', by: 'r1' }, { t: 1.01, kind: 'hostage', unit: 'h_a', by: 'r1' }, { t: 2, kind: 'move', unit: 'r1', x: 20, z: 10 }, { t: 25, kind: 'end', result: 'breached' } as unknown as BattleEvent]);
    const ev = routeBattle(b, boxWorld([])).battle.events;
    const fr = ev.find(e => e.kind === 'freeze'), ho = ev.find(e => e.kind === 'hostage')!, ta = ev.find(e => e.kind === 'taken')!;
    expect(fr).toMatchObject({ t: 1, unit: 'h_a', by: 'r1' });
    expect(ho.t).toBeGreaterThan(2.5); expect(ho.t).toBeLessThan(7);
    expect(ta.t).toBeCloseTo(ho.t, 1);
    expect(ev.some(e => e.kind === 'move' && e.unit === 'h_a')).toBe(false);
    const off = ev.find(e => e.kind === 'move' && e.unit === 'r1' && e.x === 20);
    expect(off && off.t).toBeGreaterThan(ho.t);
  });
  it('a raider who falls on the way: they are gone all the same, as the sim says', () => {
    const b = of([{ t: 1, kind: 'taken', unit: 'h_a', by: 'r1' }, { t: 1.01, kind: 'hostage', unit: 'h_a', by: 'r1' }, { t: 2, kind: 'death', unit: 'r1' }]);
    const ev = routeBattle(b, boxWorld([])).battle.events;
    expect(ev.some(e => e.kind === 'taken' || (e.kind === 'move' && e.unit === 'h_a'))).toBe(true);
  });
});
