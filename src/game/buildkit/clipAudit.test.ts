/**
 * Clip audit: every kit piece, built with the interior recorder on, has no solid standing in a wall, in another piece, outside its room,
 * in a doorway, in a stair landing or in the roof (slabs, ceilings, rafters); round parts count by their own shape (cylinders). Fails on any violation not on the named allowlist (CLIP_OK, each with a reason).
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { LONG_TEST_MS } from '../../testTime';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

import type { KitPieceDef } from './kit';
import type { Violation } from './clipAudit';
// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');
const { FACES_SUN } = await import('./sunSide');
const { CLIP, checkRecorded, namedClip } = await import('./clipAudit');
const { cozyFrom } = await import('./cozy');
const setDefs = await import('../../sim/furnishSetDefs');


/** Every furnishing set the game has (the household sets, and the room kits when they exist: `ALL_SETS`). */
const ALL_FURNISH: string[] = [...(((setDefs as unknown as { ALL_SETS?: readonly string[] }).ALL_SETS) ?? setDefs.FURNISH_SETS)];

const SETTLED = cozyFrom({ days: 900, kids: true, foodDays: 40, books: true, candles: true, dog: true, garden: true });
const VARIANTS: Array<[string, (d: KitPieceDef) => Record<string, unknown> | null]> = [
  ['plain', d => (d.category === 'bunker' ? null : {})],
  ['full', d => (d.category === 'bunker' ? null : { plumbed: true, wired: true, septic: true, home: true, furnish: [...ALL_FURNISH], cozy: SETTLED })],
  // each furnishing set alone in every home (so each one is placed, not squeezed out by the others)
  ...ALL_FURNISH.map((set): [string, (d: KitPieceDef) => Record<string, unknown> | null] => [`set-${set}`, d => (d.sleeps > 0 ? { plumbed: true, wired: true, home: true, furnish: [set] } : null)]),
  // solar pieces are laid out differently for each side the sun can be on (sunSide.ts)
  ...[0, 1, 2, 3].map((south): [string, (d: KitPieceDef) => Record<string, unknown> | null] => [`south-${south}`, d => (FACES_SUN.has(d.id) ? { south } : null)]),
  ['bunker', d => (d.category === 'bunker' ? { depth: 0.8, air: true, power: true, harden: { door: 2, walls: 2 }, morale: { games: true, music: true, books: true } } : null)],
];

/** How many recorded parts were tight-fitted as tilted or turned oriented boxes (for the log: proof the oriented check is in use). */
export const STATS = { solids: 0, tilted: 0, roofs: 0, round: 0 };

export function runClipAudit(): Violation[] {
  const all: Violation[] = [];
  for (const def of Object.values(KIT)) {
    for (const [vn, f] of VARIANTS) {
      const owner = `${def.id}/${vn}`, o = f(def);
      if (!o) continue;
      CLIP.audit = true;
      try { buildLayers(def, 1, o as never); } catch { /* a piece that cannot build with these options is audited elsewhere */ } finally { CLIP.audit = false; }
      STATS.roofs += CLIP.solids.filter(x => x.kind === 'roof').length; STATS.round += CLIP.solids.filter(x => x.gap && (x.fit || x.round)).length;
      STATS.solids += CLIP.solids.length; STATS.tilted += CLIP.solids.filter(x => x.obb).length;
      all.push(...checkRecorded(owner));
    }
  }
  return all;
}

describe('clip audit', () => {
  it('no furniture, wall, stair or doorway clips through another (whole kit, every variant)', { timeout: LONG_TEST_MS }, () => {
    const v = runClipAudit().filter(x => !namedClip(x));
    const by: Record<string, number> = {};
    for (const x of v) by[x.kind] = (by[x.kind] ?? 0) + 1;
    console.log('CLIP-STATS', JSON.stringify(STATS));
    console.log('CLIP', v.length, JSON.stringify(by));
    const byOwner: Record<string, number> = {};
    for (const x of v) byOwner[x.owner.split('/')[0]] = (byOwner[x.owner.split('/')[0]] ?? 0) + 1;
    console.log('CLIP-OWNERS', JSON.stringify(byOwner));
    if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.CLIP_DUMP) console.log(v.map(x => `${x.owner} ${x.kind} ${x.a} x ${x.b} ${x.depth.toFixed(3)}`).join('\n'));
    expect(v.slice(0, 20).map(x => `${x.owner} ${x.kind} ${x.a} x ${x.b} ${x.depth.toFixed(3)}`)).toEqual([]);
  });

  it('a bookcase at the foot of a ladder is reported, upstairs too', () => {
    const s = { owner: 't', cx: 0, cz: 0, hx: 0.08, hz: 0.03, rot: 0, y0: 0, y1: 0.27, layer: 'loft' }, zone = { ...s, kind: 'clear' as const, item: 1, tag: 'ladder', hx: 0.033, hz: 0.045, y1: 0.3, solid: false };
    expect(checkRecorded('t', [{ ...s, kind: 'item', item: 2, tag: 'shelfUnit', solid: false }, zone], []).map(v => v.kind)).toEqual(['door']);
    expect(checkRecorded('t', [{ ...s, kind: 'item', item: 2, tag: 'shelfUnit', solid: false, cz: 0.09 }, zone], [])).toEqual([]);
  });
  it('a hall stove and the chimney on its roof are one pipe', () => {
    for (const id of ['schoolroom', 'trade_post', 'meeting_hall', 'clinic']) {
      buildLayers(KIT[id], 1, {});
      const stove = CLIP.solids.filter(s => s.tag === 'woodStove'), flue = stove.reduce((a, b) => (b.y1 > a.y1 ? b : a)), top = buildLayers(KIT[id], 1, {}).userData.chimneyTop as THREE.Vector3;
      expect(Math.hypot(flue.cx - top.x, flue.cz - top.z), id).toBeLessThan(0.006);
      expect(top.y - flue.y1, id).toBeGreaterThan(0.15); expect(top.y - flue.y1, id).toBeLessThan(0.25);   // (it ends inside the chimney's foot, under the sheets)
    }
  });
});
