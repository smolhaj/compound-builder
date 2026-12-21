import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { LightReserve, RESERVE_SLOTS } from './lightReserve';
import { FireFx } from '../engine/world/fx/FireFx';

const count = (s: THREE.Object3D) => LightReserve.countVisible(s);

describe('the scene point-light count is an invariant', () => {
  it('lease and release never change the visible count; a higher priority steals', () => {
    const scene = new THREE.Scene();
    const r = LightReserve.of(scene);
    expect(LightReserve.of(scene)).toBe(r);
    expect(count(scene)).toBe(RESERVE_SLOTS);
    const t = r.lease('tunnel', 4, 0);
    expect(t).toHaveLength(4);
    t[0].intensity = 1;
    const raid = r.lease('raid', 9, 10);
    expect(raid).toHaveLength(9);
    expect(r.lease('tunnel', 4, 0)).toHaveLength(0);
    expect(t[0].intensity).toBe(0);
    expect(count(scene)).toBe(RESERVE_SLOTS);
    r.release('raid');
    expect(r.lease('tunnel', 4, 0)).toHaveLength(4);
    expect(count(scene)).toBe(RESERVE_SLOTS);
  });

  it('a fire at dusk and a raid do not change the count', async () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => { const ctx: unknown = new Proxy({}, { get: (_t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4096) }) : () => ctx, set: () => true }); return ctx; } }) });
    vi.spyOn(THREE.Texture.prototype, 'needsUpdate', 'set').mockImplementation(() => {});
    const { BattleRenderer } = await import('./battle/BattleRenderer');
    const scene = new THREE.Scene();
    const fx = new FireFx(); fx.addTo(scene);
    const battle = new BattleRenderer(scene, () => 0, () => []);
    const before = count(scene);
    fx.update(1, [{ x: 0, y: 0, z: 0, radius: 1, height: 1, intensity: 1, smolder: 0 } as never], 0.1, 0.05, 0.1, 800);
    expect(fx.light.intensity).toBeGreaterThan(0);
    expect(count(scene)).toBe(before);
    battle.play({ night: true, duration: 20, units: [], events: [{ t: 1, kind: 'end', result: 'repelled' }] } as never);
    for (let i = 0; i < 20; i++) battle.update(0.1);
    expect(count(scene)).toBe(before);
    battle.stop();
    expect(count(scene)).toBe(before);
    expect(before).toBe(RESERVE_SLOTS + 1);
    vi.unstubAllGlobals(); vi.restoreAllMocks();
  });
});
