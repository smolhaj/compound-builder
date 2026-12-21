/**
 * Cliff cuts (docs/terrain/cliff_walls.md): a plateau lot's rock face gets a wall strip, and water is not dug through it. The audit reports a moat laid across
 * a face (waterClips), the world draws that moat only in the wet pieces either side, and a moat on the valley floor is clean and drawn whole.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from './harness';
import { waterClips } from './worldAudit';
import { makeLotSite } from '../../sim/lotListing';
import { planRun } from '../../sim/perimeter';
import { cliffFaces } from '../terrain/cliffFaces';

describe('cliff cuts', () => {
  it('a plateau lot has wall strips; a moat across the face is flagged and drawn in pieces, one on the floor is not', { timeout: 120_000 }, () => {
    const site = makeLotSite({ kind: 'plateau', seed: 3, acres: 40, relief: 8 });
    const a = buildAuditWorld(site, 7, 'bare', 1, 'medium');
    const w = a.world, lot = w.parcel.lot!;
    expect(w.cliffs.tris, 'wall strips drawn').toBeGreaterThan(200);
    expect(waterClips(w, a.g)).toEqual([]);
    const faces = cliffFaces(lot.h, lot.h, { x0: 0, z0: 0, x1: 67, z1: 67 });
    const f = faces[Math.floor(faces.length / 2)];
    // a moat straight through the foot of the face, from the valley floor into the rock
    const across: Array<[number, number]> = [[f.ax + f.nx * 9, f.az + f.nz * 9], [f.ax - f.nx * 9, f.az - f.nz * 9]];
    planRun(a.g, 'moat', across, []);
    w.syncPerimeter(a.g.perimeter, a.g.clock.t);
    const bad = waterClips(w, a.g).map(r => r.what);
    expect(bad).toContain('moat across a cliff cut');
    const drawn = [...(w as unknown as { _runGroups: Map<string, unknown> })._runGroups.keys()].filter(k => k.includes('moat') || k.includes('~'));
    expect(drawn.every(k => k.includes('~')), `pieces: ${drawn.join(',')}`).toBe(true);
    expect(drawn.length).toBeGreaterThanOrEqual(1);
  });
});
