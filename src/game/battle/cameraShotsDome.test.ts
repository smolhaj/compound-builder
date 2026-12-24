import { LONG_TEST_MS } from '../../testTime';
import { describe, expect, it } from 'vitest';
import { auditPose, poseAt } from './director';
import { obstaclesOf } from './cameraObstacles';
import { place } from '../../sim/raidTestKit';
import { domesOf } from '../../sim/dome/standing';
import { ground, boxes, cuts } from './cameraShotsKit';

/** Split out of cameraShots.test.ts so the long staged-fight sweeps run in parallel workers (docs: Test cost 128). */
describe('a dome\'s airlock modules are solid to the camera', () => {
  const mkDome = (kind: string) => { const g = place(3, 'hardcore', 'armed'); g.structures.push({ id: 'dm', kind, x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never); return g; };
  it.each(['dome_geodesic', 'dome_glass', 'dome_arcology'])('%s: every chamber (the person airlock and the vehicle port, side by side) is boxed from its inner door out past the shell', kind => {
    const g = mkDome(kind), dome = domesOf(g)[0], bx = obstaclesOf(g).filter(b => b.id === 'dome_airlock');
    expect(dome.airlocks.length).toBeGreaterThanOrEqual(2);
    const inBox = (x: number, z: number) => bx.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.h >= 0.5);
    for (const l of dome.airlocks) for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(inBox(l.inX + (l.outX - l.inX) * f, l.inZ + (l.outZ - l.inZ) * f), `${kind} airlock ${l.index} at ${f}`).toBe(true);
  });
  it('the old failure (a shot inside the glass dome\'s lock, the picture one dark panel): over many staged fights no shot puts the eye in or hugging a chamber, the gate shot included', { timeout: LONG_TEST_MS }, () => {
    const g = mkDome('dome_glass'), chambers = obstaclesOf(g).filter(b => b.id === 'dome_airlock'), all = [...boxes(), ...chambers];
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) for (const { s, actors } of cuts(seed, all)) {
      kinds.add(s.kind);
      for (const t of [0, s.hold / 2, s.hold]) {
        const p = poseAt(s, s.since + t), au = auditPose(p.eye, p.look, p.fov, all, actors, ground);
        expect(au.inside, `seed ${seed} ${s.kind} t=${t}`).toBeNull();
        for (const b of chambers) {
          const dx = Math.max(b.x0 - p.eye.x, 0, p.eye.x - b.x1), dz = Math.max(b.z0 - p.eye.z, 0, p.eye.z - b.z1);
          if (p.eye.y < b.h + 0.3) expect(Math.hypot(dx, dz), `seed ${seed} ${s.kind} t=${t}: the eye is ${Math.hypot(dx, dz).toFixed(2)} from a chamber`).toBeGreaterThanOrEqual(0.25);
        }
      }
    }
    expect(kinds.has('gate')).toBe(true);
  });
});
