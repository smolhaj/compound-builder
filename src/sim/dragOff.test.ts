import { describe, expect, it } from 'vitest';
import { applyBattle, planBattle } from './battle';
import { carryOffMercy, carrierFor, dragEvents } from './dragOff';
import { CREWS, LAYOUTS, opts, place } from './raidTestKit';
import { boxWorld, walkBattle } from './cutNav';
import type { Battle, BattleEvent } from './battleTypes';

const units = (n: number): Battle['units'] => Array.from({ length: n }, (_, i) => ({ id: `h_${i}`, side: 'home' as const, personId: `p${i}`, x: i * 0.8, z: 0, post: 'open' as const }));
const base = (events: BattleEvent[], n = 4): Battle => ({ night: false, duration: 60, units: units(n), events });

describe('who carries him', () => {
  it('the nearest defender on his feet, deterministically; not the hurt, the dead or the far', () => {
    const b = base([{ t: 5, kind: 'wound', unit: 'h_1', sev: 70 }, { t: 6, kind: 'death', unit: 'h_2' }]);
    expect(carrierFor(b, 'h_2', 6)).toBe('h_3');
    expect(carrierFor(b, 'h_2', 6)).toBe('h_3');
    expect(carrierFor(base([], 1), 'h_0', 6)).toBeUndefined();
    const far = base([]); far.units[1].x = 40;
    expect(carrierFor({ ...far, units: far.units.slice(0, 2) }, 'h_0', 6)).toBeUndefined();
  });
  it('writes one event per spared death, one carrier each', () => {
    const b = base([{ t: 6, kind: 'death', unit: 'h_1' }, { t: 6.5, kind: 'death', unit: 'h_2' }]);
    const d = dragEvents(b, b.events.filter((e): e is Extract<BattleEvent, { kind: 'death' }> => e.kind === 'death'));
    expect(d.map(x => x.ev.unit)).toEqual(['h_1', 'h_2']);
    expect(new Set(d.map(x => x.ev.by)).size).toBe(2);
  });
});

describe('the film shows him carried off alive', () => {
  const dead: BattleEvent = { t: 10, kind: 'death', unit: 'h_1' };
  const b = base([dead, { t: 10, kind: 'dragged', unit: 'h_1', by: 'h_2' }]);
  it('replaces the death with a fall, a kneel, a lift, a carry and a set-down', () => {
    const o = carryOffMercy(b, { x: -8, z: 0 }, { nameOf: id => (id === 'h_1' ? 'Ann' : 'Bo'), say: () => 'Hold on, I have you.' });
    const k = o.events.map(e => e.kind);
    expect(k).not.toContain('death');
    for (const need of ['lay', 'aid', 'lift', 'lower']) expect(k).toContain(need);
    const t = (kind: string) => o.events.find(e => e.kind === kind)!.t;
    expect(t('lay')).toBeLessThan(t('aid')); expect(t('aid')).toBeLessThan(t('lift')); expect(t('lift')).toBeLessThan(t('lower'));
    const carry = o.events.find(e => e.kind === 'move' && e.unit === 'h_2' && e.walk);
    expect(carry && carry.kind === 'move' && carry.x).toBeLessThan(0);   // toward the house
    for (let i = 1; i < o.events.length; i++) expect(o.events[i].t).toBeGreaterThanOrEqual(o.events[i - 1].t);
    expect(o.events.some(e => e.kind === 'say' && /alive/.test(e.text))).toBe(true);
    expect(b.events).toHaveLength(2);   // the input is untouched
  });
  it('with nobody near he crawls; an execution and a battle with none spared are left alone', () => {
    const lone = carryOffMercy(base([dead, { t: 10, kind: 'dragged', unit: 'h_1' }]), { x: -8, z: 0 });
    expect(lone.events.some(e => e.kind === 'death')).toBe(false);
    expect(lone.events.some(e => e.kind === 'move' && e.unit === 'h_1')).toBe(true);
    const none = base([dead]); expect(carryOffMercy(none, { x: 0, z: 0 })).toBe(none);
    const ex = base([{ t: 10, kind: 'death', unit: 'h_1', executed: true }, { t: 10, kind: 'dragged', unit: 'h_1', by: 'h_2' }]);
    expect(carryOffMercy(ex, { x: 0, z: 0 })).toBe(ex);
  });
  it('the carrier is routed through the openings: no step inside a wall', () => {
    const walls = [{ x0: -4.2, z0: -3, x1: -3.8, z1: -0.4 }, { x0: -4.2, z0: 0.4, x1: -3.8, z1: 3 }];   // a wall with a doorway at z in (-0.4, 0.4)
    const o = carryOffMercy(b, { x: -8, z: 0 }, {});
    const r = walkBattle(o, boxWorld(walls), { route: true } as never);
    const moves = r.events.filter(e => e.kind === 'move' && e.unit === 'h_2');
    expect(moves.length).toBeGreaterThan(1);
    expect(r.unrouted).toBe(0);
  });
});

describe('the sim writes it without changing anything else', () => {
  it('over a sweep of raids: applyBattle adds only `dragged` events, next to a death, with the same t', { timeout: 120000 }, () => {
    let spared = 0, n = 0;
    for (const diff of ['cozy', 'standard'] as const) for (const layout of LAYOUTS.slice(0, 4)) for (const crew of CREWS.slice(0, 4)) for (let k = 0; k < 3; k++, n++) {
      const g = place(1 + (n % 9), diff, layout), bt = planBattle(g, crew.n, 100 + n, opts(crew));
      const before = structuredClone(bt), gg = structuredClone(g);
      applyBattle(gg, bt);
      const after = bt.events.filter(e => e.kind !== 'dragged');
      expect(after).toEqual(before.events);
      expect({ ...bt, events: [] }).toEqual({ ...before, events: [] });
      for (const d of bt.events.filter((e): e is Extract<BattleEvent, { kind: 'dragged' }> => e.kind === 'dragged')) {
        spared++;
        expect(bt.events.some(e => e.kind === 'death' && e.unit === d.unit && e.t === d.t && !e.executed)).toBe(true);
        const i = gg.people.findIndex(p => p.id === bt.units.find(u => u.id === d.unit)?.personId);
        expect(gg.personState[i].needs.died == null).toBe(true);
      }
    }
    expect(spared, 'the sweep must hit the mercy').toBeGreaterThan(0);
  });
});
