import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mulberry32 } from '../../sim/rng';
import { tracksAt, triggerDisaster, type DisasterKind } from '../../sim/disaster';
import { newGame } from '../../sim/state';
import { feltMarks, RECIPES } from '../../sim/felt/marks';
import type { FeltKind } from '../../sim/felt/types';
import { FOOT, footOf, placeMarks, touch, type PlaceHost, type Prop, type PropType } from './markPlacement';
import { EMBLEMS, RIDGE_TENT, partsOf } from './propShapes';
import { RoadsideProps } from './RoadsideProps';

const at = (type: PropType, o: Partial<Prop> = {}): Prop => ({ type, x: 0, y: 0, z: 0, rot: 0, scale: 1, color: 0x808080, markId: 'm.0', ...o });
const boxOf = (p: Prop): THREE.Box3 => { const b = new THREE.Box3(); for (const q of partsOf(p)) { q.geo.computeBoundingBox(); b.union(q.geo.boundingBox!); } return b; };
/** The width of a prop near a height: how far its triangles reach in x there. */
const widthAt = (p: Prop, y: number): number => { let w = 0; for (const { geo } of partsOf(p)) { const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < 3; k++) { const i0 = i + k, i1 = i + (k + 1) % 3, y0 = a.getY(i0), y1 = a.getY(i1); if ((y0 - y) * (y1 - y) <= 0 && y0 !== y1) w = Math.max(w, Math.abs(a.getX(i0) + (a.getX(i1) - a.getX(i0)) * (y - y0) / (y1 - y0))); } } return 2 * w; };

describe('the shapes of the roadside set (camp183)', () => {
  it('a tent stands ridge up: wide at the foot, narrow at the top, and taller than the people who sleep in it', () => {
    const t = at('tent'), b = boxOf(t);
    expect(b.max.y).toBeGreaterThan(0.29); expect(b.max.y).toBeLessThan(0.36);
    expect(widthAt(t, 0.03)).toBeGreaterThan(RIDGE_TENT.half * 1.8);
    expect(widthAt(t, 0.27)).toBeLessThan(0.12);   // (it was a prism lying on one side: as wide at the top as at the middle)
    expect(widthAt(at('tent', { look: 'dome' }), 0.2)).toBeLessThan(widthAt(at('tent', { look: 'dome' }), 0.05) * 0.7);
  });
  it('every prop stands on its foot and covers the ground it says it covers', () => {
    for (const type of Object.keys(FOOT) as PropType[]) {
      if (type === 'figure') continue;
      const b = boxOf(at(type, type === 'sign' ? { look: 'KEEP/OUT' } : {})), f = FOOT[type]!;
      expect(b.min.y, type).toBeGreaterThan(-0.03); expect(b.min.y, type).toBeLessThan(0.006);
      const cloth = type === 'flag';   // (a flag's cloth flies over the ground)
      if (!cloth) { expect(Math.max(-b.min.x, b.max.x), `${type} x`).toBeLessThanOrEqual(f.w + 0.012); expect(Math.max(-b.min.z, b.max.z), `${type} z`).toBeLessThanOrEqual(f.d + 0.012); }
    }
  });
  it('things are their real size: a barrier 32 in high and 10 ft long, a cone 28 in, a sandbag wall no higher than a chest', () => {
    const b = boxOf(at('barrier')); expect(b.max.y).toBeCloseTo(0.134, 2); expect(b.max.x - b.min.x).toBeCloseTo(0.49, 2);
    expect(boxOf(at('cone')).max.y).toBeCloseTo(0.117, 2);
    const s = boxOf(at('sandbags')).max.y; expect(s).toBeGreaterThan(0.13); expect(s).toBeLessThan(0.2);
  });
  it('faces outward: the material draws front faces only, so a barrier turned inside out or a letter facing the board would vanish', () => {
    const [body] = partsOf(at('barrier')); const q = body.geo.attributes.position; let vol = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i < q.count; i += 3) vol += A.fromBufferAttribute(q, i).dot(B.fromBufferAttribute(q, i + 1).cross(C.fromBufferAttribute(q, i + 2))) / 6;
    expect(vol).toBeGreaterThan(0.002);
    const sign = partsOf(at('sign', { look: 'KEEP/OUT' })), front = sign[3].geo.attributes.normal, back = sign[4].geo.attributes.normal;
    for (let i = 0; i < front.count; i++) { expect(front.getZ(i)).toBeGreaterThan(0.9); expect(back.getZ(i)).toBeLessThan(-0.9); }
  });
  it('each flag has an emblem of its own, cut into the cloth, and only cloth waves', () => {
    const looks = new Set<string>();
    for (const k of Object.keys(EMBLEMS)) {
      const cloth = partsOf(at('flag', { look: k })).filter(p => p.sway);
      expect(cloth.length, k).toBeGreaterThanOrEqual(2);
      // the strips cover the whole cloth once: no gap and nothing lying over it
      let area = 0; for (const { geo } of cloth) { const a = geo.attributes.position; for (let i = 0; i < a.count; i += 3) area += Math.abs((a.getX(i + 1) - a.getX(i)) * (a.getY(i + 2) - a.getY(i)) - (a.getX(i + 2) - a.getX(i)) * (a.getY(i + 1) - a.getY(i))) / 2; }
      expect(area, k).toBeCloseTo(0.3 * 0.2 * 0.95, 3);
      looks.add(cloth.map(c => c.color).join());
    }
    expect(looks.size).toBe(Object.keys(EMBLEMS).length);
    for (const t of ['tent', 'sandbags', 'barrier', 'sign', 'wire'] as const) expect(partsOf(at(t)).some(p => p.sway), t).toBe(false);
  });
  it('merges to one mesh with colors and sway in bytes, and stays light', () => {
    const P = new RoadsideProps(new THREE.Scene());
    P.set([at('tent', { lean: [0.2, 0] }), at('flag', { x: 2, look: 'invader' }), at('sandbags', { x: 4 }), at('tape', { x: 6, to: [0.7, 0.05, 0] })]);
    const g = P.mesh.geometry;
    expect(g.attributes.color.array).toBeInstanceOf(Uint8Array); expect(g.attributes.aSway.array).toBeInstanceOf(Int8Array);
    expect(P.triangles).toBeGreaterThan(500); expect(P.triangles).toBeLessThan(3500);
    // with no flag about it uses the world's plain shader, not one of its own
    const waving = P.mesh.material; P.set([at('tent')]);
    expect(P.mesh.material).not.toBe(waving); expect(P.mesh.geometry.attributes.aSway).toBeUndefined();
    P.dispose();
  });
});

