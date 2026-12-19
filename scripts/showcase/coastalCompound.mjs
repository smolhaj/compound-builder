/**
 * Coastal compound showcase (a lake cove stands in for the shore): a marina and a boat dock with boats in the slips, a concrete sea wall along the beach
 * line, a lookout on the north headland, a stone house, a boat shed, a garden and a drive down to the shore, built from a fresh seeded game.
 *   flock /tmp/cb.lock node scripts/showcase/coastalCompound.mjs [--out /tmp/claude-0/show4/coastal] [--port 5993] [--shots 01,02]
 */
import { showcase } from './lib.mjs';

await showcase({
  name: 'coastal', defaultPort: 5993,
  query: 'region=pnw&lot=lake_cove&relief=5&acres=40&lotseed=4',
  build: async () => {
    const h = window.__h, cb = window.__cb, G = cb.game, gs = () => G.getState().game, w = cb.world;
    h.fund();
    const why = G.getState().hookup('drive'); h.ok('Drive from the county road', !why, why ?? '');
    if (!why) { G.getState().advance(200); G.setState(s => { const g = structuredClone(s.game); g.structures = []; g.clock.speed = 0; g.clock.t = 2 * 365 + 170.4; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24)); return { game: g }; }); }   // (advance(200) ran the clock into January: the boats were hauled out in the sim and none was drawn; back to mid June)
    const c = [w.camp.x, w.camp.z], lakeY = w.parcel.lakeY, out = { camp: c, lakeY };
    // the shoreline: for each z along the camp's reach, the x where the ground first rises above the lake (walking east from the water)
    const shoreAt = z => { for (let x = c[0] + 40; x > c[0] - 60; x -= 0.25) if (w.groundAt(x, z) < lakeY + 0.3) return x + 0.25; return null; };   // (walking west from the land until the ground drops to the water)
    const shore = []; for (let dz = -34; dz <= 34; dz += 2) { const x = shoreAt(c[1] + dz); if (x !== null) shore.push([x, c[1] + dz]); }
    out.shore = shore.map(p => p.map(n => +n.toFixed(1)));
    const mid = shore[Math.floor(shore.length / 2)] ?? [c[0] - 12, c[1]];
    out.marina = h.place('Marina (T-head pier, six slips)', 'marina', mid[0] - 1, mid[1] + 6, [0, 1, 2, 3], 6, 1);
    for (const dz of [-15, 14, -22, 22]) { out.dock = h.place('Boat dock (two slips)', 'boat_dock', mid[0] - 1, mid[1] + dz, [0, 1, 2, 3], 8, 1); if (out.dock) break; }
    G.setState(s => { const g = structuredClone(s.game); g.stock.jon_boat = 2; g.stock.skiff = 3; return { game: g }; });
    out.house = h.place('Stone house above the beach', 'stone_house', mid[0] + 12, mid[1] - 2, [0, 1, 2, 3], 10);
    out.shed = h.place('Boat shed (workshop)', 'workshop', mid[0] + 9, mid[1] + 8, [0, 1, 2, 3], 8);
    out.garden = h.place('Garden', 'garden', mid[0] + 12, mid[1] - 11, [0], 8);
    out.fire = h.place('Fire pit on the beach', 'fire_pit', mid[0] + 5, mid[1] - 2, [0], 5);
    out.well = h.place('Hand well', 'well_hand', mid[0] + 8, mid[1] + 1, [0], 6);
    // the lookout on the highest ground near the shore (the headland to the north or south)
    let hi = null; for (const [x, z] of shore) for (let dx = 0; dx <= 14; dx += 2) { const y = w.groundAt(x + dx, z); if (!hi || y > hi.y) hi = { x: x + dx, z, y }; }
    out.lookout = hi ? h.place('Lookout on the headland', 'watchtower_wood', hi.x, hi.z, [0], 8) : null;
    out.rise = hi ? h.place('Rise and lookout', 'rise_lookout', hi.x + 4, hi.z + 4, [0], 8) : null;
    h.finish();
    G.setState(s => { const g = structuredClone(s.game); g.stock.lumber = Math.max(g.stock.lumber ?? 0, 40); return { game: g }; });
    out.furnished = gs().structures.map(s => { try { return [s.kind, G.getState().furnishAll(s.id)]; } catch (e) { return [s.kind, String(e)]; } });
    // the sea wall: a concrete wall just inland of the shoreline across the whole cove (the pier crosses it by a gate)
    const wall = shore.filter(p => p[0] > c[0] - 50).map(p => [p[0] + 2.2, p[1]]);
    const pierAt = (st) => st ? gs().structures.find(s => s.id === st.id) : null;
    const gates = [];
    let acc = 0; const accAt = []; for (let i = 0; i < wall.length; i++) { if (i) acc += Math.hypot(wall[i][0] - wall[i - 1][0], wall[i][1] - wall[i - 1][1]); accAt.push(acc); }
    for (const st of [out.marina, out.dock]) { if (!st) continue; let bi = 0, bd = 1e9; wall.forEach((p, i) => { const d = Math.hypot(p[0] - st.x, p[1] - st.z); if (d < bd) { bd = d; bi = i; } }); gates.push({ at: accAt[bi], w: 2.0 }); }
    gates.sort((a, b) => a.at - b.at);
    const id = wall.length > 2 ? h.run('concrete_wall', wall, gates) : null;
    h.ok('Concrete sea wall along the beach, gates at the piers', !!id, id ?? G.getState().toolProblem ?? 'nothing laid');
    out.wall = wall.map(p => p.map(n => +n.toFixed(1)));
    h.finish(); h.sync();
    out.structs = gs().structures.map(s => [s.kind, s.id, +s.x.toFixed(1), +s.z.toFixed(1), s.rot]);
    return out;
  },
  frames: async ({ page, shot, set, orbit, eyeAt, person, notes }) => {
    const c = { x: notes.camp[0], z: notes.camp[1] };
    // (the showcase draws on request only, so the world's life pass does not run: run it before a pier frame, or a rebuilt pier shows no boats in its slips)
    const life = () => page.evaluate(() => { const cb = window.__cb, g = cb.game.getState().game; cb.world.updatePeople(0.05, g, 10, 0); });
    const mar = notes.marina ?? notes.dock ?? c, dock = notes.dock ?? mar, hs = notes.house ?? c, lk = notes.lookout ?? notes.rise ?? c, sh = notes.shed ?? c;
    const mid = { x: (mar.x + hs.x) / 2, z: (mar.z + hs.z) / 2 };
    await set({ hour: 10, bp: false, view: 'full', ug: false });
    await orbit(48, 0.55, 1.6, mid.x, mid.z); await shot('01-aerial-day');
    await orbit(34, 1.1, 1.6, mid.x, mid.z); await shot('02-top-day');
    await orbit(18, 0.3, 4.2, mar.x, mar.z, 0.3); await life(); await shot('03-marina-from-land-day');
    await orbit(14, 0.3, -1.57, mar.x - 3, mar.z, 0.2); await life(); await shot('04-marina-from-water-day');
    await orbit(9, 0.5, -2.2, dock.x - 3, dock.z, 0.1); await life(); await shot('04b-dock-and-boats-from-water-day');
    const p = await person(mar.x + 2.2, mar.z);
    const e1 = await eyeAt(p, 0, [3, 4, 5.5, 7, 9], 0.95, 0.5); console.error('eye1', JSON.stringify(e1)); await shot('05-pier-eye-person-day');
    await orbit(13, 0.8, 1.9, dock.x - 1.5, dock.z, 0.0); await life(); await shot('06-boat-dock-detail');
    await orbit(5.5, 0.3, 0.2, mar.x - 1.2, mar.z, 0.05); await life(); await shot('06b-marina-slips-boats-a');
    await orbit(5.5, 0.3, 2.9, mar.x - 1.2, mar.z, 0.05); await life(); await shot('06c-marina-slips-boats-b');
    // the marina's harbor boat (a 32 ft cruiser along the T-head): close, from the air, with a person on the pier for scale, and at dusk
    const hbp = await page.evaluate(() => { const o = [...window.__cb.world._built.values()].find(b => b.placed.kind === 'marina'), h = o?.group.userData.harbor; if (!h) return null; const v = h.g.getWorldPosition(new window.__cb.world._ws.scene.position.constructor()); return { x: v.x, z: v.z, vis: h.g.visible, wet: h.wet }; });
    console.error('harbor boat', JSON.stringify(hbp));
    if (hbp) {
      await orbit(11, 0.22, -1.57, hbp.x, hbp.z, 0.5); await life(); await shot('06d-harbor-boat-water-eye');
      await orbit(11, 0.22, 1.57, hbp.x, hbp.z, 0.5); await life(); await shot('06e-harbor-boat-pier-side');
      await orbit(16, 1.0, -1.57, hbp.x, hbp.z, 0.3); await life(); await shot('06f-harbor-boat-above');
      await orbit(38, 0.9, -1.2, hbp.x, hbp.z, 0.3); await life(); await shot('06g-harbor-boat-aerial');
      const pp = await person(hbp.x + (mar.x - hbp.x) * 0.9, hbp.z + (mar.z - hbp.z) * 0.9);   // (a person on the beach by the pier root, for scale against the hull)
      const mx = (hbp.x + pp[0]) / 2, mz = (hbp.z + pp[1]) / 2, ang = Math.atan2(pp[1] - hbp.z, pp[0] - hbp.x);
      await orbit(8, 0.12, ang + Math.PI / 2, mx, mz, 0.3); await life(); await shot('06h-harbor-boat-person-a');
      await orbit(8, 0.12, ang - Math.PI / 2, mx, mz, 0.3); await life(); await shot('06i-harbor-boat-person-b');
    }
    await orbit(9, 0.3, 2.0, mid.x - 1, mid.z, 0.4); await shot('07-sea-wall-detail');
    await orbit(10, 0.4, 0.9, lk.x, lk.z, 0.6); await shot('08-lookout-detail');
    const e2 = await eyeAt([lk.x, lk.z], 1.5, [4, 5.5, 7], 0.95, 1.0); console.error('eye2', JSON.stringify(e2)); await shot('09-lookout-eye-day');
    await set({ view: 'cutaway' }); await orbit(6.5, 0.95, 0.6, hs.x, hs.z, 0.2); await shot('10-house-cutaway-high');
    await orbit(5, 0.5, 0.6, sh.x, sh.z, 0.3); await shot('11-boat-shed-cutaway');
    await set({ view: 'full', hour: 18.6 }); await orbit(24, 0.25, 1.4, mar.x, mar.z, 0.4); await life(); await shot('12-dusk-marina');
    if (hbp) { await orbit(12, 0.2, -1.57, hbp.x, hbp.z, 0.5); await life(); await shot('12b-dusk-harbor-boat'); }
    await set({ hour: 22 }); await orbit(14, 0.2, 1.57, mar.x, mar.z, 0.5); await shot('13-night-pier-eye');
    await orbit(42, 0.5, 1.6, mid.x, mid.z); await shot('14-night-aerial');
    await set({ view: 'cutaway' }); await orbit(5.5, 0.9, 0.6, hs.x, hs.z, 0.2); await shot('15-night-house-cutaway');
    await set({ view: 'full', hour: 10, bp: true }); await orbit(42, 0.8, 1.6, mid.x, mid.z); await shot('16-blueprint');
  },
});
