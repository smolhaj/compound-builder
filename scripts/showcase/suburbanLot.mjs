/**
 * Suburban lot showcase: a modular home with a porch, a detached metal garage, a driveway off the street, front wrought-iron fence with a gate,
 * a chain-link back yard, a thorn hedge side, a garden, a play area, a fire pit and a lawn, on a flat lot with the county road as the street.
 * Built from a fresh seeded game through the placement tool and store actions.
 *   flock /tmp/cb.lock node scripts/showcase/suburbanLot.mjs [--out /tmp/claude-0/show4/suburban-lot] [--port 5992] [--shots 01,02]
 */
import { showcase } from './lib.mjs';

await showcase({
  name: 'suburban-lot', defaultPort: 5992,
  query: 'region=rust_belt&lot=ridge&acres=5&relief=0&lotseed=3',
  build: async () => {
    const h = window.__h, cb = window.__cb, G = cb.game, gs = () => G.getState().game;
    h.fund();
    const why = G.getState().hookup('drive'); h.ok('Drive from the street', !why, why ?? '');
    if (!why) { G.getState().advance(200); G.setState(s => { const g = structuredClone(s.game); g.structures = []; g.clock.speed = 0; return { game: g }; }); }
    const c = [cb.world.camp.x, cb.world.camp.z], out = { camp: c, drive: cb.world.access.drive.map(p => p.map(n => +n.toFixed(1))).slice(0, 4) };
    G.getState().setFinishPick({ wall: 'vinyl_siding', roof: 'asphalt_shingle' });
    out.home = h.place('Modular home', 'modular_home', c[0], c[1], [0, 1, 2, 3], 12, 1.5);
    G.getState().setFinishPick({});
    const hm = out.home ?? { x: c[0], z: c[1], rot: 0 };
    out.porch = h.place('Porch', 'porch', hm.x, hm.z - 3, [hm.rot], 6);
    out.garage = h.place('Detached garage', 'metal_garage', hm.x + 9, hm.z + 3, [0, 1, 2, 3], 10);
    out.garden = h.place('Vegetable garden', 'garden', hm.x - 8, hm.z + 5, [0], 10);
    out.play = h.place('Play area', 'play_area', hm.x - 8, hm.z - 5, [0], 8);
    out.fire = h.place('Fire pit', 'fire_pit', hm.x + 4, hm.z + 8, [0], 8);
    out.shed = h.place('Workshop shed', 'workshop', hm.x + 14, hm.z + 9, [0, 1, 2, 3], 8);
    out.well = h.place('Hand well', 'well_hand', hm.x - 4, hm.z + 10, [0], 8);
    h.finish();
    G.setState(s => { const g = structuredClone(s.game); g.stock.lumber = Math.max(g.stock.lumber ?? 0, 40); return { game: g }; });
    out.furnished = gs().structures.map(s => { try { return [s.kind, G.getState().furnishAll(s.id)]; } catch (e) { return [s.kind, String(e)]; } });
    // the lot: front fence with a gate on the drive, side hedge, chain-link back yard
    const xs = gs().structures.map(s => s.x), zs = gs().structures.map(s => s.z), pad = 8;
    const [x0, z0, x1, z1] = h.clamp(Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad, 2);
    const fl = [[x0, z0], [x1, z0]], fa = h.driveCross(fl);
    const front = h.run('wrought_iron', fl, [{ at: fa ?? (x1 - x0) / 2, w: 2.4 }]); out.frontGateAt = fa;
    h.ok('Wrought-iron front fence with a gate', !!front, front ?? G.getState().toolProblem ?? 'nothing laid');
    const bl = [[x0, z1], [x1, z1]], ba = h.driveCross(bl);
    const back = h.run('chain_link', bl, ba === null ? [] : [{ at: ba, w: 2.4 }]);
    h.ok('Chain-link back fence', !!back, back ?? G.getState().toolProblem ?? 'nothing laid');
    const wl = [[x0, z0], [x0, z1]], wa = h.driveCross(wl);
    const sides = h.run('thorn_hedge', wl, wa === null ? [] : [{ at: wa, w: 2.4 }]);
    h.ok('Thorn hedge, west side', !!sides, sides ?? G.getState().toolProblem ?? 'nothing laid');
    const el = [[x1, z0], [x1, z1]], ea = h.driveCross(el);
    const east = h.run('woven_wire', el, ea === null ? [] : [{ at: ea, w: 2.4 }]);
    h.ok('Woven-wire fence, east side', !!east, east ?? G.getState().toolProblem ?? 'nothing laid');
    h.finish(); h.sync();
    out.box = [x0, z0, x1, z1]; out.structs = gs().structures.map(s => [s.kind, s.id, +s.x.toFixed(1), +s.z.toFixed(1), s.rot]);
    return out;
  },
  frames: async ({ page, shot, set, orbit, eyeAt, person, notes }) => {
    const hm = notes.home ?? { x: notes.camp[0], z: notes.camp[1] }, ga = notes.garage ?? hm, gd = notes.garden ?? hm, fp = notes.fire ?? hm, pl = notes.play ?? hm;
    await set({ hour: 10, bp: false, view: 'full', ug: false });
    await orbit(38, 0.6, 0.7, hm.x + 4, hm.z + 2); await shot('01-aerial-day');
    await orbit(24, 0.7, 0.7, hm.x + 3, hm.z + 1); await shot('01c-aerial-close-day');
    await orbit(26, 1.15, 0.7, hm.x + 4, hm.z + 2); await shot('02-top-day');
    await orbit(16, 0.3, 2.6, hm.x + 3, hm.z); await shot('03-front-three-quarter-day');
    const p = await person(hm.x + 0.5, hm.z - 3.5);
    const e1 = await eyeAt(p, -1.2, [3, 4, 5.5, 7, 9], 0.95, 0.15); console.error('eye1', JSON.stringify(e1)); await shot('04-street-eye-person-day');
    const e2 = await eyeAt([ga.x, ga.z], 0.3, [4, 5.5, 7], 0.95, 0.3); console.error('eye2', JSON.stringify(e2)); await shot('05-garage-driveway-eye-day');
    const dr = notes.drive[0], rx = await page.evaluate(z => window.__cb.world.county.x(z), dr[1]), fx = rx - 0.75;
    await orbit(7, 0.5, 1.2, fx, dr[1] - 0.8, 0.1); await shot('04c-frontage-apron-mailbox-day');
    await orbit(14, 0.35, 2.3, fx, dr[1] + 1, 0.1); await shot('04d-frontage-from-street-day');
    const pf = await person(fx - 0.15, dr[1] + 2.5);
    const e3 = await eyeAt(pf, 0.1, [2.2, 3, 4], 0.95, 0.3); console.error('eye3', JSON.stringify(e3)); await shot('04e-sidewalk-eye-person-day');
    await orbit(8, 0.4, 0.6, hm.x, hm.z, 0.4); await shot('06-home-detail');
    await orbit(9, 0.45, 1.6, gd.x, gd.z, 0.3); await shot('07-garden-detail');
    await orbit(9, 0.4, 2.2, pl.x, pl.z, 0.3); await shot('08-play-yard-detail');
    await orbit(8, 0.4, 3.4, fp.x, fp.z, 0.3); await shot('09-fire-pit-fence-detail');
    await set({ view: 'cutaway' }); await orbit(6.5, 0.95, 0.6, hm.x, hm.z, 0.2); await shot('10-home-cutaway-high');
    await orbit(4.2, 0.45, 0.6, hm.x, hm.z, 0.3); await shot('11-home-cutaway-low');
    await orbit(5, 0.8, 0.6, ga.x, ga.z, 0.2); await shot('12-garage-cutaway');
    await set({ view: 'xray' }); await orbit(7, 0.85, 0.6, hm.x, hm.z, 0.2); await shot('13-home-xray');
    await set({ view: 'full', hour: 18.6 }); await eyeAt(p, -1.2, [2.4, 3.2, 4.5, 6], 0.95, 0.5); await shot('14-dusk-eye');
    await set({ hour: 22 }); await shot('15-night-eye');
    await orbit(30, 0.5, 0.7, hm.x + 4, hm.z + 2); await shot('16-night-aerial');
    await set({ view: 'cutaway' }); await orbit(5.5, 0.85, 0.6, hm.x, hm.z, 0.2); await shot('17-night-home-cutaway');
  },
});
