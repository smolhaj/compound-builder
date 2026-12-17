import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildFigure, loft } from './figureGeometry';
import {
  AIM_STANCE, ELBOW_Y, ELBOW_ZONE, EYE_Y, FIGURE_TRI_BUDGET, HEAD_C, HEAD_RY, HEAD_RZ, HIP_Y, KNEE_Y, KNEE_ZONE, L, SHIN, WRIST_Y, jointShare, THIGH, NEAR_CAP, P, PL_HC, PL_K, PL_LIMB0, PL_METAL, SHOULDER_Y, SH_X, type FigureLod,
} from './figureDims';
import { FigureLayer, FIG_POSE, lodForDistance, setFigureCamera } from './figureKit';

const LODS: FigureLod[] = ['near', 'mid', 'far'];
const builds = Object.fromEntries(LODS.map(l => [l, buildFigure(l)])) as Record<FigureLod, ReturnType<typeof buildFigure>>;

function decode(code: number): { part: number; limb: number; metal: boolean } {
  const v = code % PL_HC, metal = v >= PL_METAL - 0.5, r = v - (metal ? PL_METAL : 0);
  const limb = Math.floor(r / PL_K + 0.001) - PL_LIMB0;
  return { part: r - (limb + PL_LIMB0) * PL_K, limb, metal };
}

describe('figure geometry: triangle budget per level of detail', () => {
  for (const lod of LODS) {
    it(`${lod}: at most ${FIGURE_TRI_BUDGET[lod]} triangles for the whole model (optional parts included)`, () => {
      expect(builds[lod].triangles).toBeLessThanOrEqual(FIGURE_TRI_BUDGET[lod]);
      expect(builds[lod].triangles).toBeGreaterThan(40);
    });
  }
  it('each level is lighter than the one before', () => {
    expect(builds.mid.triangles).toBeLessThan(builds.near.triangles);
    expect(builds.far.triangles).toBeLessThan(builds.mid.triangles);
  });
  it('the old single model was about 600 triangles: the far and mid models are not heavier than a crowd model needs', () => {
    expect(builds.far.triangles).toBeLessThanOrEqual(260);
    expect(builds.mid.triangles).toBeLessThanOrEqual(1000);
  });
});

