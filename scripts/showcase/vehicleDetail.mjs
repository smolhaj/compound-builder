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
    let notes_contact = null;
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
    const root = w._root, TH = cb.THREE;
    root.updateMatrixWorld(true);
    // the visible ground under a point (a ray at the terrain meshes only, matrices fresh), so wheel bottoms sit on what is drawn
    const terrain = []; w._ws.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.name === 'terrain') terrain.push(o); });
    const rc = new TH.Raycaster(); const floor = (px, pz) => { rc.set(new TH.Vector3(px, 80, pz), new TH.Vector3(0, -1, 0)); const h = rc.intersectObjects(terrain, false)[0]; return h ? h.point.y : w.groundAt(px, pz); };
    const put = (g, px, pz, yaw) => { g.rotation.y = yaw; g.position.set(px, 0, pz); g.updateMatrixWorld(true); const box = new TH.Box3().setFromObject(g); let lo = 1e9; for (const [dx, dz] of [[0, 0], [0.2, 0.3], [-0.2, 0.3], [0.2, -0.3], [-0.2, -0.3]]) lo = Math.min(lo, floor(px + dx, pz + dz)); g.position.y = lo; root.add(g); return { gy: w.groundAt(px, pz), floor: floor(px, pz), lo }; };
    const truck = T.buildTruck(), pk = V.buildVehicle('pickup', V.paintFor('pickup', 'a'));
    const a = put(truck, x, z, 0.5), b = put(pk, x + 1.8, z + 0.4, 0.9);
    // contact markers: a thin red plate at the terrain height under each wheel of the pickup (wheel bottoms must sit on them)
    pk.updateMatrixWorld(true);
    for (const [wx, wz] of [[0.14, 0.28], [-0.14, 0.28], [0.14, -0.26], [-0.14, -0.26]]) { const v = new TH.Vector3(wx, 0, wz).applyMatrix4(pk.matrixWorld); const m = new TH.Mesh(new TH.BoxGeometry(0.1, 0.004, 0.14), new TH.MeshBasicMaterial({ color: 0xff2020 })); m.position.set(v.x, pk.position.y + 0.002, v.z); m.rotation.y = pk.rotation.y; root.add(m); }
    w._ws.scene.updateMatrixWorld(true);
    const all = []; w._ws.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.visible && o.parent !== truck && o.parent !== pk) all.push(o); });
    rc.set(new TH.Vector3(x, 80, z), new TH.Vector3(0, -1, 0));
    const hits2 = rc.intersectObjects(all, false).slice(0, 5).map(h => [h.object.name || h.object.parent?.name || h.object.type, +h.point.y.toFixed(3), h.object.material?.transparent ? 'transp' : '']);
    window.__veh = { x, z };
    notes_contact = { a, b };
    return { camp: c, x, z, slope: best.sc, contact: notes_contact, hits2 };
  },
  frames: async ({ shot, set, orbit, person, notes }) => {
    const { x, z } = notes;
    await set({ hour: 11, bp: false, view: 'full', ug: false });
    await person(x + 0.9, z - 0.9);
    const tx = x + 0.9;
    await orbit(2.4, 0.2, 0.3, tx, z, 0.15); await shot('v1-front-three-quarter-day');
    await orbit(2.4, 0.2, 3.6, tx, z, 0.15); await shot('v2-rear-three-quarter-day');
    await orbit(2.0, 0.08, 1.6, tx, z, 0.15); await shot('v3-side-low-day');
    await orbit(5, 0.6, 0.6, tx, z, 0.15); await shot('v4-aerial-day');
    await orbit(0.9, 0.04, 2.2, x + 1.8, z + 0.4, 0.06); await shot('v6-wheel-contact-low');
    await set({ hour: 21.5 }); await orbit(2.6, 0.2, 0.3, tx, z, 0.15); await shot('v5-front-night');
  },
});
