/**
 * Collision audit sweep (collideAudit.ts): paths, trees, walls and buildings against each other on the full late-game homestead of each region.
 * AUDIT_FULL=1 runs every region x three seeds. COLLIDE_REPORT=file appends one line per place and check class; COLLIDE_SOFT=1 reports without failing.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld, stockAuditWorld } from './harness';
import { animalsClash, collideAll } from './collideAudit';
import { CLASSIC, listings, type Site } from '../../sim/site';
import { makeLotSite } from '../../sim/lotListing';
import { STEEP_LOTS } from '../../sim/sceneAudit';
import { REGION_IDS, type RegionId } from '../../sim/regions';

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k];
const FULL = !!env('AUDIT_FULL');
const places: Array<[RegionId, number]> = FULL ? REGION_IDS.flatMap(r => [3, 7, 11].map(s => [r, s] as [RegionId, number])) : [['ozarks', 7], ['new_england', 7], ['desert', 7], ['rust_belt', 7], ['hill_country', 7]];

/** Listings and steep lots of every region too (a creek, a bluff, an island, a hillside): the places the classic forty never shows. */
const lots: Array<[string, Site, number]> = FULL
  ? [...REGION_IDS.flatMap(r => [0, 2, 4].map(i => [`${r}#${i}`, listings(5, r)[i], 5] as [string, Site, number])), ...STEEP_LOTS.map((s, i) => [`steep${i} ${s.region}/${s.kind}`, makeLotSite({ region: s.region, kind: s.kind, relief: s.relief, seed: s.seed, creek: s.creek }), 3] as [string, Site, number])]
  : [['mountain_west island', makeLotSite({ region: 'mountain_west', kind: 'island', relief: 8, seed: 10 }), 3], ['north_woods bluff', makeLotSite({ region: 'north_woods', kind: 'bluff', relief: 6, seed: 12 }), 3]];

const all: Array<[string, Site, number]> = [...places.map(([r, s]) => [`${r} seed ${s}`, { ...CLASSIC, region: r }, s] as [string, Site, number]), ...lots];

/** `part` = [k, n]: this file runs every n-th place from k (collide.test.ts and collide2.test.ts are [0,2] and [1,2]; each place builds a whole late-game world). */
export function collideShard(part: readonly [number, number]): void {
describe('collision audit: nothing passes through anything it should not', () => {
  for (const [name, site, seed] of all.filter((_, i) => i % part[1] === part[0])) {
    it(name, { timeout: 180_000 }, async () => {
      const region = name;
      const a = buildAuditWorld(site, seed, 'built', 1, 'medium', true);
      a.world.paths.update(a.g, 1e9);   // (the people layer calls it each frame; the harness has no people)
      a.world.tick(0.1, 120, 200, 'auto' as never, undefined, 0);
      expect(a.world.paths.network.trails.length, 'footpaths planned').toBeGreaterThan(0);
      const hits = collideAll(a.world, a.g);
      stockAuditWorld(a);   // (a few animals of every kind at their pens and the wildlife out: bodies against props, fences, trunks and each other)
      hits.push(...animalsClash(a.world));
      const out = env('COLLIDE_REPORT');
      if (out) {
        const by = new Map<string, number>(); for (const h of hits) by.set(h.check, (by.get(h.check) ?? 0) + 1);
        const mod = 'node:fs'; const fs = await (import(/* @vite-ignore */ mod) as Promise<{ appendFileSync(p: string, d: string): void }>);
        fs.appendFileSync(out, `${region} ${seed}\t${[...by].map(([k, n]) => `${k}=${n}`).join('\t')}\n${hits.map(h => `   ${h.check}: ${h.detail}\n`).join('')}`);
      }
      if (!env('COLLIDE_SOFT')) expect(hits.map(h => `${h.check}: ${h.detail}`)).toEqual([]);
    });
  }
});
}
