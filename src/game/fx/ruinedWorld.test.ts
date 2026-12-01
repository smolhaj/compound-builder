import { describe, expect, it } from 'vitest';
import { NO_LOOK } from '../../sim/collapseLook';
import { applyRuinSky, ruinOf, ruinOverlay, ruinUniforms, RUIN_KINDS } from './ruinedWorld';
import { applyClimateOverlay, climateFor, seasonTargets } from '../../engine/world/season/seasonState';
import { domeMaskAt, writeDomeMask, clearDomeMask } from '../../engine/world/season/domeMask';

describe('ruinedWorld', () => {
  it('is nothing in a living world', () => {
    expect(ruinOf(null, NO_LOOK)).toBeNull();
    expect(ruinOf('nuclear', { k: 0.9, stage: 'warning' })).toBeNull();
    expect(applyRuinSky(NO_LOOK, null)).toBe(NO_LOOK);
    expect(ruinUniforms(null).tree[3]).toBe(0);
    expect(ruinOverlay(null).dead).toBe(0);
  });
  it('follows the disaster after the impact and QA can force one', () => {
    expect(ruinOf('nuclear', { k: 0.8, stage: 'impact' })).toEqual({ kind: 'fallout', amt: 0.8 });
    expect(ruinOf('ice_age', { k: 0.5, stage: 'survival' })?.kind).toBe('iceage');
    expect(ruinOf('pandemic', { k: 1, stage: 'survival' })).toBeNull();
    expect(ruinOf(null, NO_LOOK, 'dust')).toEqual({ kind: 'dust', amt: 1 });
  });
  it('every look dims the sun and turns trees and ground; the sky tint reaches full', () => {
    for (const kind of RUIN_KINDS) {
      const l = applyRuinSky(NO_LOOK, { kind, amt: 1 });
      expect(l.dim).toBeLessThan(0.9);
      expect(l.skyAmt).toBeGreaterThan(0.7);
      const u = ruinUniforms({ kind, amt: 1 });
      expect(u.tree[3]).toBe(1);
      expect(u.ground[3]).toBeGreaterThan(0.9);
      expect(NO_LOOK.dim).toBe(1);   // (the input is untouched)
    }
  });
  it('half strength is half way', () => {
    const l = applyRuinSky(NO_LOOK, { kind: 'fallout', amt: 0.5 });
    expect(l.haze).toBeCloseTo(0.45, 5);
  });
  it('the dead overlay strips every crown and the ground, in any calendar season', () => {
    const c = climateFor('mountain_west');
    const t = seasonTargets(c, 180);
    const r = applyClimateOverlay(t, c, { scorch: 0, snow: 0, freeze: 0, dead: 1 });
    expect(r.bare).toBe(1);
    expect(r.fresh).toBe(0);
    expect(r.dormant).toBeGreaterThan(0.85);
    expect(applyClimateOverlay(t, c, { scorch: 0, snow: 0, freeze: 0, dead: 0 })).toBe(t);
  });
  it('the dome mask keeps the inside out of the ruin (the shaders scale by 1 - mask)', () => {
    writeDomeMask([{ x: 0, z: 0, r: 30, y: 0, k: 1 }], 0);
    expect(domeMaskAt(0, 0.2, 0)).toBeCloseTo(1, 5);
    expect(domeMaskAt(60, 0, 0)).toBe(0);
    clearDomeMask();
  });
});
