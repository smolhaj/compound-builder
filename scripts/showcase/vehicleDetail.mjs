/**
 * Delivery truck and pickup close-ups beside a person (SCALE v2), day and dusk, plus a cabin-village back-window pair.
 * Puts the two vehicles on open ground near the camp through the real builders (props/truckGeometry, props/vehicleGeometry).
 *   flock /tmp/cb.lock node scripts/showcase/vehicleDetail.mjs [--out /tmp/claude-0/sidewin1/vehicles] [--port 5993]
 */
import { showcase } from './lib.mjs';

await showcase({
  name: 'vehicle-detail', defaultPort: 5993,
  query: 'region=north_woods&lot=forest_clearing&relief=3&acres=40&lotseed=5',
  build: async () => {
    const h = window.__h, cb = window.__cb, w = cb.world;
    h.fund();
    const c = [w.camp.x, w.camp.z];
    // the flattest, tree-free patch within reach of the camp (a vehicle on a slope floats a wheel)
    let best = null;
    for (let dx = -40; dx <= 40; dx += 1.5) for (let dz = -40; dz <= 40; dz += 1.5) {
      const px = c[0] + dx, pz = c[1] + dz;
      if (Math.hypot(dx, dz) < 12) continue;
      if (w.onBuilding(px, pz, 4, true, true) || (w.treeSpecs ?? []).some(t => Math.hypot(t.x - px, t.z - pz) < 3.5)) continue;
      let lo = 1e9, hi = -1e9; for (const [a, b] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]]) { const y = w.groundAt(px + a, pz + b); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const sc = hi - lo; if (!best || sc < best.sc) best = { sc, x: px, z: pz };
    }
    const x = best.x, z = best.z;
    const T = await import('/src/game/props/truckGeometry.ts'), V = await import('/src/game/props/vehicleGeometry.ts');
    const scene = w._root;
    const truck = T.buildTruck(); truck.position.set(x, w.groundAt(x, z), z); truck.rotation.y = 0.5; scene.add(truck);
    const pk = V.buildVehicle('pickup', V.paintFor('pickup', 'a')); pk.position.set(x + 2.2, w.groundAt(x + 2.2, z + 0.4), z + 0.4); pk.rotation.y = 0.9; scene.add(pk);
    const rc = new cb.THREE.Raycaster(new cb.THREE.Vector3(x, 60, z), new cb.THREE.Vector3(0, -1, 0), 0, 200);
    const hits = (() => { const ms = []; w._ws.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.visible) ms.push(o); }); return rc.intersectObjects(ms, false); })().filter(i => i.object.isMesh && !i.object.isInstancedMesh).slice(0, 4).map(i => [i.object.name || i.object.type, +i.point.y.toFixed(3)]);
    window.__veh = { x, z };
    return { camp: c, x, z, slope: best.sc, gy: w.groundAt(x, z), hits };
  },
  frames: async ({ shot, set, orbit, person, notes }) => {
    const { x, z } = notes;
    await set({ hour: 11, bp: false, view: 'full', ug: false });
    await person(x + 1.1, z - 1.4);
    await orbit(4.5, 0.25, 0.3, x + 1.1, z, 0.25); await shot('v1-front-three-quarter-day');
    await orbit(4.5, 0.25, 3.6, x + 1.1, z, 0.25); await shot('v2-rear-three-quarter-day');
    await orbit(5, 0.15, 1.6, x + 1.1, z, 0.25); await shot('v3-side-eye-day');
    await orbit(9, 0.6, 0.6, x + 1.1, z, 0.2); await shot('v4-aerial-day');
    await set({ hour: 21.5 }); await orbit(5, 0.25, 0.3, x + 1.1, z, 0.25); await shot('v5-front-night');
  },
});
