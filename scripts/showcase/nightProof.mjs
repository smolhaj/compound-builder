/**
 * Night proof for the pale wall finishes and the forced door: a painted-lap cabin, a stucco stone house and a plain timber cabin on a forest clearing, with a person
 * for scale, by day, dusk and night; then a raid breach on the plain cabin (forced door, boarded windows) at eye level by day and by night.
 *   flock /tmp/cb.lock node scripts/showcase/nightProof.mjs [--out /tmp/claude-0/night11/after/proof] [--port 5993] [--shots 01,02]
 */
import { showcase } from './lib.mjs';

await showcase({
  name: 'night-proof', defaultPort: 5993,
  query: 'region=north_woods&lot=forest_clearing&relief=2&acres=40&lotseed=5',
  build: async () => {
    const h = window.__h, cb = window.__cb, G = cb.game, gs = () => G.getState().game;
    h.fund();
    const c = [cb.world.camp.x, cb.world.camp.z], out = { camp: c };
    out.white = h.place('Painted lap cabin', 'timber_cabin', c[0] - 10, c[1] - 6, [0, 1, 2, 3], 10);
    out.stucco = h.place('Stucco stone house', 'stone_house', c[0] + 8, c[1] - 8, [0, 1, 2, 3], 10);
    out.plain = h.place('Plain cabin (raided)', 'timber_cabin', c[0] + 4, c[1] + 10, [0, 1, 2, 3], 10);
    h.finish();
    if (out.white) G.getState().setFinish(out.white.id, { wall: 'painted_lap', roof: 'asphalt' });
    if (out.stucco) G.getState().setFinish(out.stucco.id, { wall: 'stucco', roof: 'standing_seam' });
    h.sync(); G.getState().setSpeed(0);
    return out;
  },
  frames: async ({ page, shot, set, orbit, eyeAt, person, notes }) => {
    const fwd = q => [Math.sin(q.rot * Math.PI / 2), Math.cos(q.rot * Math.PI / 2)];
    const w = notes.white, s = notes.stucco, p = notes.plain;
    await set({ hour: 11, bp: false, view: 'full', ug: false });
    const fa = fwd(w), a = await person(w.x + fa[0] * 2.6, w.z + fa[1] * 2.6), ba = Math.atan2(fa[1], fa[0]);
    await eyeAt(a, ba, [3.4, 4.2, 5.2], 0.95, 0.45); await shot('01-white-day-eye-person');
    await set({ hour: 20.6 }); await eyeAt(a, ba, [3.4, 4.2, 5.2], 0.95, 0.45); await shot('02-white-dusk-eye-person');
    await set({ hour: 23 }); await eyeAt(a, ba, [3.4, 4.2, 5.2], 0.95, 0.45); await shot('03-white-night-eye-person');
    await orbit(14, 0.5, 0.8, w.x, w.z, 0.4); await shot('04-white-night-three-quarter');
    const fb = fwd(s), b = await person(s.x + fb[0] * 2.8, s.z + fb[1] * 2.8), bb = Math.atan2(fb[1], fb[0]);
    await eyeAt(b, bb, [3.6, 4.6, 5.8], 0.95, 0.45); await shot('05-stucco-night-eye-person');
    await set({ hour: 11 }); await eyeAt(b, bb, [3.6, 4.6, 5.8], 0.95, 0.45); await shot('06-stucco-day-eye-person');
    // the raid: a crew forces the plain cabin
    const info = await page.evaluate(async ([id]) => {
      const { applyRaidDamage } = await import('/src/sim/raidDamage.ts');
      const { boxOf } = await import('/src/sim/raidWear.ts');
      const { mulberry32 } = await import('/src/sim/rng.ts');
      const { lookOf } = await import('/src/sim/damageLooks.ts');
      const G = window.__cb.game; let lines = null;
      G.setState(s => {
        const g = structuredClone(s.game), home = g.structures.find(x => x.id === id), bx = boxOf(home), cz = (bx.z0 + bx.z1) / 2;
        const ev = [{ t: 1, kind: 'breach', x: (bx.x0 + bx.x1) / 2, z: bx.z1 + 1.2 }, { t: 2, kind: 'breach', x: bx.x1 + 1.5, z: cz }, { t: 3, kind: 'rocket', from: 'r_2', x: bx.x1 + 1.3, z: cz }];
        for (let i = 0; i < 24; i++) ev.push({ t: 4 + i, kind: 'shot', from: 'r_1', to: 'h_1', hit: false });
        lines = applyRaidDamage(g, { events: ev, units: [] }, true, mulberry32(5));
        home.fixes = [{ part: 'glass', cond: 'poor', done: 0, hours: 12, supplied: false }];   // the broken downstairs glass open: the look reads it as a forced door
        return { game: g };
      });
      const g = G.getState().game, st = g.structures.find(x => x.id === id);
      return { lines, look: lookOf(g, st), fixes: st.fixes };
    }, [p.id]);
    console.error('raid', JSON.stringify(info));
    for (let i = 0; i < 12; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }
    await set({ hour: 11 });
    for (const [rot, tag] of [[0, 'a'], [1, 'b'], [2, 'c'], [3, 'd']]) { await eyeAt([p.x, p.z], rot * Math.PI / 2 + 0.4, [3.2, 4.5, 6], 0.95, 0.3); await shot(`07${tag}-forced-door-eye-day`); }
    await set({ hour: 22.5 });
    for (const [rot, tag] of [[0, 'a'], [1, 'b'], [2, 'c'], [3, 'd']]) { await eyeAt([p.x, p.z], rot * Math.PI / 2 + 0.4, [3.2, 4.5, 6], 0.95, 0.3); await shot(`08${tag}-forced-door-eye-night`); }
    await set({ hour: 11 }); await orbit(5, 0.35, 0.6, p.x, p.z, 0.3); await shot('09-forced-door-close-day');
  },
});