describe('figure geometry: shape', () => {
  const g = builds.near.geometry, pos = g.attributes.position as THREE.BufferAttribute, pl = g.attributes.aPL as THREE.BufferAttribute;

  it('every vertex has a unit normal and a part / limb code', () => {
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 7) {
      const l = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      expect(Math.abs(l - 1)).toBeLessThan(0.02);
      const d = decode(pl.getX(i));
      expect(d.part).toBeGreaterThanOrEqual(0); expect(d.part).toBeLessThanOrEqual(P.HORSE);
      expect(Math.abs(d.limb)).toBeLessThanOrEqual(L.SHIN);
    }
  });

  it('faces point outward on every closed part (no inside-out limbs)', () => {
    const groups = new Map<number, number[]>();
    for (let t = 0; t < pos.count / 3; t++) { const k = pl.getX(t * 3); (groups.get(k) ?? groups.set(k, []).get(k)!).push(t); }
    const bad: string[] = [];
    for (const [k, tris] of groups) {
      const d = decode(k);
      if (d.part === P.BEARD || d.part === P.SCARF || d.part === P.UMB_CANOPY || d.part === P.LONGHAIR || d.part === P.HAIR || d.part === P.TAIL || d.part === P.VEST) continue;   // open shells, cones, overlapping boxes
      if (d.part === P.SKIN && Math.abs(d.limb) === L.FORE) continue;                                                                                              // the hand: many small tubes round one centroid
      const c = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3(), n = new THREE.Vector3();
      const cent = tris.map(t => new THREE.Vector3().fromBufferAttribute(pos, t * 3).add(a.fromBufferAttribute(pos, t * 3 + 1)).add(b.fromBufferAttribute(pos, t * 3 + 2)).multiplyScalar(1 / 3));
      cent.forEach(v => c.add(v)); c.multiplyScalar(1 / cent.length);
      let out = 0;
      tris.forEach((t, i) => {
        a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); cc.fromBufferAttribute(pos, t * 3 + 2);
        n.copy(b).sub(a).cross(cc.clone().sub(a));
        if (n.dot(cent[i].clone().sub(c)) > 0) out++;
      });
      if (out / tris.length < 0.75) bad.push(`part ${d.part} limb ${d.limb}: ${(out / tris.length).toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });

  it('is symmetric left and right for the limbs (+x and -x counterparts have the same triangle count)', () => {
    const count = new Map<number, number>();
    for (let t = 0; t < pos.count / 3; t++) { const k = pl.getX(t * 3); count.set(k, (count.get(k) ?? 0) + 1); }
    for (const [k, n] of count) {
      const d = decode(k);
      if (d.limb === 0 || d.limb < 0) continue;
      const mirror = k - (d.limb + PL_LIMB0) * PL_K + (-d.limb + PL_LIMB0) * PL_K;
      if (count.has(mirror)) expect(count.get(mirror)).toBe(n);
    }
  });

  it('an adult stands about 7 heads tall with the crown at 0.54 to 0.56 (authored 2x)', () => {
    let top = 0, bottom = 1;
    for (let i = 0; i < pos.count; i++) {
      const d = decode(pl.getX(i));
      if (d.part > P.SHOE && d.part !== P.LONGHAIR && d.part !== P.TAIL && d.part !== P.BUN) continue;     // body, hair, no tools / gear / umbrella
      top = Math.max(top, pos.getY(i)); bottom = Math.min(bottom, pos.getY(i));
    }
    expect(top).toBeGreaterThan(0.535); expect(top).toBeLessThan(0.565);
    expect(bottom).toBeGreaterThan(-0.004); expect(bottom).toBeLessThan(0.004);
    const heads = top / (2 * HEAD_RY);
    expect(heads).toBeGreaterThan(6.8); expect(heads).toBeLessThan(7.6);
  });

  it('the hand hangs to about mid-thigh and the head sits over the neck', () => {
    let lowest = 1;
    for (let i = 0; i < pos.count; i++) { const d = decode(pl.getX(i)); if (d.part === P.SKIN && Math.abs(d.limb) === L.FORE) lowest = Math.min(lowest, pos.getY(i)); }
    expect(lowest).toBeGreaterThan(0.165); expect(lowest).toBeLessThan(0.25);
    expect(HEAD_C - HEAD_RY).toBeGreaterThan(SHOULDER_Y + 0.02);
    expect(KNEE_Y).toBeLessThan(HIP_Y);
    expect(SH_X).toBeGreaterThan(0.05);
  });
});

describe('figure geometry: skinned joints, hands and face (people art 4)', () => {
  const g = builds.near.geometry, pos = g.attributes.position as THREE.BufferAttribute, pl = g.attributes.aPL as THREE.BufferAttribute;
  /** Vertex positions of one part on the +x side (limb sign +) at rest height y (within 1 micron), as sorted strings. */
  const ringAt = (part: number, limb: number, y: number): string[] => {
    const out = new Set<string>();
    for (let i = 0; i < pos.count; i++) {
      const d = decode(pl.getX(i));
      if (d.part === part && d.limb === limb && Math.abs(pos.getY(i) - y) < 1e-6) out.add([pos.getX(i), pos.getY(i), pos.getZ(i)].map(v => v.toFixed(5)).join(','));
    }
    return [...out].sort();
  };
  it('the upper and lower arm and the thigh and shin share one ring at the joint (the shader bends it as one skin: no ball)', () => {
    for (const [part, up, lo, y] of [[P.SHIRT, L.UPPER, L.FORE, ELBOW_Y], [P.PANTS, L.THIGH, L.SHIN, KNEE_Y]] as const) {
      const a = ringAt(part, up, y), b = ringAt(part, lo, y);
      expect(a.length).toBeGreaterThan(6);
      expect(b).toEqual(a);
    }
  });
  it('there are rings across each blend zone, so the bend has geometry to curve through', () => {
    for (const [part, up, lo, y, z] of [[P.SHIRT, L.UPPER, L.FORE, ELBOW_Y, ELBOW_ZONE], [P.PANTS, L.THIGH, L.SHIN, KNEE_Y, KNEE_ZONE]] as const) {
      expect(ringAt(part, up, y + z).length).toBeGreaterThan(6);
      expect(ringAt(part, lo, y - z).length).toBeGreaterThan(6);
      expect(ringAt(part, up, y + z / 2).length + ringAt(part, lo, y - z / 2).length).toBeGreaterThan(6);
    }
  });
  it('the joint share runs 0 above the zone, 0.5 at the joint and 1 below, and rises smoothly', () => {
    for (const joint of ['elbow', 'knee'] as const) {
      const y = joint === 'elbow' ? ELBOW_Y : KNEE_Y, z = joint === 'elbow' ? ELBOW_ZONE : KNEE_ZONE;
      expect(jointShare(joint, y + z + 0.001)).toBe(0);
      expect(jointShare(joint, y)).toBeCloseTo(0.5, 6);
      expect(jointShare(joint, y - z - 0.001)).toBe(1);
      let prev = -1;
      for (let k = 0; k <= 20; k++) { const w = jointShare(joint, y + z - (2 * z * k) / 20); expect(w).toBeGreaterThanOrEqual(prev); prev = w; }
    }
  });
  it('no sphere is left at an elbow or a knee (the joint caps are gone at near and mid)', () => {
    for (const lod of ['near', 'mid'] as const) {
      const gg = builds[lod].geometry, p = gg.attributes.position as THREE.BufferAttribute, q = gg.attributes.aPL as THREE.BufferAttribute;
      let capped = 0;
      for (let i = 0; i < p.count; i++) {
        const d = decode(q.getX(i));
        if ((d.part === P.SHIRT && Math.abs(d.limb) === L.UPPER) && p.getY(i) < ELBOW_Y - 1e-6) capped++;           // an upper arm vertex below the elbow = a ball
        if ((d.part === P.PANTS && Math.abs(d.limb) === L.THIGH) && p.getY(i) < KNEE_Y - 1e-6) capped++;
      }
      expect(capped).toBe(0);
    }
  });
  it('near hand: relaxed and half closed, a thumb that splays forward, fingers that curl in toward the palm, a palm that is wider than it is thick', () => {
    let minX = 9, maxX = -9, minZ = 9, maxZ = -9, lowY = 1;
    for (let i = 0; i < pos.count; i++) {
      const d = decode(pl.getX(i));
      if (d.part !== P.SKIN || d.limb !== L.FORE || pos.getY(i) > WRIST_Y - 0.004) continue;     // the +x hand below the wrist
      minX = Math.min(minX, pos.getX(i)); maxX = Math.max(maxX, pos.getX(i)); minZ = Math.min(minZ, pos.getZ(i)); maxZ = Math.max(maxZ, pos.getZ(i)); lowY = Math.min(lowY, pos.getY(i));
    }
    expect(maxZ).toBeGreaterThan(0.018);                    // the thumb stands forward of the palm
    expect(minZ).toBeLessThan(-0.01);                       // the little finger side
    expect(maxX - minX).toBeGreaterThan(0.012);             // the fingers curl in (a flat hand would be about 0.012 thick)
    expect(maxX - minX).toBeLessThan(0.035);
    expect(maxZ - minZ).toBeGreaterThan(maxX - minX);       // wider than thick
    expect(WRIST_Y - lowY).toBeGreaterThan(0.045);          // a hand's length, within the figure's 0.056 hand
    expect(WRIST_Y - lowY).toBeLessThan(0.075);
    expect(minX).toBeLessThan(0.062 - 0.008);               // curled in past the palm
  });
  it('near face: lips, eyelids and a nose bridge stand proud of the skull at their heights', () => {
    const front = HEAD_RZ * 0.95;
    const proud = (y0: number, y1: number, dx: number): boolean => {
      for (let i = 0; i < pos.count; i++) {
        const d = decode(pl.getX(i));
        if (d.part === P.SKIN && d.limb === 0 && pos.getY(i) > y0 && pos.getY(i) < y1 && Math.abs(Math.abs(pos.getX(i)) - dx) < 0.0045 && pos.getZ(i) > front + 0.0015) return true;
      }
      return false;
    };
    expect(proud(EYE_Y - 0.0245, EYE_Y - 0.0215, 0)).toBe(true);        // upper lip
    expect(proud(EYE_Y - 0.0295, EYE_Y - 0.0265, 0)).toBe(true);        // lower lip
    expect(proud(EYE_Y + 0.0035, EYE_Y + 0.0065, 0.0125)).toBe(true);   // eyelid
    expect(proud(EYE_Y - 0.0035, EYE_Y - 0.0015, 0)).toBe(true);        // nose bridge
  });
});

describe('loft', () => {
  it('a z lofted shoe-like tube has outward faces too', () => {
    const g = loft([{ y: 0, rx: 0.01, rz: 0.01 }, { y: 0.05, rx: 0.012, rz: 0.012 }], 8, 'both', true);
    const p = g.attributes.position as THREE.BufferAttribute, ix = g.index!;
    let out = 0, n = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(p, ix.getX(i)); b.fromBufferAttribute(p, ix.getX(i + 1)); c.fromBufferAttribute(p, ix.getX(i + 2));
      const nm = b.clone().sub(a).cross(c.clone().sub(a)), cen = a.clone().add(b).add(c).multiplyScalar(1 / 3);
      if (Math.abs(nm.z) > 0.6 * nm.length()) continue;       // the end caps
      n++; if (nm.x * cen.x + nm.y * cen.y > 0) out++;
    }
    expect(out / n).toBeGreaterThan(0.8);
  });
});

describe('figure layer levels of detail', () => {
  it('sorts figures by distance from the camera into near, mid and far meshes and caps the near ones', () => {
    const scene = new THREE.Scene(), layer = new FigureLayer(scene, 40, 'lodtest');
    const wear = { shirt: 0x884422, pants: 0x223355, skin: 0xe0ac7e, hair: 0x3a2618, pack: 0x222222, hasPack: false, longHair: false, shoe: 0.1, coat: 0 as const, shorts: false, hat: -1 };
    setFigureCamera(0, 1, 0);
    for (let i = 0; i < 30; i++) {
      layer.setWear(i, wear);
      // 15 within 3 units, 5 at 10 units, 10 at 40 units
      const d = i < 15 ? 1 + i * 0.1 : i < 20 ? 10 : 40;
      layer.setPose(i, { x: d, y: 0, z: 0, rot: 0, scale: 1, pose: FIG_POSE.STAND, phase: 0, amp: 0 });
    }
    layer.commit(30, true);
    expect(layer.lodCounts.near).toBe(NEAR_CAP);
    expect(layer.lodCounts.mid).toBe(15 - NEAR_CAP + 5);
    expect(layer.lodCounts.far).toBe(10);
    expect(layer.meshes.near.count + layer.meshes.mid.count + layer.meshes.far.count).toBe(30);
    expect(layer.meshes.far.visible).toBe(true);
    // triangles drawn by the layer
    const tris = (m: THREE.InstancedMesh): number => (m.geometry.attributes.position.count / 3) * m.count;
    const total = tris(layer.meshes.near) + tris(layer.meshes.mid) + tris(layer.meshes.far);
    expect(total).toBeLessThan(30 * FIGURE_TRI_BUDGET.near);
    layer.dispose();
  });

  it('lodForDistance follows the quality tier', () => {
    expect(lodForDistance(2, 'medium')).toBe('near');
    expect(lodForDistance(12, 'medium')).toBe('mid');
    expect(lodForDistance(50, 'medium')).toBe('far');
    expect(lodForDistance(6, 'low')).toBe('mid');
    expect(lodForDistance(6, 'high')).toBe('near');
  });
});

describe('standing on the ground', () => {
  // the ankle's height under the hip for a leg with hip angle a and knee fold k (positive = back / bent back)
  const reach = (a: number, k: number): number => THIGH * Math.cos(a) + SHIN * Math.cos(a + k);
  it('both feet of the aiming stance reach the ground within 4 mm (authored units): no hovering rifleman', () => {
    const back = reach(AIM_STANCE.backA, AIM_STANCE.backK), front = reach(AIM_STANCE.frontA, AIM_STANCE.frontK);
    expect(Math.abs(back - front)).toBeLessThan(0.004);
    expect(THIGH + SHIN - Math.max(back, front)).toBeLessThan(0.004);
  });
  it('the relaxed stand (hips forward 0.09, knees bent 0.19) keeps the feet within 3 mm of the straight leg', () => {
    expect(THIGH + SHIN - reach(-0.09, 0.19)).toBeLessThan(0.003);
  });
});
