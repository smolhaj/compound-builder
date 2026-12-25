/**
 * The heap guard for the dome scenes (perf 156). The perf budget runs in a browser and is slow, so agents ran its mountain scene only, and two regressions of the
 * arcology scene went in unseen: the dome's plant kept its 6,900 merged-in source pieces alive in a closure (15 MB of objects, #762), and a dome's stone retaining wall
 * held 4 MB of merged boxes once the placement rules moved the scene's dome onto a slope. This builds the same compound without a browser, stakes the arcology where the
 * placement tool would and reads what it added to the process: live JS objects and typed arrays after a full collection, closures included.
 *
 * Over the limit: find the holder with `node scripts/heapProbe.mjs --scene dome_arcology --tier high --ctor Float32Array,Object`; do not raise the number.
 */
import { appendFileSync } from 'node:fs';
import type * as THREE from 'three';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../src/testTime';
import { makeLotSite } from '../src/sim/lotListing';
import { buildAuditWorld, stakeDome } from '../src/game/audit/harness';
import { sceneCensus } from '../src/game/perfCensus';
import { setDetailTier } from '../src/game/buildkit/buildingDetail';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;
const heapMB = (): number => { for (let i = 0; i < 3; i++) gc(); const m = process.memoryUsage(); return (m.heapUsed + m.arrayBuffers) / 1048576; };

/** The lot of scripts/perfBudget.json's mountain and dome scenes. */
const site = () => makeLotSite({ kind: 'hillside', seed: 8, acres: 40, relief: 9, region: 'pnw', cutbank: true, elevM: 600 });

describe('what a finished arcology adds to the mountain showcase', () => {
  for (const [tier, limitMB, limitTris] of [['low', 11, 33_000], ['high', 9, 60_000]] as const) it(`${tier}: heap and triangles`, { timeout: LONG_TEST_MS }, () => {
    setDetailTier(tier);
    try {
      const a = buildAuditWorld(site(), 7, 'built', 1, tier), h0 = heapMB(), t0 = sceneCensus(a.scene).triangles;
      const at = stakeDome(a, 'dome_arcology'), mb = heapMB() - h0, tris = sceneCensus(a.scene).triangles - t0;
      const walls = (a.world.walls.group.children as THREE.Mesh[]).reduce((n, m) => n + [...Object.values(m.geometry.attributes), m.geometry.index, (m as THREE.InstancedMesh).instanceMatrix, (m as THREE.InstancedMesh).instanceColor].reduce((q, b) => q + ((b as THREE.BufferAttribute | null | undefined)?.array.byteLength ?? 0), 0), 0) / 1048576;
      if (process.env.DOME_HEAP_OUT) appendFileSync(process.env.DOME_HEAP_OUT, `arcology at ${at}, ${tier}: +${mb.toFixed(1)} MB, +${tris} triangles, walls ${walls.toFixed(2)} MB\n`);   // (vitest hides the log of a passing test)
      expect(mb, 'MB the arcology adds').toBeLessThan(limitMB); expect(walls, 'MB of stone retaining walls').toBeLessThan(2); expect(tris, 'triangles the arcology adds').toBeLessThan(limitTris);
      expect(a.scene.children.length).toBeGreaterThan(0);   // (the world is still referenced here, so the reading above is of a live one)
    } finally { setDetailTier('high'); }
  });
});
