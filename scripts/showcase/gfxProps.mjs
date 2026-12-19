/**
 * Vehicle props with a person for scale: the delivery truck held on the driveway cut, the fleet motorhome, and the joiner's Class C RV on its pad.
 * Day and dusk, eye level and aerial (SCALE v2: a person is 0.28 tall).
 *   flock /tmp/cb.lock node scripts/showcase/gfxProps.mjs [--out /tmp/claude-0/gfxprops53/x] [--q medium] [--w 1280 --h 800]
 */
import { showcase } from './lib.mjs';

await showcase({
  name: 'gfx-props', defaultPort: 5997,
  query: 'region=north_woods&lot=forest_clearing&relief=3&acres=40&lotseed=5',
  build: async () => {
    const h = window.__h, cb = window.__cb, w = cb.world, TH = cb.THREE;
    h.fund();
    const c = [w.camp.x, w.camp.z];
    let best = null;
    for (let dx = -40; dx <= 40; dx += 1.5) for (let dz = -40; dz <= 40; dz += 1.5) {
      const px = c[0] + dx, pz = c[1] + dz;
      if (Math.hypot(dx, dz) < 12) continue;
      if (w.onBuilding(px, pz, 6, true, true) || (w.treeSpecs ?? []).some(t => Math.hypot(t.x - px, t.z - pz) < 4.5)) continue;
      let lo = 1e9, hi = -1e9; for (const [a, b] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [4, 4], [-4, -4]]) { const y = w.groundAt(px + a, pz + b); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const sc = hi - lo; if (!best || sc < best.sc) best = { sc, x: px, z: pz };
    }
    const V = await import('/src/game/props/vehicleGeometry.ts');
    const root = w._root;
    const terrain = []; w._ws.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.name === 'terrain') terrain.push(o); });
    const rc = new TH.Raycaster(); const floor = (px, pz) => { rc.set(new TH.Vector3(px, 80, pz), new TH.Vector3(0, -1, 0)); const hh = rc.intersectObjects(terrain, false)[0]; return hh ? hh.point.y : w.groundAt(px, pz); };
    const mh = V.buildVehicle('motorhome', V.paintFor('motorhome', 'a'), true);
    mh.rotation.y = 0.6; mh.position.set(best.x, 0, best.z); let lo = 1e9; for (const [dx, dz] of [[0, 0], [0.2, 0.7], [-0.2, 0.7], [0.2, -0.7], [-0.2, -0.7]]) lo = Math.min(lo, floor(best.x + dx, best.z + dz)); mh.position.y = lo; root.add(mh);
    const rv = h.exact('rv_camper', best.x + 4.5, best.z + 0.5, 0);
    h.finish();
    // the delivery truck, held on the driveway at the steepest cut between the county road and the camp
    const tr = w.truck; tr.qaHold([], Math.max(1, tr.inLength * 0.82));
    const tp = tr._truck.position.clone();
    window.__g = { mh: { x: best.x, z: best.z }, rv, truck: { x: tp.x, z: tp.z, rot: tr._truck.rotation.y }, inLength: tr.inLength };
    return window.__g;
  },
  frames: async ({ shot, set, orbit, person, notes }) => {
    const { mh, rv, truck } = notes;
    for (const [tag, hour] of [['day', 11], ['dusk', 18.6]]) {
      await set({ hour, bp: false, view: 'full', ug: false });
      await person(mh.x + 1.0, mh.z - 1.0);
      await orbit(2.0, 0.07, 0.4, mh.x, mh.z, 0.2); await shot(`a-mh-eye-${tag}`);
      await orbit(2.6, 0.5, 3.4, mh.x, mh.z, 0.2); await shot(`b-mh-air-${tag}`);
      if (rv) {
        await person(rv.x - 1.0, rv.z - 1.0);
        await orbit(2.4, 0.07, 0.7, rv.x, rv.z, 0.2); await shot(`c-rv-eye-${tag}`);
        await orbit(3.2, 0.55, 3.6, rv.x, rv.z, 0.2); await shot(`d-rv-air-${tag}`);
      }
      await person(truck.x + 0.7, truck.z - 0.7);
      await orbit(2.0, 0.06, truck.rot + 0.9, truck.x, truck.z, 0.18); await shot(`e-truck-eye-${tag}`);
      await orbit(2.0, 0.05, truck.rot + 1.57, truck.x, truck.z, 0.1); await shot(`f-truck-side-${tag}`);
      await orbit(3.5, 0.6, truck.rot + 2.4, truck.x, truck.z, 0.18); await shot(`g-truck-air-${tag}`);
    }
  },
});
