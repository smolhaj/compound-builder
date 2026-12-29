import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { KIT } from './kit';
import { buildLayers } from './buildings';
import { boardWidth, type RibbonLook } from './ribbonDress';
import { LONG_TEST_MS } from '../../testTime';

const LOOKS: RibbonLook[] = ['best', 'blue', 'blue', 'red', 'white'];
const HOMES = Object.values(KIT).filter(d => d.sleeps > 0 && d.level !== 'underground');
const count = (g: THREE.Group) => { let n = 0; g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.layer === 'decor') n += m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count; }); return n; };

describe('the fair ribbons on the wall', () => {
  const hung: string[] = [], none: string[] = [];
  beforeAll(() => { for (const d of HOMES) { const a = buildLayers(d, 7, {}), b = buildLayers(d, 7, { ribbons: LOOKS }); (count(b) > count(a) ? hung : none).push(d.id); } }, LONG_TEST_MS);
  afterAll(() => { hung.length = 0; });
  it('hang in the ordinary homes', () => {
    for (const id of ['timber_cabin', 'log_house', 'cottage']) expect(hung, `no wall in: ${none.join(', ')}`).toContain(id);
    expect(hung.length).toBeGreaterThan(none.length);
  });
  it('a house without ribbons is drawn exactly as before', () => {
    const d = KIT.log_house, sig = (o: object) => { const v: number[] = []; buildLayers(d, 7, o).traverse(x => { const m = x as THREE.Mesh; if (m.isMesh) v.push(m.geometry.getAttribute('position').count); }); return v.join(); };
    expect(sig({ ribbons: [] })).toBe(sig({}));
  });
  it('the board grows with the ribbons', () => { expect(boardWidth(5)).toBeGreaterThan(boardWidth(2)); });
});
