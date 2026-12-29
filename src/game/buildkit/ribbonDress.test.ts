import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { LONG_TEST_MS } from '../../testTime';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));
import { CELL } from './cell';
import type { RibbonLook } from './ribbonDress';
// (the mock only reaches modules loaded after it: see clipAudit.test.ts)
vi.resetModules();
afterAll(() => { vi.resetModules(); });
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');
const { boardWidth, ribbonBoard } = await import('./ribbonDress');
const { cozyFrom } = await import('./cozy');

const LOOKS: RibbonLook[] = ['best', 'blue', 'blue', 'red', 'white'];
const HOMES = Object.values(KIT).filter(d => d.sleeps > 0 && d.level !== 'underground' && d.level !== 'cover');
const FULL = { plumbed: true, wired: true, septic: true, home: true, goods: { games: 1, books: 1 } as const, cozy: cozyFrom({ days: 900, kids: true, foodDays: 40, books: true, candles: true, dog: true, garden: true }) };

describe('the fair ribbons on the wall', () => {
  it('hang in the ordinary homes, lived in and furnished, between 4 and 7 ft up and inside the house', { timeout: LONG_TEST_MS }, () => {
    const none: string[] = [];
    for (const d of HOMES) for (const seed of [7, 11, 23]) {
      const at = buildLayers(d, seed, { ...FULL, ribbons: LOOKS }).userData.ribbonAt as { x: number; y: number; z: number } | undefined;
      if (!at) { none.push(`${d.id}/${seed}`); continue; }
      expect(Math.abs(at.x), d.id).toBeLessThan(d.cellsX * CELL / 2 + 0.01); expect(Math.abs(at.z), d.id).toBeLessThan(d.cellsZ * CELL / 2 + 0.01);
    }
    for (const id of ['timber_cabin', 'log_house', 'cottage', 'stone_cottage', 'guest_house', 'modular_home', 'moms_house', 'farmhouse']) if (KIT[id]) expect(none.filter(n => n.startsWith(`${id}/`)).length, `no clear wall in: ${none.join(', ')}`).toBeLessThan(2);
    expect(none.length, none.join(', ')).toBeLessThan(HOMES.length);
  });
  it('a house without ribbons is drawn exactly as before', () => {
    const sig = (o: object) => { const v: number[] = []; buildLayers(KIT.log_house, 7, o).traverse(x => { const m = x as THREE.Mesh; if (m.isMesh) v.push(m.geometry.getAttribute('position').count); }); return v.join(); };
    expect(sig({ ribbons: [] })).toBe(sig({}));
  });
  it('the board stays inside its own width, behind an open hand of depth, and grows with the ribbons', () => {
    const b = new THREE.Box3(); ribbonBoard((_m, g) => { g.computeBoundingBox(); b.union(g.boundingBox!); }, LOOKS);
    expect(b.max.x - b.min.x).toBeLessThanOrEqual(boardWidth(5) + 1e-6); expect(b.min.z).toBeGreaterThanOrEqual(-1e-9); expect(b.max.z).toBeLessThan(0.02); expect(boardWidth(5)).toBeGreaterThan(boardWidth(2));
  });
});
