/**
 * Walls, roads and trees on a full homestead (docs/DECISIONS.md, "Sweep follow-ups"): the late-game compound (a dozen houses and sheds, the fortify ring,
 * the gate house) built headless on the classic forty of each region. No wall across the drive without a gate, none on the county road, the gate house on
 * the drive; no tree standing in a building or on a wall line, and no crown reaching more than 35 % of its radius over a roof.
 * AUDIT_FULL=1 runs every region x two seeds. PLACEMENT_REPORT=file appends one line per place.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from './harness';
import { crownsOverBuildings, propsInBuildings, treesOnBuildings, wallsOnRoads, wallsThroughBuildings, waterClips } from './worldAudit';
import * as THREE from 'three';
import { CLASSIC } from '../../sim/site';
import { planStructure } from '../../sim/construction';
import { CAMP_CLEAR } from '../../sim/rings';
import { PERIMETER, planRun } from '../../sim/perimeter';
import { REGION_IDS, type RegionId } from '../../sim/regions';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const FULL = !!env('AUDIT_FULL');
const places: Array<[RegionId, number]> = FULL ? REGION_IDS.flatMap(r => [3, 7].map(s => [r, s] as [RegionId, number])) : [['ozarks', 7], ['new_england', 7], ['desert', 7], ['rust_belt', 7], ['hill_country', 7]];

describe('walls, roads and trees on a full homestead', () => {
  for (const [region, seed] of places) {
    it(`${region} seed ${seed}`, { timeout: 180_000 }, () => {
      const a = buildAuditWorld({ ...CLASSIC, region }, seed, 'built', 1, 'medium', true);
      expect(a.g.structures.length, 'a full compound').toBeGreaterThan(20);
      const roads = wallsOnRoads(a.world, a.g), trees = treesOnBuildings(a.world), crowns = crownsOverBuildings(a.world);
      const out = env('PLACEMENT_REPORT');
      if (out) { const mod = 'node:fs'; void (import(/* @vite-ignore */ mod) as Promise<{ appendFileSync(p: string, d: string): void }>).then(fs => fs.appendFileSync(out, `${region} ${seed}\troads ${roads.length}\ttrees ${trees.length}\tcrowns ${crowns.length}\n`)); }
      expect(roads.map(r => `${r.what}: ${r.detail}`)).toEqual([]);
      expect(wallsThroughBuildings(a.world, a.g).map(r => `${r.what}: ${r.detail}`)).toEqual([]);
      expect(waterClips(a.world, a.g).map(r => `${r.what}: ${r.detail}`)).toEqual([]);
      expect(propsInBuildings(a.world).map(r => `${r.what}: ${r.detail}`)).toEqual([]);
      expect(trees.map(t => `${t.what} (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`)).toEqual([]);
      expect(crowns.map(c => `crown r ${c.r.toFixed(2)} at (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`)).toEqual([]);
    });
  }
});

describe('water against roads and buildings (clip audit)', () => {
  it('flags a moat laid across the drive and one that stops in open ground, and a place with none is clean', { timeout: 180_000 }, () => {
    const a = buildAuditWorld({ ...CLASSIC, region: 'ozarks' }, 7, 'built', 1, 'medium', true);
    expect(waterClips(a.world, a.g)).toEqual([]);
    const d = a.world.access.drive, mid = d[Math.floor(d.length / 2)];
    planRun(a.g, 'moat', [[mid[0] - 3, mid[1] - 3], [mid[0] + 3, mid[1] + 3]], []);
    a.world.syncPerimeter(a.g.perimeter, a.g.clock.t);
    const bad = waterClips(a.world, a.g).map(r => r.what);
    expect(bad).toContain('moat on a road or a building');
    expect(bad).toContain('moat ends in open ground');
  });
});

describe('the camp, the ring towers and a dome over the compound (scene clip audit, claude/domefix-1)', () => {
  it('two rings: no tower or other building stands on the camp, its yard or its stock', { timeout: 180_000 }, () => {
    const a = buildAuditWorld({ ...CLASSIC, region: 'ozarks' }, 7, 'built', 2, 'medium', false);
    expect(propsInBuildings(a.world).map(r => `${r.what}: ${r.detail}`)).toEqual([]);
    for (const st of a.g.structures) if (/^watchtower/.test(st.kind) || st.kind === 'rise_lookout') expect(Math.hypot(st.x - a.camp[0], st.z - a.camp[1]), `${st.kind} ${st.id} by the camp`).toBeGreaterThan(CAMP_CLEAR - 0.01);
  });

  it('a glass dome staked over the walled camp: the camp is not drawn, the walls and drains stop at its edge and nothing is left inside it', { timeout: 180_000 }, () => {
    const a = buildAuditWorld({ ...CLASSIC, region: 'ozarks' }, 7, 'built', 1, 'medium', false);
    const { g, world } = a;
    const wall = g.perimeter.find(q => !q.hostId && PERIMETER[q.kind].blocks.people >= 0.5 && q.pts.length > 4)!;
    const at = wall.pts[2];   // (a glass dome staked over a stretch of the wall)
    const st = planStructure(g, 'dome_glass', at[0], at[1], 0);
    st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0;
    world.syncStructures(g.structures.filter(x => !x.unplaced));
    world.syncProgress(g.structures);
    world.syncPerimeter(g.perimeter, g.clock.t);
    for (let i = 0; i < 3; i++) world.tick(0.1, 120, 200, 'auto' as never, undefined, 0);
    a.scene.updateMatrixWorld(true);
    const w = world as unknown as { _campGroup: THREE.Group; _runGroups: Map<string, { group: THREE.Group }> };
    expect(propsInBuildings(world).map(r => `${r.what}: ${r.detail}`), 'the camp is hidden or clear of the dome').toEqual([]);
    // the saved wall does pass through the dome (so this test would catch a regression), the drawn one does not
    const saved = g.perimeter.some(r => !r.hostId && r.pts.some(p => world.onDome(p[0], p[1], 0)));
    expect(saved, 'the dome sits over the wall').toBe(true);
    const V = new THREE.Vector3(), bad: string[] = [];
    for (const [id, rg] of w._runGroups) {
      rg.group.updateMatrixWorld(true);
      let n = 0;
      rg.group.traverse(o => { const m = o as THREE.Mesh; const p = m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh ? m.geometry.getAttribute('position') : null; if (!p) return; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (V.y > 0.02 && world.onDome(V.x, V.z, -0.03)) n++; } });
      if (n) bad.push(`${id}: ${n} vertices inside the dome`);
    }
    expect(bad).toEqual([]);
  });
});
