import { creekDist } from '../../sim/creekLine';
import { describe, expect, it } from 'vitest';
import { ParcelTerrain } from './parcelTerrain';
import { newKept, planParcelTrees, planUnderstory } from './parcelTrees';
import { attachCountyBed } from '../../sim/roadState';
import type { RegionId } from '../../sim/regions';

describe('planParcelTrees', () => {
  const t = new ParcelTerrain(7);
  const trees = planParcelTrees(t, { margin: 20 });

  it('plants a timber stand, aspens and creek cottonwoods', () => {
    expect(trees.length).toBeGreaterThan(150);
    expect(trees.length).toBeLessThan(4000);
    const kinds = new Set(trees.map(s => s.kind));
    expect(kinds.has('conifer')).toBe(true);
    expect(kinds.has('broad')).toBe(true);
  });

  it('is deterministic for a seed', () => {
    expect(planParcelTrees(t, { margin: 20 })).toEqual(trees);
  });

  it('keeps trunks out of the creek and stands them on the ground', () => {
    for (const s of trees) {
      expect(creekDist(t.creek, s.x, s.z)).toBeGreaterThan(t.creek.halfWidth + 0.4);
      expect(s.y).toBeCloseTo(t.height(s.x, s.z), 6);
    }
  });

  it('respects exclusions (the cabin site)', () => {
    const blocked = (x: number, z: number) => x > 10 && x < 30 && z > 10 && z < 30;
    const some = planParcelTrees(t, { margin: 20, blocked });
    expect(some.some(s => blocked(s.x, s.z))).toBe(false);
  });
});

describe('parcel tree ids', () => {
  it('are stable across density and exclusions (marks and stumps survive replanting)', () => {
    const t = new ParcelTerrain(5);
    const full = planParcelTrees(t, { margin: 4 });
    const half = planParcelTrees(t, { margin: 4, density: 0.5, blocked: (x) => x < 20 });
    const byId = new Map(full.map(s => [s.id, s]));
    expect(new Set(full.map(s => s.id)).size).toBe(full.length);
    for (const s of half) {
      const f = byId.get(s.id)!;
      expect(f).toBeDefined();
      expect([f.x, f.z, f.kind]).toEqual([s.x, s.z, s.kind]);
    }
  });
});

describe('parcel trees by region', () => {
  const kinds = (region: RegionId, timber = 1, creek = true) => {
    const t = new ParcelTerrain(7, { region, timber, creek });
    const tr = planParcelTrees(t, { margin: 4 });
    return { n: tr.length, k: new Set(tr.map(s => s.kind)), maxScale: Math.max(...tr.map(s => s.scale)) };
  };
  it('each region plants its own woods', () => {
    expect(kinds('appalachia').k.has('broad')).toBe(true);
    expect(kinds('appalachia').n).toBeGreaterThan(400);
    const nw = kinds('north_woods', 1.4);
    expect(nw.k.has('conifer') && nw.k.has('oval')).toBe(true);
    const de = kinds('desert', 0.3, false);
    expect(de.n).toBeGreaterThan(10);
    expect(de.maxScale).toBeLessThan(1.4);                    // juniper, mesquite and palo verde, no tall timber
    const pnw = kinds('pnw', 1.4);
    expect(pnw.k.has('conifer')).toBe(true);
    expect(pnw.maxScale).toBeGreaterThan(1.5);                // big Douglas fir
    // the desert is not a conifer woodland: a regional mix of low trees and cacti
    expect(de.k.has('conifer')).toBe(false);
    const dk = kinds('desert', 1, false).k;
    for (const k of ['juniper', 'mesquite', 'paloverde', 'saguaro'] as const) expect(dk.has(k)).toBe(true);
    // the Texas hill country's Ashe juniper is a juniper, not a spruce
    expect(kinds('hill_country').k.has('conifer')).toBe(false);
    // the Plains: trees only along the creek
    expect(kinds('plains', 0.2, false).n).toBeLessThan(40);
    expect(kinds('plains', 0.2, true).n).toBeGreaterThan(kinds('plains', 0.2, false).n);
  });
});

