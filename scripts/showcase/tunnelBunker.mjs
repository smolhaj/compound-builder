/**
 * Tunnel and bunker compound showcase: a rock tunnel bored through the hill from a portal and motor court at the foot of the rock face up to the
 * compound above it, a lodge and a gate-side cabin on the bench, and a bunker (hatch, tunnel, bunkroom, galley, storeroom, plant room, medical bay,
 * control room) dug under it. Same lot as the mountain showcase (the PNW hillside with a rock face); built from a fresh seeded game.
 *   flock /tmp/cb.lock node scripts/showcase/tunnelBunker.mjs [--out /tmp/claude-0/show4/tunnel-bunker] [--port 5994] [--shots 01,02]
 */
import { showcase } from './lib.mjs';

await showcase({
  name: 'tunnel-bunker', defaultPort: 5994,
  // (lotseed 3: both portals meet their faces square; lotseed 8, the mountain showcase's lot, only allows a bore along its face: pass --query to see it)
  query: 'region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=3&elev=600',
  build: async () => {
    const h = window.__h, cb = window.__cb, G = cb.game, gs = () => G.getState().game, w = cb.world;
    h.fund();
    const why = G.getState().hookup('drive'); h.ok('Drive from the county road', !why, why ?? '');
    if (!why) { G.getState().advance(200); G.setState(s => { const g = structuredClone(s.game); g.structures = []; g.clock.speed = 0; return { game: g }; }); }
    const T = await import('/src/sim/terrainState.ts'), TX = await import('/src/sim/terrainFx.ts');
    const bore = T.boreTo(gs(), [w.camp.x, w.camp.z], 45);
    const out = { camp: [w.camp.x, w.camp.z] };
    if (!bore) { h.ok('Rock tunnel', false, 'no bore the land allows from the camp'); return out; }
    const lowFirst = bore.stats.ya <= bore.stats.yb, low = lowFirst ? bore.a : bore.b, high = lowFirst ? bore.b : bore.a;
    out.low = low; out.high = high; out.bore = TX.boreText(bore.stats);
    const tid = h.draw('rock_tunnel', [low, high]);
    h.ok('Rock tunnel (court portal to the compound)', !!tid, tid ?? G.getState().toolProblem ?? 'nothing laid');
    const L = Math.hypot(high[0] - low[0], high[1] - low[1]), inx = (high[0] - low[0]) / L, inz = (high[1] - low[1]) / L;
    out.dir = [inx, inz];
    // the court at the low portal, its back to the rock
    out.court = h.place('Motor court at the portal', 'motor_court', low[0] - inx * 7, low[1] - inz * 7, [0, 1, 2, 3], 5, 1);   // (out in front of the mouth, clear of the tunnel line)
    // the compound at the high portal: a lodge and a cabin, a garden, a floodlight tower; the bunker under it
    const hx = high[0] + inx * 6, hz = high[1] + inz * 6;
    out.lodge = h.place('Lodge', 'lodge', hx, hz, [0, 1, 2, 3], 10, 1.5);
    const lg = out.lodge ?? { x: hx, z: hz };
    out.cabin = h.place('Guest cabin', 'timber_cabin', lg.x + 8, lg.z + 4, [0, 1, 2, 3], 8);
    out.garden = h.place('Garden', 'garden', lg.x - 8, lg.z + 5, [0], 8);
    out.tower = h.place('Floodlight tower beside the portal', 'watchtower_flood', high[0] + inx * 2 - inz * 3.5, high[1] + inz * 2 + inx * 3.5, [0], 5);   // (beside the mouth, never over the tunnel line)
    out.hatch = h.place('Bunker hatch', 'bunker_hatch', lg.x + 1, lg.z - 6, [0], 6);
    const ht = out.hatch ?? lg;
    h.finish();
    let prev = ht;
    out.rooms = {};
    for (const [k, label] of [['bunker_corridor', 'Tunnel'], ['bunker_dorm', 'Bunkroom'], ['bunker_galley', 'Galley'], ['bunker_stores', 'Storeroom'], ['bunker_plant', 'Plant room'], ['bunker_medical', 'Medical bay'], ['bunker_comms', 'Control room and armory']]) {
      const p = h.place(label, k, ht.x, ht.z, [0, 1, 2, 3], 7, 1); out.rooms[k] = p;
    }
    h.finish();
    G.setState(s => { const g = structuredClone(s.game); g.stock.lumber = Math.max(g.stock.lumber ?? 0, 40); return { game: g }; });
    out.furnished = gs().structures.map(s => { try { return [s.kind, G.getState().furnishAll(s.id)]; } catch (e) { return [s.kind, String(e)]; } });
    for (const k of ['suv', 'old_pickup']) { try { const V = await import('/src/sim/vehicles.ts'); G.getState().money(g => V.buyVehicle(g, k)); } catch {} }
    h.finish(); h.sync();
    out.structs = gs().structures.map(s => [s.kind, s.id, +s.x.toFixed(1), +s.z.toFixed(1), s.rot]);
    return out;
  },
  frames: async ({ shot, set, orbit, eyeAt, person, notes }) => {
    const low = notes.low ? { x: notes.low[0], z: notes.low[1] } : { x: notes.camp[0], z: notes.camp[1] }, high = notes.high ? { x: notes.high[0], z: notes.high[1] } : low;
    const mid = { x: (low.x + high.x) / 2, z: (low.z + high.z) / 2 };
    const lg = notes.lodge ?? high, ht = notes.hatch ?? lg, ct = notes.court ?? low;
    const yawIn = notes.dir ? Math.atan2(-notes.dir[0], -notes.dir[1]) : 0;   // looking up the line from the foot
    await set({ hour: 10, bp: false, view: 'full', ug: false });
    await orbit(60, 0.5, yawIn, mid.x, mid.z); await shot('01-aerial-day');
    await orbit(40, 1.15, yawIn, mid.x, mid.z); await shot('02-top-day');
    // each portal from the front (on the axis, eye level), at 45 degrees, from the side and from above: out = the way the tunnel mouth faces
    const d = notes.dir ?? [1, 0], yawLow = Math.atan2(-d[0], -d[1]), yawHigh = yawLow + Math.PI;
    await orbit(8, 0.78, yawLow + 0.5, low.x, low.z, 0.4); await shot('03b-low-portal-45-day');
    await orbit(8, 0.3, yawLow + 1.1, low.x, low.z, 0.5); await shot('03c-low-portal-side-day');
    await orbit(10, 1.3, yawLow, low.x, low.z, 0.4); await shot('03d-low-portal-above-day');
    // the low portal at eye level with a person in front of it (it stands in open meadow on this lot: clear of trees), and the cutting from beside it
    const pl = await person(low.x - d[0] * 2.4 + d[1] * 0.9, low.z - d[1] * 2.4 - d[0] * 0.9);
    const el = await eyeAt([low.x, low.z], Math.atan2(-d[1], -d[0]), [5, 6, 7, 8, 10, 12], 0.95, 0.6); console.error('eye low', JSON.stringify(el), JSON.stringify(pl)); await shot('03e-low-portal-eye-person-day');
    const el2 = await eyeAt([low.x, low.z], Math.atan2(-d[1], -d[0]) - 0.5, [6, 7, 8, 9, 11, 13], 0.9, 0.8); console.error('eye low 2', JSON.stringify(el2)); await shot('03f-low-portal-eye-side-day');
    // the person and the eye-level frame are at the high portal, in the open (the low portal stands in dense forest: no clear eye-level view there)
    const p = await person(high.x + d[0] * 2.6, high.z + d[1] * 2.6);
    const e1 = await eyeAt(p, Math.atan2(d[1], d[0]), [4, 5.5, 7, 9, 11], 0.95, 0.6); console.error('eye1', JSON.stringify(e1)); await shot('04-high-portal-eye-person-day');
    const eh = await eyeAt([high.x, high.z], Math.atan2(d[1], d[0]), [5, 6, 7, 8, 10], 0.7, 0.5); console.error('front eye high', JSON.stringify(eh)); await shot('05a-high-portal-front-eye-day');
    await orbit(9, 0.78, yawHigh + 0.5, high.x, high.z, 0.4); await shot('05b-high-portal-45-day');
    await orbit(15, 1.25, yawHigh, high.x, high.z, 0.6); await shot('05c-high-portal-above-day');
    await orbit(22, 1.2, yawIn + 0.8, lg.x, lg.z, 0.5); await shot('06-lodge-compound-from-above-day');
    await orbit(9, 0.9, yawIn + 0.4, ht.x, ht.z, -1.0); await shot('08-bunker-rooms-from-above');
    await orbit(7, 0.45, yawIn + 1.0, ht.x, ht.z, -1.0); await shot('09-bunker-rooms-low');
    await set({ view: 'cutaway' }); await orbit(6, 0.7, yawIn + 0.6, ht.x, ht.z, -1.0); await shot('10-bunker-cutaway');
    await set({ ug: false, view: 'cutaway' }); await orbit(6.5, 0.95, 0.5, lg.x, lg.z, 0.2); await shot('11-lodge-cutaway');
    await set({ view: 'full', hour: 18.6 }); await orbit(11, 0.25, yawIn + 0.4, low.x, low.z, 0.9); await shot('12-dusk-portal');
    const ed = el ? await eyeAt([low.x, low.z], Math.atan2(el[1] - low.z, el[0] - low.x), [Math.hypot(el[0] - low.x, el[1] - low.z)], 0.95, 0.6) : null;   // (the same eye as the day frame)
     console.error('eye dusk', JSON.stringify(ed)); await shot('12b-dusk-portal-eye');
    await set({ hour: 22 }); await orbit(9, 0.2, yawIn + 0.4, low.x, low.z, 0.9); await shot('13-night-portal');
    await orbit(50, 0.5, yawIn, mid.x, mid.z); await shot('14-night-aerial');
    await set({ ug: true, view: 'cutaway' }); await orbit(7, 0.8, yawIn + 0.6, ht.x, ht.z, -1.0); await shot('15-night-bunker-cutaway');
    await set({ ug: false, view: 'full', hour: 10, bp: true }); await orbit(50, 0.8, yawIn, mid.x, mid.z); await shot('16-blueprint');
  },
});
