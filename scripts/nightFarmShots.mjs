// In-world livestock shots (docs/DECISIONS.md, "Realistic livestock"): a person beside the herd at eye level (scale), the pasture from above,
// the barn yard at dawn / noon / dusk / night, the chicken coop run. The real game, not the animal viewer.
//   flock /tmp/cb.lock node scripts/livestockShots.mjs <outDir> [port=5961] [quality=high] [only]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5961), quality = process.argv[4] || 'high', only = process.argv[5] || '';
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=1&clean`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(q => window.__cb.store.getState().setQuality(q), quality);
  const frames = async () => { await page.evaluate(() => window.__cb.qa.renderNow()); };
  const run = (n, h = 11) => page.evaluate(([n, h]) => { const { world, game } = window.__cb, g = game.getState().game; for (let i = 0; i < n; i++) { world.updatePeople(0.1, g, h, 1); world.updateLivestock(0.1, g, h, 1); } }, [n, h]);
  const shot = async (name) => { if (only && !name.includes(only)) return; await frames(); await frames(); await page.screenshot({ path: `${out}/${name}.png` }); lap(name); };
  await page.evaluate(async () => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
    const c = cb.world.camp;
    const g = structuredClone(G.getState().game);
    g.structures = g.structures.filter(x => Math.hypot(x.x - c.x, x.z - c.z) > 16);
    const B = [['farmhouse', -3, -4], ['barn', -10, -7.5], ['sheep_barn', 8, -7], ['chicken_coop', -8, 1.5], ['barnyard', 3, 5]];
    for (const [kind, dx, dz] of B) g.structures.push({ id: 'cb' + kind, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    g.stock.goat = 4; g.stock.cow = 5; g.stock.steer = 3; g.stock.sheep = 6; g.stock.pig = 4; g.stock.rabbit = 3;
    g.clock.t = Math.floor(g.clock.t) + 0.46;
    g.gate.next = 1e9; g.gate.pending = null; g.gate.card = null;
    G.setState({ game: g });
    G.getState().advance(0.01);
    const st = cb.store.getState();
    st.setHudHidden(true); st.setTimeOfDay(11); st.setDayOfYear(172); st.setSeasonMode('summer'); st.setWeatherMode('clear');
  });
  await frames(); await run(60);
  await page.evaluate(() => { window.__cb.store.getState().setTimeOfDay(11); });
  await run(400);
  console.error('herd', await page.evaluate(() => window.__cb.world.livestock.animals().map(a => `${a.kind}@${a.x.toFixed(1)},${a.z.toFixed(1)}${a.inside ? 'i' : ''}`).join(' ')));
  // camera helpers. `look(tx, tz, dist, h, pref)`: of 16 bearings (starting with `pref`, alternating either side) the first spot `dist` away on open
  // ground from which the ground does not rise between the eye and the target (no hill in the shot, no wall), and the eye stands there at height `h`
  const look = (tx, tz, dist, h, pref = 0.4, ty = 0.12) => page.evaluate(([tx, tz, dist, h, pref, ty]) => {
    const { cam, world } = window.__cb, G = (x, z) => world.groundAt(x, z);
    let pick = null;
    for (let k = 0; k < 16 && !pick; k++) {
      const b = pref + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8;
      const [ex, ez] = world.openSpotNear(tx + Math.cos(b) * dist, tz + Math.sin(b) * dist, 0.3);
      if (Math.hypot(ex - tx, ez - tz) < dist * 0.6 || Math.hypot(ex - tx, ez - tz) > dist * 1.5) continue;
      const ey = G(ex, ez) + Math.max(h, 0.25), gy = G(tx, tz) + ty;
      let ok = true;
      for (let i = 1; i < 14; i++) { const t = i / 14, x = ex + (tx - ex) * t, z = ez + (tz - ez) * t; if (G(x, z) > ey + (gy - ey) * t - 0.02) { ok = false; break; } }
      if (ok) pick = [ex, ez];
    }
    if (!pick) pick = world.openSpotNear(tx + Math.cos(pref) * dist, tz + Math.sin(pref) * dist, 0.3);
    window.__cb.qa.pose = null; cam.placeEye(pick[0], pick[1], tx, tz, h);
    return pick;
  }, [tx, tz, dist, h, pref, ty]);
  const centroid = (kinds) => page.evaluate(kinds => {
    const an = window.__cb.world.livestock.animals().filter(a => !a.inside && kinds.includes(a.kind));
    return an.length ? [an.reduce((s, a) => s + a.x, 0) / an.length, an.reduce((s, a) => s + a.z, 0) / an.length] : null;
  }, kinds);
  const eye = async (kinds, dist, bearing, h) => { const c = await centroid(kinds); if (!c) return false; await look(c[0], c[1], dist, h, bearing); return true; };
  const person = (kind, dx, dz) => page.evaluate(([kind, dx, dz]) => {
    const { world, game } = window.__cb, g = game.getState().game, b = world.livestock.animals().find(a => a.kind === kind && !a.inside);
    const id = g.people.find(p => !p.kid).id, a = world.family._agents.get(id);
    if (b && a) { a.x = b.x + dx; a.z = b.z + dz; a.via = []; a.wait = 99; }
    world.updatePeople(0.01, g, 11, 1);
  }, [kind, dx, dz]);
  const aerial = (kinds, radius, pitch, yaw) => page.evaluate(([kinds, radius, pitch, yaw]) => {
    const { cam, world } = window.__cb, an = world.livestock.animals().filter(a => !a.inside && kinds.includes(a.kind));
    const cx = an.length ? an.reduce((s, a) => s + a.x, 0) / an.length : world.camp.x, cz = an.length ? an.reduce((s, a) => s + a.z, 0) / an.length : world.camp.z;
    window.__cb.qa.pose = null; cam.target.set(cx, world.groundAt(cx, cz) + 0.1, cz); cam.radius = radius; cam.pitch = pitch; cam.yaw = yaw;
  }, [kinds, radius, pitch, yaw]);

  // night survey of what already exists: the coop and hens, the family dogs at the house, a coyote at the edge of the yard (spawnDebug), hay in the barn
  const place = (tx, tz, dist, h, bearing, ty = 0.15) => look(tx, tz, dist, h, bearing, ty);
  const coop = await page.evaluate(() => { const s = window.__cb.game.getState().game.structures.find(x => x.kind === 'chicken_coop'); return s ? [s.x, s.z] : null; });
  const house = await page.evaluate(() => { const s = window.__cb.game.getState().game.structures.find(x => x.kind === 'farmhouse'); return s ? [s.x, s.z] : null; });
  for (const [name, hr] of [['dusk', 19.6], ['night', 22.8], ['predawn', 4.6]]) {
    await page.evaluate(h => window.__cb.store.getState().setTimeOfDay(h), hr);
    await run(name === 'dusk' ? 120 : 600, hr);
    if (coop) { await place(coop[0], coop[1], 2.2, 0.3, 0.9, 0.2); await shot(`night-coop-${name}`); }
    if (house) { await place(house[0], house[1], 3.2, 0.35, 0.5, 0.25); await shot(`night-house-${name}`); }
  }
  // a coyote at the edge of the yard, at night, with a person for scale
  await page.evaluate(h => window.__cb.store.getState().setTimeOfDay(h), 23);
  if (house) {
    const P = await page.evaluate(([hx, hz]) => { const w = window.__cb.world; const [x, z] = w.openSpotNear(hx + 6, hz + 2, 0.5); w.wildlife.spawnDebug('coyote', x + 2.5, z, 3.14, true, 'out'); return [x, z]; }, house);
    await run(5, 23);
    await place(P[0] + 2.5, P[1], 3.5, 0.25, 0.4, 0.15);
    await shot('night-coyote-yard');
    await page.evaluate(([P]) => { const { cam } = window.__cb; cam.target.set(P[0] + 2.5, window.__cb.world.groundAt(P[0] + 2.5, P[1]) + 0.1, P[1]); cam.radius = 6; cam.pitch = 0.9; cam.yaw = 0.4; }, [P]);
    await shot('night-coyote-above');
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
