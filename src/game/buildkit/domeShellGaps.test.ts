import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { KIT } = await import('./kit');
const { DOME_BUILDERS } = await import('./domeBuildings');
const { airlocksOf } = await import('../../sim/dome/standing');
const { DEFAULT_BEARING, choosePortAngle, portFrame } = await import('../../sim/dome/vehiclePort');
const { kindOfCells, parseDomeKind, tierOfKind, TIER } = await import('../../sim/dome/tiers');

import type { Collider } from './interior';

const Rof = (kind: string): number => KIT[kind].cellsX * 0.5 / 2 - 0.03 - (tierOfKind(kind) === 'geodesic' ? 0.25 : 0);

/** The shell is one closed wall but for its doors: walk a circle just inside the shell and every open spot must be at an airlock or the vehicle port. */
describe('the dome shell has no walkable gaps beside its doors', () => {
  for (const tier of ['geodesic', 'glass', 'arcology'] as const) {
    for (const cells of [TIER[tier].cells, TIER[tier].maxCells]) {
      const kind = kindOfCells(tier, cells);
      it(`${kind} (${cells} cells)`, () => {
        const g = DOME_BUILDERS[parseDomeKind(kind)!.base](KIT[kind], 1, {});
        const boxes = g.userData.colliders as Collider[];
        const R = Rof(kind);
        const port = portFrame(tier, 0, 0, R, choosePortAngle({ tier, r: R, rot: 0 }, DEFAULT_BEARING).angle)!;
        const doors = [...airlocksOf(tier, 0, 0, R, 0).map(a => [a.x, a.z, a.w ?? 1] as const), [port.outer[0], port.outer[1], 2] as const];
        const solid = (x: number, z: number) => boxes.some(b => x > b.x0 - BODY && x < b.x1 + BODY && z > b.z0 - BODY && z < b.z1 + BODY);
        const rs = R, BODY = 0.03;      // (the ring's radius; a body is BODY wide, as the live world grows the boxes by it)
        const N = Math.ceil(2 * Math.PI * rs / 0.02);
        const open: number[] = [];
        for (let i = 0; i < N; i++) {
          const a = i / N * 2 * Math.PI, x = Math.sin(a) * rs, z = Math.cos(a) * rs;
          if (solid(x, z)) continue;
          if (!doors.some(([dx, dz, w]) => Math.hypot(dx - x, dz - z) < 0.8 + w / 2)) open.push(i);
        }
        // what is left open beside the airlocks and the port is the plant yard's service doorway (an arcology's, 0.52 wide) and nothing else: group the open samples into arcs
        const arcs: number[] = [];
        let run = 0, prev = -2;
        for (const i of open) { if (i === prev + 1) run++; else { if (run) arcs.push(run); run = 1; } prev = i; }
        if (run) arcs.push(run);
        const widest = Math.max(0, ...arcs) * 2 * Math.PI * rs / N;
        expect(arcs.length).toBeLessThanOrEqual(tier === 'arcology' ? 2 : 0);
        expect(widest).toBeLessThan(0.52);
      });
    }
  }
});