describe('desert tree mix', () => {
  it('is mostly low trees: saguaro are sparse, no species outweighs the mix', () => {
    const t = new ParcelTerrain(11, { region: 'desert', timber: 1, creek: false });
    const tr = planParcelTrees(t, { margin: 4 });
    const n = (k: string) => tr.filter(s => s.kind === k).length;
    expect(tr.length).toBeGreaterThan(30);
    expect(n('saguaro')).toBeLessThan(tr.length * 0.2);
    expect(n('juniper') / tr.length).toBeLessThan(0.7);
    expect(n('mesquite') + n('paloverde')).toBeGreaterThan(0);
    // a cottonwood only where a creek really runs
    expect(n('broad')).toBe(0);
    const wet = planParcelTrees(new ParcelTerrain(11, { region: 'desert', timber: 1, creek: true }), { margin: 4 });
    expect(wet.some(s => s.kind === 'broad')).toBe(true);
  });
});

describe('the ground kept between plans', () => {
  it('gives the trees of a plan with nothing kept, whatever has been graded since', () => {
    let changed = 0, near = 0;
    for (const [seed, region] of [[7, 'mountain_west'], [3, 'ozarks'], [5, 'pnw'], [9, 'appalachia'], [4, 'north_woods']] as Array<[number, RegionId]>) {
      const t = new ParcelTerrain(seed, { region }), k0 = newKept(), k1 = newKept();
      const all = (kept: boolean, density = 1) => [...planParcelTrees(t, { margin: 26, density, ...(kept ? { kept: k0 } : {}) }), ...planUnderstory(t, { margin: 26, density, ...(kept ? { kept: k1 } : {}) })];
      const natural = JSON.stringify(all(true));
      const check = (what: string) => {
        const fresh = all(false);
        expect(all(true), `${region}: ${what}`).toEqual(fresh);
        expect(all(true, 0.5), `${region}: ${what}, half density`).toEqual(all(false, 0.5));
        if (JSON.stringify(fresh) !== natural) changed++;
        // `regraded` may cry wolf but never misses
        for (let i = 0; i < 4000; i++) {
          const x = -26 + (i * 7.31) % 119, z = -26 + (i * 3.17) % 119, n = t.natural(x, z), s = t.sample(x, z);
          if (t.regraded(x, z, n.h)) near++;
          else expect(s.h === n.h && s.forest === n.forest, `${region}: ${what} at ${x},${z}`).toBe(true);
        }
      };
      // (graded where trees stand, so each kind of work has a tree to change)
      const at = (i: number) => { const l = planParcelTrees(t, { margin: 0 }); const q = l[Math.floor(l.length * i / 7)]; return { x: q.x, z: q.z, h: t.natural(q.x, q.z).h }; };
      const a = at(1), b = at(2), c = at(3), d = at(4), e = at(5), f = at(6);
      check('nothing');
      t.setPads([{ x0: a.x - 3, z0: a.z - 3, x1: a.x + 3, z1: a.z + 3, y: a.h + 0.6, skirt: 2.5 }]); check('a pad');
      t.setPads([...t.pads, { x0: b.x - 4, z0: b.z - 4, x1: b.x + 4, z1: b.z + 4, y: b.h + 1.5, skirt: 6, slope: 0.4 }, { x0: c.x - 1, z0: c.z - 1, x1: c.x + 1, z1: c.z + 1, y: c.h, skirt: 1.4, lane: true }]); check('an embankment and a lane pad');
      t.setEarthworks([{ pts: [[d.x - 6, d.z], [d.x + 6, d.z]], height: 0.4, k: 1, gates: [] }, { pts: [[d.x, d.z - 6], [d.x, d.z + 6]], height: -0.4, k: 1, gates: [], wide: 2 }]); check('a berm and a ditch');
      t.setPits([{ x0: e.x - 1, z0: e.z - 1, x1: e.x + 1, z1: e.z + 1, floor: e.h - 3, k: 1 }]); check('a pit');
      t.setCuttings([{ x: f.x, z: f.z, dx: 1, dz: 0, len: 4, y0: f.h - 1, y1: f.h - 1, half: 0.8 }]); check('a cutting');
      attachCountyBed(t); check('the county road');
      t.setPads([]); t.setEarthworks([]); t.setPits([]); t.setCuttings([]); check('all taken up again');
    }
    expect(changed).toBeGreaterThan(20);
    expect(near).toBeGreaterThan(1000);
  });
});