describe('where the roadside set is laid (camp183)', () => {
  const r = mulberry32(5), trees = Array.from({ length: 260 }, () => ({ x: r() * 100, z: r() * 100 - 20, s: 0.5 + r() }));
  const host: PlaceHost = {
    size: 80, camp: { x: 30, z: 40 }, groundAt: (x, z) => Math.sin(x * 0.12) * 0.8 + Math.cos(z * 0.1) * 0.6, roadX: z => 72 + z * 0.01, roadHalf: 0.5, gateZ: 40,
    creekPt: (u, lat = 0) => [u, 60 + lat], creekNear: x => [x, 60], creekWaterY: () => -1, farms: [{ x: 10, z: 10, rot: 0 }, { x: 60, z: 78, rot: 0 }],
    boxOf: () => undefined, blocked: (x, z) => Math.hypot(x - 30, z - 40) < 3 || Math.abs(x - 72 - z * 0.01) < 1 || (Math.abs(z - 40) < 0.8 && x > 30 && x < 72), water: (_x, z) => Math.abs(z - 60) < 1,
    stands: (x, z, k) => trees.some(t => Math.hypot(t.x - x, t.z - z) < k + 0.4 * t.s),
  };
  const lay = (kind: FeltKind, day: number, h = host) => {
    const g = newGame(7);
    triggerDisaster(g.disaster, 0, kind as DisasterKind, g.seed, 14);
    g.disaster.hitAt = 20; g.clock.t = 20 + day; g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
    return placeMarks(g, feltMarks(g, day, null), h).props;
  };
  const kinds = Object.keys(RECIPES) as FeltKind[];
  it('for every disaster: nothing in a tree, in the creek, on the real road or in another prop, and all of it on the ground', () => {
    const bad: string[] = [], seen = new Set<PropType>();
    for (const k of kinds) for (const d of [3, 25]) {
      const ps = lay(k, d);
      expect(ps.length, k).toBeGreaterThan(0);
      const feet = ps.map(p => ({ p, f: footOf(p) }));
      feet.forEach(({ p, f }, i) => {
        seen.add(p.type);
        if (!f) return;
        const w = `${k} d${d} ${p.type}`;
        if (host.stands!(p.x, p.z, Math.min(f.w, f.d))) bad.push(`${w} in a tree`);
        if (p.afloat) return;   // (what the creek carries)
        if (host.water(p.x, p.z)) bad.push(`${w} in the creek`);
        if (Math.abs(p.x - host.roadX(p.z)) < host.roadHalf && !['barrier', 'sandbags', 'cone', 'post', 'figure'].includes(p.type)) bad.push(`${w} on the county road`);
        if (Math.abs(p.y - host.groundAt(p.x, p.z)) > 0.03) bad.push(`${w} off the ground`);
        for (let j = i + 1; j < feet.length; j++) { const o = feet[j]; if (p.type === 'flag' && o.p.type === 'flag' && Math.hypot(p.x - o.p.x, p.z - o.p.z) < 1.4) bad.push(`${w}s cloth to cloth`); if (o.f && touch(f, o.f)) bad.push(`${w} in a ${o.p.type}`); }
      });
    }
    expect(bad).toEqual([]);
    for (const t of ['tent', 'sandbags', 'barrier', 'wire', 'flag', 'sign', 'post', 'tape', 'cone', 'bundle', 'hearth', 'log', 'plank', 'figure'] as const) expect(seen.has(t), t).toBe(true);
  });
  it('a camp opens its tents to the fire and stays where it was pitched as the days go by', () => {
    const tents = (d: number) => lay('mass_exodus', d).filter(p => p.type === 'tent' && p.markId.includes('camp.r-'));
    const a = tents(3), b = tents(9), fire = lay('mass_exodus', 3).find(p => p.type === 'hearth' && p.markId === a[0].markId)!;
    expect(a.length).toBe(3);
    expect(b.map(p => [p.x, p.z])).toEqual(a.map(p => [p.x, p.z]));
    for (const t of a) { const dx = fire.x - t.x, dz = fire.z - t.z, l = Math.hypot(dx, dz); expect((Math.sin(t.rot) * dx + Math.cos(t.rot) * dz) / l).toBeGreaterThan(0.9); }
  });
  it('barriers and tape run across the road, not along it', () => {
    for (const p of lay('zombies', 7)) {
      if (p.type === 'barrier') expect(Math.abs(Math.cos(p.rot))).toBeGreaterThan(0.95);
      if (p.type === 'tape') expect(Math.abs(p.to![0])).toBeGreaterThan(Math.abs(p.to![2]) * 2);
    }
  });
  it('keeps barriers and sandbags off a steep bank: they move along the road to level ground, and are left out where there is none', () => {
    // the road climbs hard beyond z = 34 and lies level before it; then a hillside with no level ground at all
    const bank = (x: number, z: number): number => (z > 27 && z < 34 ? (z - 27) * 0.38 : z >= 34 ? 2.66 : 0) + x * 0.02;
    const heavy = (h: PlaceHost) => (['zombies', 'invasion'] as const).flatMap(k => lay(k, 7, h)).filter(p => p.type === 'barrier' || p.type === 'sandbags');
    const some = heavy({ ...host, groundAt: bank });
    expect(some.length).toBeGreaterThan(3);
    for (const p of some) expect(Math.hypot(...p.lean!), `${p.type} at ${p.z.toFixed(1)}`).toBeLessThan(0.22);
    expect(heavy({ ...host, groundAt: x => x * 0.35 })).toEqual([]);
  });
  it('a line of people stands behind a rope', () => {
    const q = lay('oil_shock', 14).filter(p => p.markId.startsWith('queue.'));
    expect(q.filter(p => p.type === 'post').length).toBeGreaterThanOrEqual(2);
    expect(q.some(p => p.type === 'tape' && p.look === 'rope')).toBe(true);
  });
  it('a roadblock stands on the county road and closes the far lane, never the near one, and never by the gate', () => {
    let n = 0;
    for (const k of kinds) for (const p of lay(k, 7)) {
      const lat = p.x - host.roadX(p.z);
      if (p.type === 'barrier') { n++; expect(lat, k).toBeGreaterThan(0.25); expect(lat).toBeLessThan(1); expect(Math.abs(p.z - host.gateZ)).toBeGreaterThan(6.5); }
      const f = footOf(p); if (f && Math.abs(lat) < 1.2 && lat < 0) expect(-lat - Math.min(f.w, f.d), `${k} ${p.type}`).toBeGreaterThan(0.75);   // (the near lane and its verge are clear)
    }
    expect(n).toBeGreaterThan(6);
  });
});
