/**
 * Cabin village showcase: a ring of sleeping cabins round a green and fire circle, a commons (fire pit and play area), a meeting hall, a garden,
 * a few single timber cabins up the lane, a split-rail yard fence with a gate and a county drive, on a forest clearing in the north woods.
 * Built from a fresh seeded game through the placement tool and store actions; construction is fast-forwarded the way the other shot scripts do.
 *   flock /tmp/cb.lock node scripts/showcase/cabinVillage.mjs [--out /tmp/claude-0/show4/cabin-village] [--port 5991] [--shots 01,02]
 */
import { showcase } from './lib.mjs';

await showcase({
  name: 'cabin-village', defaultPort: 5991,
  query: 'region=north_woods&lot=forest_clearing&relief=3&acres=40&lotseed=5',
  build: async () => {
    const h = window.__h, cb = window.__cb, G = cb.game, gs = () => G.getState().game;
    h.fund();
    const why = G.getState().hookup('drive'); h.ok('Drive from the county road', !why, why ?? '');
    if (!why) { G.getState().advance(200); G.setState(s => { const g = structuredClone(s.game); g.structures = []; g.clock.speed = 0; return { game: g }; }); }
    const c = [cb.world.camp.x, cb.world.camp.z];
    const out = { camp: c };
    out.village = h.place('Cabin village (six cabins round a green)', 'cabin_village', c[0] - 9, c[1] - 4, [0], 8, 1.5);   // (clear of the starter camp's tents and stacks)
    const v = out.village ?? { x: c[0], z: c[1] };
    out.hall = h.place('Meeting hall', 'meeting_hall', v.x + 9, v.z + 1, [0, 1, 2, 3], 10);
    out.garden = h.place('Garden', 'garden', v.x - 9, v.z + 2, [0], 10);
    out.garden2 = h.place('Second garden', 'garden', v.x - 8, v.z - 7, [0], 10);
    out.fire = h.place('Fire pit on the commons', 'fire_pit', v.x + 5, v.z - 7, [0], 6);
    out.play = h.place('Play area', 'play_area', v.x + 8, v.z - 8, [0], 6);
    out.cab1 = h.place('Single cabin A', 'timber_cabin', v.x + 4, v.z + 12, [0, 1, 2, 3], 8);
    out.cab2 = h.place('Single cabin B', 'timber_cabin', v.x + 12, v.z + 12, [0, 1, 2, 3], 8);
    out.cab3 = h.place('Single cabin C', 'timber_cabin', v.x + 19, v.z + 9, [0, 1, 2, 3], 8);
    out.privy = h.place('Outhouse', 'outhouse', v.x - 6, v.z + 9, [0, 1, 2, 3], 6);
    out.oven = h.place('Wood oven', 'wood_oven', v.x + 11, v.z - 3, [0, 1, 2, 3], 6);
    out.well = h.place('Hand well', 'well_hand', v.x - 3, v.z - 10, [0], 8);
    out.solar = h.place('Solar array', 'solar_array', v.x + 14, v.z - 10, [0, 1, 2, 3], 8);
    h.finish();
    // furnish every finished cabin
    G.setState(s => { const g = structuredClone(s.game); g.stock.lumber = Math.max(g.stock.lumber ?? 0, 40); return { game: g }; });
    out.furnished = gs().structures.map(s => { try { return [s.kind, G.getState().furnishAll(s.id)]; } catch (e) { return [s.kind, String(e)]; } });
    // a split-rail yard fence round the whole place with a gate on the drive side
    const xs = gs().structures.map(s => s.x), zs = gs().structures.map(s => s.z), pad = 7;
    const [x0, z0, x1, z1] = h.clamp(Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad, 2);
    // the gate goes where the drive crosses the fence line (arc length along the loop)
    const loop = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], drive = cb.world.access.drive;
    let arc = 0, gateAt = null;
    for (let i = 1; i < loop.length && gateAt === null; i++) { const a = loop[i - 1], b = loop[i], sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let j = 1; j < drive.length && gateAt === null; j++) { const c0 = drive[j - 1], d0 = drive[j], r1x = b[0] - a[0], r1z = b[1] - a[1], r2x = d0[0] - c0[0], r2z = d0[1] - c0[1], den = r1x * r2z - r1z * r2x; if (Math.abs(den) < 1e-9) continue; const t = ((c0[0] - a[0]) * r2z - (c0[1] - a[1]) * r2x) / den, u = ((c0[0] - a[0]) * r1z - (c0[1] - a[1]) * r1x) / den; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) { gateAt = arc + t * sl; out.gatePt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } }
      arc += sl; }
    out.gateAt = gateAt;
    const id = h.run('split_rail', loop, [{ at: gateAt ?? (x1 - x0) * 1.5 + (z1 - z0) * 0.5 + 3, w: 3.0 }]);
    h.ok('Split-rail yard fence with a gate', !!id, id ?? G.getState().toolProblem ?? 'nothing laid');
    h.finish(); h.sync();
    out.box = [x0, z0, x1, z1];
    out.driveEnd = cb.world.access.drive.at(-1); out.driveLen = cb.world.access.drive.length;
    // the cabin with the fewest trees round it (for the cutaway frame)
    const cabs = [out.cab1, out.cab2, out.cab3].filter(Boolean); const cnt = p => cb.world.treeSpecs.filter(t => Math.hypot(t.x - p.x, t.z - p.z) < 8).length; out.cabBest = cabs.sort((a, b) => cnt(a) - cnt(b))[0] ?? null; out.fence = id; out.structs = gs().structures.map(s => [s.kind, s.id, +s.x.toFixed(1), +s.z.toFixed(1), s.rot]);
    G.getState().setSpeed(0);
    return out;
  },
  frames: async ({ shot, set, orbit, eyeAt, person, notes }) => {
    const v = notes.village ?? { x: notes.camp[0], z: notes.camp[1] };
    const hall = notes.hall ?? v, cab = notes.cabBest ?? notes.cab1 ?? v, gar = notes.garden ?? v;
    await set({ hour: 10, bp: false, view: 'full', ug: false });
    await orbit(52, 0.6, 0.8, v.x + 3, v.z + 6); await shot('01-aerial-day');
    await orbit(24, 0.65, 0.8, v.x + 3, v.z + 3); await shot('01c-aerial-close-day');
    if (notes.gatePt) { await orbit(12, 0.35, 1.0, notes.gatePt[0], notes.gatePt[1], 0.4); await shot('01b-yard-fence-gate-on-the-drive'); await set({ hour: 18.6 }); await shot('01b2-gate-dusk'); await set({ hour: 10 }); await orbit(4, 0.25, 0.8, notes.gatePt[0], notes.gatePt[1], 0.3); await shot('01d-gate-close-outside'); await orbit(4, 0.25, 3.9, notes.gatePt[0], notes.gatePt[1], 0.3); await shot('01e-gate-close-inside'); await orbit(6.5, 0.5, 2.3, notes.gatePt[0], notes.gatePt[1], 0.5); await shot('01f-gate-from-road-high'); await orbit(6.5, 0.5, 5.6, notes.gatePt[0], notes.gatePt[1], 0.5); await shot('01g-gate-from-yard-high'); }
    await orbit(24, 1.1, 0.8, v.x, v.z); await shot('02-top-day');
    await orbit(18, 0.35, 2.4, v.x, v.z); await shot('03-three-quarter-day');
    // eye level with a person on the green
    const p = await person(v.x + 2.6, v.z + 0.4);
    const e1 = await eyeAt(p, -2.2, [2.6, 3.4, 4.5, 6], 0.95, 0.15); console.error('eye1', JSON.stringify(e1)); await shot('04-green-eye-person-day');
    const e2 = await eyeAt([hall.x, hall.z], 2.0, [5, 6.5, 8], 0.95, 0.3); console.error('eye2', JSON.stringify(e2)); await shot('05-meeting-hall-eye-day');
    if (notes.driveEnd) { const [dx, dz] = notes.driveEnd; await orbit(14, 0.5, 0.8, dx, dz, 0.2); await shot('05b-drive-end-above'); await orbit(5, 0.3, 2.4, dx, dz, 0.2); await shot('05c-drive-end-low'); await orbit(5, 0.3, 5.0, dx, dz, 0.2); await shot('05d-drive-end-low-b'); }
    await orbit(9, 0.45, 0.5, hall.x, hall.z, 0.4); await shot('06-meeting-hall-detail');
    await orbit(10, 0.4, 1.4, gar.x, gar.z, 0.3); await shot('07-garden-detail');
    await orbit(7, 0.5, 0.9, cab.x, cab.z, 0.4); await shot('08-single-cabin-detail');
    await set({ view: 'cutaway' }); await orbit(6.5, 0.95, 0.6, v.x, v.z, 0.2); await shot('09-village-cutaway-high');
    await orbit(5, 0.5, 0.6, hall.x, hall.z, 0.3); await shot('10-meeting-hall-cutaway');
    await orbit(4.5, 0.8, 0.5, cab.x, cab.z, 0.3); await shot('11-cabin-cutaway');
    await set({ view: 'xray' }); await orbit(8, 0.85, 0.5, v.x, v.z, 0.2); await shot('12-village-xray');
    await set({ view: 'full', hour: 18.6 }); const e3 = await eyeAt([v.x, v.z], 2.4, [9, 11, 13], 1.1, 0.8); console.error('eye3', JSON.stringify(e3)); await shot('13-dusk-eye');
    await set({ hour: 20.6 }); await shot('14-late-dusk-eye');
    const e5 = await eyeAt([v.x, v.z], 5.3, [8, 10, 12], 1.0, 0.8); console.error('eye5', JSON.stringify(e5)); await shot('14a-dusk-ring-backs-eye');
    await set({ hour: 22 }); const e4 = await eyeAt([hall.x, hall.z], 2.0, [5, 6.5, 8], 1.0, 0.5); console.error('eye4', JSON.stringify(e4)); await shot('14b-night-hall-eye');
    await orbit(34, 0.55, 0.8, v.x + 3, v.z + 2); await shot('15-night-aerial');
    await orbit(7, 0.3, 2.2, v.x, v.z, 0.5); await shot('15d-night-cabin-backs-close');
    await orbit(7, 0.3, 5.3, v.x, v.z, 0.5); await shot('15e-night-cabin-backs-close-b');
    await orbit(13, 0.4, 2.2, v.x, v.z, 0.3); await shot('15b-night-ring-backs-low');
    await orbit(13, 0.4, 5.3, v.x, v.z, 0.3); await shot('15c-night-ring-backs-low-b');
    await set({ view: 'cutaway' }); await orbit(5.5, 0.9, 0.6, v.x, v.z, 0.2); await shot('16-night-village-cutaway');
    await set({ view: 'full', hour: 10, bp: true }); await orbit(34, 0.8, 0.8, v.x, v.z); await shot('17-blueprint');
  },
});
