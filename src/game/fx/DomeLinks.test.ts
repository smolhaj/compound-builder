import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { earthProfile, portal, portalEarth, portalMound, linkRunInside, LINK_MODULE_LEN, LINK_MODULE_DOOR_IN } from './DomeLinks';
import { setGroundOverride } from '../../sim/terrainState';
import { place } from '../../sim/raidTestKit';
import { DOME_KIND } from '../../sim/dome/tiers';
import { domesOf } from '../../sim/dome/standing';
import { orderLink, linksOf } from '../../sim/dome/links';

describe('tunnel portal', () => {
  it('stands on the terrain on a slope: nothing hangs below the lowest ground or rises above a person-high headwall', () => {
    const ground = (x: number, z: number) => 0.2 * x - 0.1 * z;
    const out: THREE.BufferGeometry[] = [];
    portal(out, 1, 2, 0.7, 0.34, ground);
    expect(out.length).toBe(5);
    const lo = Math.min(...[0, 0.34, 0.7, 1.0, 1.3].flatMap(d => [-0.56, -0.17, 0, 0.17, 0.56].map(a => ground(1 + Math.sin(0.7) * d + Math.cos(0.7) * a, 2 + Math.cos(0.7) * d - Math.sin(0.7) * a))));
    for (const g of out) { g.computeBoundingBox(); const b = g.boundingBox!; expect(b.min.y).toBeGreaterThanOrEqual(lo - 0.02); expect(b.max.y).toBeLessThan(lo + 0.45); }
  });
});

describe('tunnel portal mound', () => {
  it('is long and high enough to read from the air, and low enough to stay a mound', () => {
    const m = portalMound(0.34);
    expect(m.mLen * 2).toBeGreaterThanOrEqual(1.0);       // about 25 ft of earth over the run
    expect(m.mH).toBeGreaterThan(0.15);                   // 3 ft at the crown at least
    expect(m.mH).toBeLessThan(0.28);                      // and well under a house wall
    expect(m.headW).toBeGreaterThan(0.34);                // the headwall frames the cutting
    expect(m.openW).toBeLessThan(m.headW);
    expect(m.openH).toBeLessThan(m.headH);
  });
  it('the mound starts beyond the headwall, and the headwall is added to the geometry', () => {
    const out: THREE.BufferGeometry[] = [];
    portal(out, 0, 0, 0, 0.34, () => 0);
    expect(out.length).toBe(5);
    const m = portalMound(0.34);
    expect(m.mx - m.mLen).toBeGreaterThan(0.34);
  });
});

describe('link runs meet both shells', () => {
  // The run is drawn from the dome's footprint half-size plus LINK_RUN_PAD (HomesteadWorld, `onDome` trim); the airlock module stands from the shell's door point out to
  // LINK_MODULE_LEN. The run's first drawn point must lie inside the module, past its inner door and not beyond its outer door, for every tier pair and both link kinds.
  const tiers = ['earthen', 'geodesic', 'glass', 'arcology'] as const;
  for (const a of tiers) for (const b of tiers) for (const kind of ['walkway', 'tunnel'] as const) {
    it(`${a} to ${b} ${kind}: the drawn run starts inside the airlock module at both ends`, () => {
      setGroundOverride({ h: () => 0, creek: null });
      try {
        const g = place(3, 'standard', 'bare'); g.perimeter = []; g.money = 50_000_000;
        const gap = 40;
        g.structures.push({ id: 'dA', kind: DOME_KIND[a], x: 33 - gap / 2, z: 33, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }, { id: 'dB', kind: DOME_KIND[b], x: 33 + gap / 2, z: 33, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
        orderLink(g, 'dA', 'dB', kind);
        const ls = linksOf(g);
        if (!ls.length) return;      // (a tier pair the rules refuse to link: nothing to draw)
        for (const d of domesOf(g)) {
          const lk = d.airlocks.find(x => x.role === 'link'); if (!lk) continue;
          const door = Math.hypot(lk.x - d.x, lk.z - d.z), inside = linkRunInside([d]), at = (rho: number) => inside(d.x + (lk.x - d.x) / door * rho, d.z + (lk.z - d.z) / door * rho);
          expect(Math.abs(d.r - door)).toBeLessThan(0.06);                          // the dome's radius is the shell's door point
          const outer = door + LINK_MODULE_LEN - LINK_MODULE_DOOR_IN;
          expect(at(door - 0.2)).toBe(true);                                        // inside the shell: undrawn
          expect(at(outer + 0.02)).toBe(false);                                     // past the module's outer door: drawn
          expect(at(outer - 0.12)).toBe(true);                                      // the run begins within 0.12 u of the outer door, inside the module (no gap)
        }
      } finally { setGroundOverride(null); }
    });
  }
});

describe('the earth banked at a tunnel mouth', () => {
  const w = 0.34, ground = (x: number, z: number) => 0.15 * x - 0.08 * z;
  it('meets the ground with no rim, leaves the cutting open and stays under the headwall', () => {
    const m = portalMound(w), run = m.mx + m.mLen;
    let top = 0;
    for (let d = -0.4; d < run + 0.1; d += 0.02) for (let a = -0.9; a <= 0.9; a += 0.02) {
      const h = earthProfile(a, d, w); top = Math.max(top, h);
      expect(h).toBeGreaterThanOrEqual(0);
      if (Math.abs(a) < w / 2 - 0.01 && d < 0.38) expect(h).toBe(0);
      if (Math.abs(a) > 0.72 || d > run || d < -0.3) expect(h).toBeLessThan(0.002);
    }
    expect(top).toBeGreaterThan(0.2); expect(top).toBeLessThan(m.headH - 0.05);
    // soft toe: the last tenth of the bank is nearly flat
    expect(earthProfile(0.68, 0.7, w)).toBeLessThan(0.02);
  });
  it('is drawn as ground: smooth normals, the terrain material\'s attributes, on the slope it stands on', () => {
    const g = portalEarth(3, -2, 0.7, w, ground), p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (const k of ['aForest', 'aField']) expect(g.getAttribute(k).count).toBe(p.count);
    for (let i = 0; i < p.count; i++) {
      const over = p.getY(i) - ground(p.getX(i), p.getZ(i));
      expect(over).toBeGreaterThan(-0.02); expect(over).toBeLessThan(0.3);
      expect(n.getY(i)).toBeGreaterThan(0.75);            // never steep enough to be drawn as bare rock
    }
    const e = g.getIndex()!; const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let t = 0; t < e.count; t += 3) { A.fromBufferAttribute(p, e.getX(t)); B.fromBufferAttribute(p, e.getX(t + 1)); C.fromBufferAttribute(p, e.getX(t + 2)); expect(B.sub(A).cross(C.sub(A)).y).toBeGreaterThan(0); }
  });
});
