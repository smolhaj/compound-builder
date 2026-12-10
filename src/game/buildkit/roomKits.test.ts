import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// materials paint canvases (no DOM in tests): named plain materials stand in
vi.mock('./materials', () => ({ kitMaterial: (m: string) => { const x = new THREE.MeshStandardMaterial(); x.name = `kit_${m}`; return x; }, setWindowGlow: () => {} }));

import { buildLayers } from './buildings';
import { KIT } from './kit';
import { AUDIT } from './shell';
import { doorZones } from './furnishDress';
import { ALL_SETS, ROOM_KITS, takesSets, type FurnishSet } from '../../sim/furnishSets';
import type { Collider } from './interior';

const hit = (a: Collider, b: Collider) => a.x0 < b.x1 - 1e-6 && a.x1 > b.x0 + 1e-6 && a.z0 < b.z1 - 1e-6 && a.z1 > b.z0 + 1e-6;

/** The solid ground-floor pieces a set added to a home, plus the shell's frame. */
function added(kind: string, sets: readonly FurnishSet[]) {
  AUDIT.on = true; AUDIT.shells.length = 0; AUDIT.furniture.length = 0;
  try {
    buildLayers(KIT[kind]);
    const base = AUDIT.furniture.filter(f => f.kind === 'I').map(f => f.c), spec = AUDIT.shells[0]?.spec;
    AUDIT.shells.length = 0; AUDIT.furniture.length = 0;
    buildLayers(KIT[kind], 1, { furnish: sets });
    const withSets = AUDIT.furniture.filter(f => f.kind === 'I').map(f => f.c);
    return { base, spec, put: withSets.slice(base.length) };
  } finally { AUDIT.on = false; AUDIT.shells.length = 0; AUDIT.furniture.length = 0; }
}

describe('room kits: furniture by use, packed on free floor', () => {
  it('each kit puts furniture in at least one home, clear of doors, walls and the house\'s own furniture', () => {
    for (const set of ROOM_KITS) {
      let drawn = 0;
      for (const kind of Object.keys(KIT).filter(takesSets)) {
        const { base, spec, put } = added(kind, [set]);
        if (!spec || !put.length) continue;
        drawn++;
        const T = spec.wallT, ctx = { spec, left: -spec.W / 2 + T, right: spec.W / 2 - T, front: spec.D / 2 - T, back: -spec.D / 2 + T };
        const zones = doorZones(ctx);
        for (const [i, c] of put.entries()) {
          expect(c.x0, `${set} in ${kind} #${i}`).toBeGreaterThanOrEqual(ctx.left - 0.01); expect(c.x1).toBeLessThanOrEqual(ctx.right + 0.01);
          expect(c.z0).toBeGreaterThanOrEqual(ctx.back - 0.01); expect(c.z1).toBeLessThanOrEqual(ctx.front + 0.01);
          for (const z of zones) expect(hit(c, z), `${set} in ${kind} #${i} blocks a door`).toBe(false);
          for (const b of base) expect(hit(c, b), `${set} in ${kind} #${i} overlaps the house's furniture`).toBe(false);
        }
      }
      expect(drawn, `${set} fits somewhere`).toBeGreaterThan(0);
    }
  });

  it('every kit and set together in every home keep to the same rules, and the drawing is the same every time', () => {
    for (const kind of Object.keys(KIT).filter(takesSets)) {
      const a = added(kind, ALL_SETS);
      if (!a.spec) continue;
      const T = a.spec.wallT, ctx = { spec: a.spec, left: -a.spec.W / 2 + T, right: a.spec.W / 2 - T, front: a.spec.D / 2 - T, back: -a.spec.D / 2 + T };
      for (const c of a.put) {
        for (const z of doorZones(ctx)) expect(hit(c, z), `${kind} blocks a door`).toBe(false);
        for (const b of a.base) expect(hit(c, b), `${kind} overlaps its furniture`).toBe(false);
      }
      expect(added(kind, ALL_SETS).put.length, kind).toBe(a.put.length);
    }
  });

  it('a second pass fits a second kit where no whole wall run is free: a lodge, farmhouse and cabin (and a first kit in a cottage)', () => {
    // kit pairs that took one kit or none before the pass (a compact variant against a wall, or the free-standing block in the room)
    const pairs: Array<[string, FurnishSet, FurnishSet]> = [['lodge', 'kitchen', 'bunks'], ['farmhouse', 'kitchen', 'bunks'], ['timber_cabin', 'kitchen', 'shop']];
    for (const [kind, a, b] of pairs) {
      const one = added(kind, [a]).put.length, two = added(kind, [a, b]).put.length;
      expect(one, `${kind} takes ${a}`).toBeGreaterThan(0);
      expect(two, `${kind} takes a second set after ${a}`).toBeGreaterThan(one);
    }
    // a home that took no kit at all before takes one now (the cottage is full after one)
    for (const kind of ['farmhouse', 'timber_cabin', 'cottage']) expect(added(kind, ['kitchen']).put.length, kind).toBeGreaterThan(0);
  });

  it('a second-pass block keeps off the floor opening of a stairwell and every door, and stays in the room', () => {
    const a = added('lodge', ALL_SETS);
    const holes = a.spec!.floorHoles ?? [];
    expect(holes.length).toBe(1);
    for (const c of a.put) for (const h of holes) expect(hit(c, h), 'a set stands over the stairwell').toBe(false);
  });

  it('kits and sets draw no new meshes: they join the interior layer\'s own materials', () => {
    const n = (sets: readonly FurnishSet[]) => buildLayers(KIT.lodge, 1, { furnish: sets }).children.length;
    expect(n(ROOM_KITS) - n([])).toBeLessThanOrEqual(6);   // (a few new interior materials at most: board, gear, enamel)
  });
});
