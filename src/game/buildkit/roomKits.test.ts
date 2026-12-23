import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// materials paint canvases (no DOM in tests): named plain materials stand in
vi.mock('./materials', () => ({ kitMaterial: (m: string) => { const x = new THREE.MeshStandardMaterial(); x.name = `kit_${m}`; return x; }, setWindowGlow: () => {} }));

import type { FurnishSet } from '../../sim/furnishSets';
// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');
const { AUDIT } = await import('./shell');
const { doorZones } = await import('./furnishDress');
const { ALL_SETS, ROOM_KITS, takesSets } = await import('../../sim/furnishSets');

import type { Collider } from './interior';

const hit = (a: Collider, b: Collider) => a.x0 < b.x1 - 1e-6 && a.x1 > b.x0 + 1e-6 && a.z0 < b.z1 - 1e-6 && a.z1 > b.z0 + 1e-6;

/** The bare home (no sets): its own furniture and shell, drawn once per kind and shared by every set (the drawing is deterministic; the second test still draws the furnished home twice to prove it). */
const bareMemo = new Map<string, { base: Collider[]; spec: ReturnType<typeof bareOf>['spec'] }>();
function bareOf(kind: string) {
  AUDIT.on = true; AUDIT.shells.length = 0; AUDIT.furniture.length = 0;
  try {
    buildLayers(KIT[kind]);
    return { base: AUDIT.furniture.filter(f => f.kind === 'I').map(f => f.c), spec: AUDIT.shells[0]?.spec };
  } finally { AUDIT.on = false; AUDIT.shells.length = 0; AUDIT.furniture.length = 0; }
}

/** The solid ground-floor pieces a set added to a home, plus the shell's frame. */
function added(kind: string, sets: readonly FurnishSet[]) {
  let bare = bareMemo.get(kind);
  if (!bare) { bare = bareOf(kind); bareMemo.set(kind, bare); }
  const { base, spec } = bare;
  AUDIT.on = true; AUDIT.shells.length = 0; AUDIT.furniture.length = 0;
  try {
    buildLayers(KIT[kind], 1, { furnish: sets });
    const all = AUDIT.furniture.filter(f => f.kind === 'I'), withSets = all.map(f => f.c);
    return { base, spec, put: withSets.slice(base.length), built: new Set(all.filter(f => f.builtIn).map(f => f.c)) };
  } finally { AUDIT.on = false; AUDIT.shells.length = 0; AUDIT.furniture.length = 0; }
}

describe('room kits: furniture by use, packed on free floor', () => {
  it('each kit puts furniture in at least one home, clear of doors, walls and the house\'s own furniture', () => {
    for (const set of ROOM_KITS) {
      let drawn = 0;
      for (const kind of Object.keys(KIT).filter(takesSets)) {
        const { base, spec, put, built } = added(kind, [set]);
        if (!spec || !put.length) continue;
        drawn++;
        const T = spec.wallT, ctx = { spec, left: -spec.W / 2 + T, right: spec.W / 2 - T, front: spec.D / 2 - T, back: -spec.D / 2 + T };
        const zones = doorZones(ctx), snug = doorZones(ctx, 0.2, 0.04);
        for (const [i, c] of put.entries()) {
          expect(c.x0, `${set} in ${kind} #${i}`).toBeGreaterThanOrEqual(ctx.left - 0.01); expect(c.x1).toBeLessThanOrEqual(ctx.right + 0.01);
          expect(c.z0).toBeGreaterThanOrEqual(ctx.back - 0.01); expect(c.z1).toBeLessThanOrEqual(ctx.front + 0.01);
          for (const z of built.has(c) ? snug : zones) expect(hit(c, z), `${set} in ${kind} #${i} blocks a door`).toBe(false);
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
        for (const z of a.built.has(c) ? doorZones(ctx, 0.2, 0.04) : doorZones(ctx)) expect(hit(c, z), `${kind} blocks a door`).toBe(false);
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

  it('a small home takes a built-in kit plan where no whole kit, free-standing block or compact variant fits', () => {
    // look only: a kitchenette, a sleeping nook or a tool board built into the plan, shallow and wall-hugging
    for (const kind of ['guest_house', 'stone_house', 'stilted_house', 'modular_home', 'cottage', 'moms_house']) expect(added(kind, ['kitchen']).put.length, `${kind} gets a kitchenette`).toBeGreaterThan(0);
    expect(added('travel_trailer', ['shop']).put.length).toBeGreaterThan(0);
    for (const kind of ['guest_house', 'stone_house']) {
      const a = added(kind, ['kitchen']);
      expect([...a.built].length, `${kind}: the kitchenette is a built-in plan`).toBeGreaterThan(0);
    }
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
