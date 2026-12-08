import { it } from 'vitest';
import { LODS, BONE, type V3 } from './animalKit';
import { posePoint } from './animalPose';
import { modelOf } from './animalModels';
it('search', () => {
  const m = modelOf('goat'), g = m.build(LODS[3]), pos = g.attributes.position, sk = g.attributes.aSkin;
  const bones = m.spec.bones as any[]; m.spec.rootPose!.lieDrop = 0;
  const pts: Array<{ b: number; p: V3 }> = [];
  for (let i = 0; i < pos.count; i++) pts.push({ b: Math.round(sk.getX(i)), p: [pos.getX(i), pos.getY(i), pos.getZ(i)] });
  const st = { phase: 0, gait: 0, graze: 0, seed: 0.3, time: 0.01, lie: 1 };
  const legMeas = (base: number) => {
    let ly = 1e9, hy = 1e9, hz = 0;
    for (const { b, p } of pts) if (b >= base && b <= base + 3) { const q = posePoint(m.spec, p, b, st); ly = Math.min(ly, q[1]); if (b === base + 3 && q[1] < hy) { hy = q[1]; hz = q[2]; } }
    return { ly, hy, hz };
  };
  let B = 1e9; for (const { b, p } of pts) if (b === BONE.ROOT) B = Math.min(B, posePoint(m.spec, p, b, st)[1]);
  const set = (base: number, a: number[]) => { for (let k = 0; k < 4; k++) bones[base + k].lie = a[k]; };
  const steps = (a: number, b: number, s: number) => { const r: number[] = []; for (let x = a; x <= b + 1e-9; x += s) r.push(+x.toFixed(2)); return r; };
  for (const [name, base, tz, r0, r1, r2] of [['fore', BONE.FL, 0.2, steps(-1.6, 0.6, 0.2), steps(0, 3.1, 0.2), steps(-3, 1.4, 0.2)], ['hind', BONE.HL, -0.25, steps(0.3, 1.5, 0.2), steps(-2.8, -1.0, 0.2), steps(0.2, 2.2, 0.2)]] as const) {
    let best: any = null;
    for (const a0 of r0) for (const a1 of r1) for (const a2 of r2) for (const a3 of [0, 0.3, 0.6]) {
      set(base, [a0, a1, a2, a3]);
      const { ly, hy, hz } = legMeas(base);
      if (ly < B - 0.012) continue;           // no leg part below the belly line
      const sc = Math.abs(hy - B) * 2 + Math.abs(hz - tz);
      if (!best || sc < best.sc) best = { sc, a: [a0, a1, a2, a3], ly: +ly.toFixed(3), hy: +hy.toFixed(3), hz: +hz.toFixed(3) };
    }
    console.log('SEARCH', name, 'belly', B.toFixed(3), JSON.stringify(best));
  }
});
