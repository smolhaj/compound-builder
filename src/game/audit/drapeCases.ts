/**
 * Sheet-drape audit (docs/DECISIONS.md, "Drape layers"): everything laid on the ground (path ribbons, patches, the worn skirt at a building's foot,
 * the gravel aprons, the ground cover's cards, litter and stones) must sit on the ground the world draws NOW. The scene is built, lived in for a
 * year, then more is staked next to it (its pad is graded: the ground under what was already draped changes) and the layers are measured again.
 * Before the layers followed the terrain, a skirt lay up to 0.35 u (7 ft) over the new ground, or 0.1 u under it.
 * The wall-foot bands (contact shadows) and the lime lines of a plan nobody has started are measured too: before they followed the ground, a band hung up to
 * 1 u (20 ft) over a slope below the pad's edge and a plan's lime lines up to 1.4 u over it or 0.5 u under it.
 * AUDIT_FULL=1 runs all 14 steep lots and every region (slow).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAuditWorld, LATE_KINDS } from './harness';
import { drapeLayers, DRAPE_TOL } from './worldAudit';
import { makeLotSite } from '../../sim/lotListing';
import { STEEP_LOTS } from '../../sim/sceneAudit';
import { listings, type Site } from '../../sim/site';
import { REGION_IDS } from '../../sim/regions';
import { planStructure } from '../../sim/construction';
import { applyForPermit } from '../../sim/paperwork';
import { KIT, snapCenter } from '../buildkit/kit';
import { siteProblem } from '../buildkit/underground';
import { ownsAt } from '../../sim/land';

const FULL = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.AUDIT_FULL;
const lot = (i: number): Site => { const s = STEEP_LOTS[i]; return makeLotSite({ region: s.region, kind: s.kind, relief: s.relief, seed: s.seed, creek: s.creek }); };
const CORPUS: Array<[string, Site]> = FULL
  ? [...STEEP_LOTS.map((s, i) => [`steep${i} ${s.region}/${s.kind}`, lot(i)] as [string, Site]), ...REGION_IDS.map(r => [`${r}#0`, listings(3, r)[0]] as [string, Site])]
  : [['steep0 mountain_west hillside', lot(0)], ['steep1 mountain_west gorge', lot(1)], ['steep5 mountain_west bench', lot(5)], ['steep9 appalachia gorge', lot(9)], ['steep10 pnw hillside', lot(10)]];

type Priv = { _ws: { camera: THREE.PerspectiveCamera }; lived: { _last: number }; parcel: { natural(x: number, z: number): { h: number }; isCreek(x: number, z: number): boolean } };

/** `part` = [k, n]: this file runs every n-th place from k (drapeLayers.test.ts and drapeLayers2.test.ts are [0,2] and [1,2]). */
export function drapeShard(part: readonly [number, number]): void {
describe('layers draped on the ground follow the ground when it is graded again', () => {
  for (const [label, site] of CORPUS.filter((_, i) => i % part[1] === part[0])) {
    for (const snow of [0, 1]) {
      it(`${label}, ${snow ? 'snow' : 'bare'}`, { timeout: 240_000 }, () => {
        const a = buildAuditWorld(site, 3), world = a.world, G = world.groundAt, w = world as unknown as Priv;
        const cam = w._ws.camera;
        cam.position.set(a.camp[0] + 3, G(a.camp[0] + 3, a.camp[1]) + 0.4, a.camp[1]); cam.lookAt(a.camp[0], G(a.camp[0], a.camp[1]), a.camp[1]); cam.updateMatrixWorld(true);
        const frame = (): void => {
          for (let i = 0; i < 6; i++) {
            world.tick(0.1, 120, 200, 'auto' as never, undefined, 0);
            w.lived._last = 0;   // (the lived layer re-plans at most every 300 ms of wall time)
            world.updateAtmosphere({ dt: 0.1, time: i, hour: 12, night: 0, daylight: 1, wind: 0.1, rain: 0, cloud: 0.2, snow, viewportH: 800, battle: false } as never, a.g, snow ? 0 : 200);
            world.updatePeople(0.1, a.g, 12, 1);
          }
          a.scene.updateMatrixWorld(true);
        };
        for (const st of a.g.structures) st.finishedAt = -1600;   // a place lived in for years: skirts and wear are drawn
        world.syncStructures(a.g.structures.filter(x => !x.unplaced)); world.syncProgress(a.g.structures);
        frame();
        const bad = (tag: string): string[] => drapeLayers(a.scene, G).filter(r => r.min < -DRAPE_TOL || r.max > DRAPE_TOL).map(r => `${tag} ${r.layer}: ${r.min.toFixed(3)}..${r.max.toFixed(3)} u over ${r.n} points (worst at ${r.at.map(v => v.toFixed(1))})`);
        const rows0 = drapeLayers(a.scene, G);
        expect(rows0.some(r => r.layer === 'path_skirts'), 'the skirts are drawn').toBe(true);
        expect(rows0.some(r => r.layer === 'contact_shadows'), 'the wall-foot bands are drawn').toBe(true);
        expect(bad('built')).toEqual([]);
        // stake more next to what stands (not finished: the layers' own keys do not change, only the ground does)
        for (const [k, dx, dz] of LATE_KINDS) {
          let done = false;
          for (let r = 0; r <= 10 && !done; r += 0.5) for (let i = 0; i < 12 && !done; i++) {
            const an = i / 12 * 6.283, [sx, sz] = snapCenter(KIT[k], a.camp[0] + dx + Math.cos(an) * r, a.camp[1] + dz + Math.sin(an) * r, 0);
            const q = { height: (x: number, z: number) => w.parcel.natural(x, z).h, owned: (x: number, z: number) => ownsAt(a.g, x, z), water: (x: number, z: number) => w.parcel.isCreek(x, z), blocked: () => false };
            if (siteProblem(KIT[k], sx, sz, 0, q, a.g.structures) !== null) continue;
            const st = planStructure(a.g, k, sx, sz, 0); applyForPermit(a.g, st); st.permit = 'ok'; done = true;
          }
        }
        world.syncStructures(a.g.structures.filter(x => !x.unplaced)); world.syncProgress(a.g.structures);
        frame();
        expect(drapeLayers(a.scene, G).some(r => r.layer === 'plan_mark'), 'the lime lines of the new plans are drawn').toBe(true);
        expect(bad('after staking')).toEqual([]);
      });
    }
  }
});
}
