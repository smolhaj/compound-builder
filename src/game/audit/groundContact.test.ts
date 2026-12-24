/**
 * Ground contact (claude/hover63, docs/graphics/ground_contact.md): no piece in a built world hovers, and every ground-contact point a builder declares
 * (a stair's foot) stands on the drawn ground. Pieces are the buildings, wall runs, camp and every other group the world draws (src/game/audit/groundContact.ts);
 * the mountain showcase lot and the classic Ozarks lot, each with the late-game kinds and the homes with stairs and rigs staked around the camp, then a
 * row of container houses and a lodge on two sloping lots (the stair feet).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAuditWorld } from './harness';
import { feetOf, floatingFeet, floatingPieces, FLOAT_TOL, FOOT_TOL, lowestGap } from './groundContact';
import { CLASSIC, listings } from '../../sim/site';

const HOMES: Array<[string, number, number]> = [['container_house', 20, 8], ['container_house', 26, -8], ['lodge', -20, 12], ['rv_camper', 8, 20], ['travel_trailer', -8, 22], ['modular_home', 30, 18], ['timber_cabin', -30, -16], ['log_house', -26, 24], ['stilted_house', 32, -24], ['adobe_house', -34, 4]];
const fmt = (l: Array<{ what: string; gap: number; at: [number, number] }>) => l.map(f => `${f.what}: ${f.gap.toFixed(3)} u over the ground at ${f.at.map(v => v.toFixed(1))}`);

describe('ground contact: no piece hovers over the drawn ground', () => {
  for (const [label, site] of [['mountain showcase lot', listings(3, 'mountain_west')[0]], ['classic ozarks lot', { ...CLASSIC, region: 'ozarks' as const }]] as const) {
    it(label, { timeout: 240_000 }, () => {
      const a = buildAuditWorld(site, 7, 'built', 1, 'medium', true, HOMES);
      expect(a.g.structures.some(s => s.kind === 'container_house' || s.kind === 'rv_camper'), 'the homes were staked').toBe(true);
      expect(fmt(floatingPieces(a, FLOAT_TOL))).toEqual([]);
      expect(fmt(floatingFeet(a, FOOT_TOL))).toEqual([]);
    });
  }

  for (const [label, site] of [['north woods lot', listings(5, 'north_woods')[1]], ['mountain west lot', listings(3, 'mountain_west')[0]]] as const) {
    it(`a row of container houses and a lodge on the ${label}: every stair foot is on the ground`, { timeout: 240_000 }, () => {
      const a = buildAuditWorld(site, 7, 'bare');
      const c = a.world.camp, g = a.g;
      const s = (id: string, kind: string, dx: number, dz: number) => ({ id, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
      g.structures = [s('a0', 'container_house', -8, 0), s('a1', 'container_house', -4, 0), s('a2', 'container_house', 0, 0), s('a3', 'container_house', 4, 0), s('a4', 'container_house', 8, 0), s('a5', 'container_house', 12, 0), s('l0', 'lodge', 0, 14), s('l1', 'lodge_plinth', 10, 14)] as never;
      a.world.syncStructures(g.structures); a.world.syncProgress(g.structures);
      for (let i = 0; i < 3; i++) a.world.tick(0.1, 120, 200, 'auto' as never, undefined, 0);
      a.scene.updateMatrixWorld(true);
      expect(feetOf(a).length, 'stairs declared their feet').toBeGreaterThanOrEqual(10);
      expect(fmt(floatingFeet(a, FOOT_TOL))).toEqual([]);
      // and no stair flight ends inside the hill (a house in a cut): a hand of bury is the foot's own bedding, more is a flight starting underground (claude/floatfix71)
      expect(fmt(feetOf(a).filter(f => /stair/.test(f.what) && f.gap < -0.1).map(f => ({ what: `${f.piece} ${f.what}`, gap: f.gap, at: [f.x, f.z] as [number, number] })))).toEqual([]);
    });
  }
});

describe('the audit itself', () => {
  it('lowestGap flags a box standing 0.2 over the ground, passes one on it, and ignores a glow plane', () => {
    const flat = () => 0;
    const box = (y: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1).translate(0, y + 0.1, 0)); m.name = 'bldg_walls_steel'; return m; };
    const hover = new THREE.Group(); hover.add(box(0.2));
    const seated = new THREE.Group(); seated.add(box(0));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.0, 0)); glow.name = 'bldg_interior_spill_glow';
    seated.add(glow); const withGlow = new THREE.Group(); withGlow.add(box(0.2)); const lowGlow = glow.clone(); withGlow.add(lowGlow);
    for (const g of [hover, seated, withGlow]) g.updateMatrixWorld(true);
    expect(lowestGap(hover, flat).gap).toBeCloseTo(0.2, 3);
    expect(lowestGap(seated, flat).gap).toBeCloseTo(0, 3);
    expect(lowestGap(withGlow, flat).gap, 'a glow plane on the ground does not seat a hovering box').toBeCloseTo(0.2, 3);
  });
});
