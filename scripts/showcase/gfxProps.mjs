/**
 * Vehicle props with a person for scale: the delivery truck held on the driveway cut, the fleet motorhome, and the joiner's Class C RV on its pad.
 * Day and dusk, eye level and aerial (SCALE v2: a person is 0.28 tall).
 *   flock /tmp/cb.lock node scripts/showcase/gfxProps.mjs [--out /tmp/claude-0/gfxprops53/x] [--q medium] [--w 1280 --h 800]
 */
import { showcase } from './lib.mjs';

// --slope: stand the motorhome and the RV on a hillside (the steepest open ground near camp) to judge the rig pad's grading
const SLOPE = process.argv.includes('--slope');

await showcase({
  name: SLOPE ? 'gfx-props-slope' : 'gfx-props', defaultPort: 5997,
  query: 'region=north_woods&lot=forest_clearing&relief=3&acres=40&lotseed=5' + (SLOPE ? '&slopeqa=1' : ''),
  build: async () => {
    const SLOPE = location.search.includes('slopeqa=1');
    const h = window.__h, cb = window.__cb, w = cb.world, TH = cb.THREE;
    h.fund();
    const c = [w.camp.x, w.camp.z];
    let best = null;
    for (let dx = -40; dx <= 40; dx += 1.5) for (let dz = -40; dz <= 40; dz += 1.5) {
      const px = c[0] + dx, pz = c[1] + dz;
      if (Math.hypot(dx, dz) < 12) continue;
      if (w.onBuilding(px, pz, 6, true, true) || (w.treeSpecs ?? []).some(t => Math.hypot(t.x - px, t.z - pz) < 4.5)) continue;
      let lo = 1e9, hi = -1e9; for (const [a, b] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [4, 4], [-4, -4]]) { const y = w.groundAt(px + a, pz + b); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const sc = hi - lo; if (SLOPE) { if (sc < 0.45 && (!best || sc > best.sc)) best = { sc, x: px, z: pz }; } else if (!best || sc < best.sc) best = { sc, x: px, z: pz };
    }
    const V = await import('/src/game/props/vehicleGeometry.ts');
    const root = w._root;
    const terrain = []; w._ws.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.name === 'terrain') terrain.push(o); });
    const rc = new TH.Raycaster(); const floor = (px, pz) => { rc.set(new TH.Vector3(px, 80, pz), new TH.Vector3(0, -1, 0)); const hh = rc.intersectObjects(terrain, false)[0]; return hh ? hh.point.y : w.groundAt(px, pz); };
    const mh = V.buildVehicle('motorhome', V.paintFor('motorhome', 'a'), true);
    mh.rotation.y = 0.6; mh.position.set(best.x, 0, best.z); let lo = 1e9; for (const [dx, dz] of [[0, 0], [0.2, 0.7], [-0.2, 0.7], [0.2, -0.7], [-0.2, -0.7]]) lo = Math.min(lo, floor(best.x + dx, best.z + dz)); mh.position.y = lo; root.add(mh);
    const rv = { x: best.x + 4.5, z: best.z + 0.5 };
    cb.game.setState(st => { const g = structuredClone(st.game); g.structures.push({ id: 'cbrv', kind: 'rv_camper', x: rv.x, z: rv.z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }); return { game: g }; });
    h.finish();
    // the delivery truck, held on the driveway at the steepest cut between the county road and the camp
    const tr = w.truck; tr.qaHold([], Math.max(1, tr.inLength * 0.82));
    const tp = tr._truck.position.clone();
    // wheel contact: the real truck on the driveway and a second one on the steepest grade near camp, ray test under each wheel bottom
    const Tg = await import('/src/game/props/truckGeometry.ts'), P = await import('/src/game/props/vehiclePose.ts');
    let st = null;
    for (let dx = -40; dx <= 40; dx += 2) for (let dz = -40; dz <= 40; dz += 2) { const px = c[0] + dx, pz = c[1] + dz; if (Math.hypot(dx, dz) < 12 || w.onBuilding(px, pz, 4, true, true)) continue; const gr = Math.abs(w.groundAt(px, pz + 1) - w.groundAt(px, pz - 1)) / 2 + Math.abs(w.groundAt(px + 1, pz) - w.groundAt(px - 1, pz)) / 2; if (gr < 0.14 && (!st || gr > st.gr)) st = { gr, x: px, z: pz }; }
    const slopeTruck = Tg.buildTruck(); const f = P.fitVehiclePose(floor, st.x, st.z, 0.7, 0.165, 0.445);
    slopeTruck.position.set(st.x, f.y, st.z); slopeTruck.rotation.order = 'YXZ'; slopeTruck.rotation.set(f.pitch, 0.7, f.roll); root.add(slopeTruck); slopeTruck.updateMatrixWorld(true);
    const gap = (tk) => { const out = []; for (const [lx, lz] of [[0.165, 0.47], [-0.165, 0.47], [0.165, -0.42], [-0.165, -0.42]]) { const v = new TH.Vector3(lx, 0, lz).applyMatrix4(tk.matrixWorld); out.push(+(v.y - floor(v.x, v.z)).toFixed(3)); } return out; };
    const slope = { x: st.x, z: st.z, grade: +st.gr.toFixed(2), pose: f, gaps: gap(slopeTruck), driveGaps: gap(w.truck._truck) };
    console.log('WHEELGAPS ' + JSON.stringify(slope));
    window.__g = { slope, mh: { x: best.x, z: best.z }, rv, truck: { x: tp.x, z: tp.z, rot: tr._truck.rotation.y }, inLength: tr.inLength };
    return window.__g;
  },
  frames: async ({ shot, set, orbit, person, notes }) => {
    const { mh, rv, truck } = notes;
    // --only day|dusk and --rv (skip the truck frames) keep a sweep short on a loaded box
    const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null, rvOnly = process.argv.includes('--rv');
    for (const [tag, hour] of [['day', 11], ['dusk', 18.6]]) {
      if (only && only !== tag) continue;
      await set({ hour, bp: false, view: 'full', ug: false });
      await person(mh.x + 1.0, mh.z - 1.0);
      await orbit(2.0, 0.07, 0.4, mh.x, mh.z, 0.2); await shot(`a-mh-eye-${tag}`);
      await orbit(2.6, 0.5, 3.4, mh.x, mh.z, 0.2); await shot(`b-mh-air-${tag}`);
      if (rv) {
        await person(rv.x - 1.0, rv.z - 1.0);
        await orbit(2.4, 0.07, 0.7, rv.x, rv.z, 0.2); await shot(`c-rv-eye-${tag}`);
        await orbit(4.5, 0.95, 3.6, rv.x, rv.z, 0.2); await shot(`d-rv-air-${tag}`);
      }
      if (rvOnly) continue;
      await person(truck.x + 0.7, truck.z - 0.7);
      await person(notes.slope.x + 0.8, notes.slope.z - 0.8); await orbit(2.2, 0.06, 0.7 + 1.57, notes.slope.x, notes.slope.z, 0.15); await shot(`h-slope-truck-side-${tag}`);
      await orbit(2.2, 0.06, 0.7 + 0.5, notes.slope.x, notes.slope.z, 0.15); await shot(`i-slope-truck-front-${tag}`);
      await orbit(2.0, 0.06, truck.rot + 0.9, truck.x, truck.z, 0.18); await shot(`e-truck-eye-${tag}`);
      await orbit(2.0, 0.05, truck.rot + 1.57, truck.x, truck.z, 0.1); await shot(`f-truck-side-${tag}`);
      await orbit(4.0, 1.0, truck.rot + 2.4, truck.x, truck.z, 0.18); await shot(`g-truck-air-${tag}`);
    }
  },
});
