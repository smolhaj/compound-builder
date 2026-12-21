import { describe, expect, it } from 'vitest';
import { BP_FAR, BP_NEAR, labelFade } from './BlueprintOverlay';
import { weakLegend } from '../WeakSpotOverlay';
import { declutter, labelCentre } from './blueprintPlan';
import { towerWords } from './blueprintPlan';

describe('blueprint compact labels', () => {
  it('fades from full at close range to a faint tag far away, never to nothing', () => {
    expect(labelFade(5)).toBe(1);
    expect(labelFade(BP_NEAR)).toBe(1);
    expect(labelFade(BP_FAR)).toBeCloseTo(0.55);
    expect(labelFade(500)).toBeCloseTo(0.55);
    expect(labelFade((BP_NEAR + BP_FAR) / 2)).toBeLessThan(1);
  });
  it('a names-only label is small enough that nine of them clear each other on a compound-sized ring', () => {
    const marks = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, x: 400 + (i % 3) * 110, y: 300 + Math.floor(i / 3) * 40, prio: 5, w: 90, h: 22 }));
    expect(declutter(marks, 8).length).toBe(8);
  });
  it('a tower names when its floodlights wake', () => {
    expect(towerWords({ kind: 'watchtower_flood' }, 'sensor')).toMatch(/wake on a threat/);
    expect(towerWords({ kind: 'watchtower_flood' }, 'on')).toMatch(/lit all night/);
    expect(towerWords({ kind: 'watchtower_flood' }, 'off')).toMatch(/switched off/);
  });
});

describe('blueprint label boxes', () => {
  it('a label drawn above its anchor is tested as the box it covers, so a tall card and a short one above it cannot overlap', () => {
    const a = { id: 'a', x: 300, y: 300, prio: 9, w: 120, h: 60 }, b = { id: 'b', x: 310, y: 250, prio: 5, w: 120, h: 20 };   // a covers y 240..300, b covers 230..250
    expect(declutter([a, b])).toEqual(['a', 'b']);   // (testing the anchors: 50 px apart on boxes 40 px apart in half-heights, so both were drawn, on top of each other)
    const c = (m: typeof a) => ({ ...m, ...labelCentre(m) });
    expect(declutter([c(a), c(b)])).toEqual(['a']);
    expect(labelCentre(a)).toEqual({ x: 300, y: 270 });
  });
});

describe('weak spot legend', () => {
  it('lists only the kinds on the map, with counts', () => {
    expect(weakLegend([])).toEqual([]);
    const l = weakLegend([{ kind: 'tree' }, { kind: 'tree' }, { kind: 'brush' }]);
    expect(l.map(r => [r.kind, r.n])).toEqual([['tree', 2], ['brush', 1]]);
    expect(l[0].color).toBe('#ff9a2e');
  });
});
