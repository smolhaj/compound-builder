// The animals that live in buildings and scenes, in the real game: the barnyard, the sheep barn and its paddock, the coop and run, the pond, the dog on its bed and
// the cat in the house, the yard dog of a raid; eye level with a person, near and from the diorama, by day and by night.
//   flock /tmp/cb.lock node scripts/herdShots.mjs <outDir> [port=5992] [quality=medium] [only]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5992), quality = process.argv[4] || 'medium', only = process.argv[5] || '';
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(), lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=1&clean`);
  // (a dependency vite found late reloads its cache and fails the first load: load again)
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 90000 }).catch(async () => { await page.reload(); await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 200000 }); });
  const frames = () => page.evaluate(() => window.__cb.qa.renderNow());
  const run = (n, h) => page.evaluate(([n, h]) => { const { world, game } = window.__cb, g = game.getState().game; for (let i = 0; i < n; i++) { world.updatePeople(0.1, g, h, 1); world.updateLivestock(0.1, g, h, 1); } }, [n, h]);
  const shot = async name => { if (only && !only.split(',').some(o => name.includes(o))) return; await frames(); await frames(); await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 }); lap(name); };
  await page.evaluate(async ([q, HOUSE]) => {
    window.__house = HOUSE;
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    const g = structuredClone(G.getState().game);
    g.structures = g.structures.filter(x => Math.hypot(x.x - c.x, x.z - c.z) > 16);
    for (const [kind, dx, dz] of [[HOUSE, -3, -4], ['sheep_barn', 8, -7], ['chicken_coop', -8, 1.5], ['barnyard', 3, 5], ['pond', -9, 9]]) g.structures.push({ id: 'cb' + kind, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    Object.assign(g.stock, { goat: 14, cow: 11, steer: 1, sheep: 30, pig: 10, hen: 12 });
    g.farm ??= { greenhouses: {}, orchards: {}, ponds: {}, yard: {} }; g.farm.ponds = { ...g.farm.ponds, cbpond: { ...(g.farm.ponds?.cbpond ?? {}), trout: 400, crayfish: 1200 } };
    const { adoptDog } = await import('/src/sim/pets.ts'), { adoptCat } = await import('/src/sim/catCare.ts');
    adoptDog(g, { breed: 'collie', ageYears: 3 }); adoptCat(g, { home: 'house' });
    g.gate.next = 1e9; g.gate.pending = null; g.gate.card = null;
    G.setState({ game: g }); G.getState().advance(0.01);
    const st = cb.store.getState();
    st.setQuality(q); st.setHudHidden(true); st.setTimeOfDay(11); st.setDayOfYear(172); st.setSeasonMode('summer'); st.setWeatherMode('clear');
  }, [quality, process.env.HOUSE ?? 'log_house']);
  await frames(); await run(200, 11);
  // the camera in a building's own frame (its lot's center, x across the front, z out of the front), looking at a local point; `who`: a person put at a local point
  const at = (kind, eye, look, h, who) => page.evaluate(([kind, eye, look, h, who]) => {
    const { world, cam, game } = window.__cb, g = game.getState().game, s = g.structures.find(x => x.kind === kind), W = ([x, z]) => [s.x + x, s.z + z];
    const [ex, ez] = W(eye), [tx, tz] = W(look);
    if (who) { const id = g.people.find(p => !p.kid).id, a = world.family._agents.get(id); [a.x, a.z] = W(who); a.via = []; a.wait = 99; a.y = null; world.updatePeople(0.01, g, window.__h ?? 11, 1); world.updateLivestock(0.01, g, window.__h ?? 11, 1); }
    window.__cb.qa.pose = null; cam.placeEye(ex, ez, tx, tz, h);
  }, [kind, eye, look, h, who]);
  const dio = (kind, r, pitch, yaw, view = 'full') => page.evaluate(([kind, r, pitch, yaw, view]) => {
    const { world, cam, game, store } = window.__cb, s = game.getState().game.structures.find(x => x.kind === kind);
    store.getState().setBuildingView(view); window.__cb.qa.pose = null; cam.target.set(s.x, world.groundAt(s.x, s.z) + 0.1, s.z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw;
  }, [kind, r, pitch, yaw, view]);
  for (const [time, h] of [['day', 11], ['night', 22.5]]) {
    await page.evaluate(h => { window.__h = h; window.__cb.store.getState().setTimeOfDay(h); const G = window.__cb.game, g = structuredClone(G.getState().game); g.clock.t = Math.floor(g.clock.t) + h / 24; G.setState({ game: g }); }, h);   // (the clock too: the drawn frame steps the people and the pets by it)
    await run(300, h);
    if (time === 'day') lap('drawn: ' + await page.evaluate(() => { const L = window.__cb.world.livestock, n = {}; for (const a of L.animals()) n[a.kind] = (n[a.kind] ?? 0) + 1; return JSON.stringify({ walking: n, spare: L._spare }); }));
    await at('barnyard', [0.2, 2.3], [0, 0], 0.3, [0.45, 1.05]); await shot(`barnyard-eye-${time}`);
    await dio('barnyard', 3.2, 0.7, 0.6); await shot(`barnyard-near-${time}`);
    await dio('barnyard', 12, 0.8, 0.6); await shot(`barnyard-dio-${time}`);
    await at('sheep_barn', [0.1, 3.4], [0, 0], 0.2); await shot(`sheep-door-${time}`);
    await at('sheep_barn', [0.4, 3.6], [0, 1.4], 0.42, [0.95, 2.35]); await shot(`sheep-eye-${time}`);
    await dio('sheep_barn', 4.4, 0.8, 0.5); await shot(`sheep-near-${time}`);
    await at('chicken_coop', [0.35, 1.5], [0, 0.2], 0.24, [-0.6, 0.62]); await shot(`coop-eye-${time}`);
    await dio('chicken_coop', 2.6, 0.7, 0.5); await shot(`coop-near-${time}`);
    if (time === 'day') {
      await dio('pond', 1.6, 1.3, 0.5); await shot('pond-near-day');
      await dio('sheep_barn', 4.6, 0.95, 0.5, 'cutaway'); await shot('sheep-cutaway-day');
await page.evaluate(() => window.__cb.store.getState().setBuildingView('full'));
      await page.evaluate(() => window.__cb.store.getState().setBuildingView('full'));
    }
    if (time === 'night') await run(400, h);
    // the house dog and cat: on their own beds at night, curled up in their breed and coat; out by day
    await page.evaluate(() => { const { world, cam, game, store } = window.__cb, g = game.getState().game; store.getState().setBuildingView('cutaway'); const b = world._built.get('cb' + window.__house), s = b.group.userData.petSlots[0] ?? { x: 0, z: 0 };
      window.__cb.qa.pose = null; cam.target.set(b.placed.x + s.x + 0.1, b.group.position.y + 0.1, b.placed.z + s.z + 0.1); cam.radius = 1.0; cam.pitch = 0.95; cam.yaw = 0.5; });
    await shot(`house-pets-${time}`);
    await page.evaluate(() => window.__cb.store.getState().setBuildingView('full'));
    // the raid's yard dog
    await page.evaluate(() => { const { battle, world, cam, game } = window.__cb, s = game.getState().game.structures.find(x => x.id === 'cb' + window.__house); const P = battle.props; P.end?.(); battle._group.visible = true;
      P.centerOf = () => ({ x: s.x + 2, z: s.z + 1.6 }); P.onEvent({ t: 0, kind: 'alarm', what: 'dog' }); for (let i = 0; i < 22; i++) P.update(0.05, () => null);
      const x = s.x + 2.7, z = s.z + 2.15, g = game.getState().game, a = world.family._agents.get(g.people.find(p => !p.kid).id); a.x = x + 0.3; a.z = z - 0.1; a.via = []; a.wait = 99; world.updatePeople(0.01, g, window.__h, 1);
      window.__cb.qa.pose = null; cam.placeEye(x + 0.2, z + 1.1, x + 0.12, z, 0.2); });
    await shot(`raid-dog-eye-${time}`);
    await page.evaluate(() => window.__cb.battle.props.end());
  }
  // a herd standing on the steepest open ground near the camp, with a deer and a person: feet on the slope
  const slope = await page.evaluate(() => {
    const { world, cam, game, store } = window.__cb, G = world.groundAt, c = world.camp; window.__h = 11; store.getState().setTimeOfDay(11);
    let best = null;
    for (let x = c.x - 30; x < c.x + 30; x += 0.5) for (let z = c.z - 30; z < c.z + 30; z += 0.5) {
      const g = (r) => Math.hypot((G(x + r, z) - G(x - r, z)) / (2 * r), (G(x, z + r) - G(x, z - r)) / (2 * r)), a = g(0.3), b = g(0.9);
      if (a > 0.5 || b < 0.25 || world.onBuilding(x, z, 1)) continue;
      const m = Math.min(a, b); if (!best || m > best.m) best = { m, x, z };
    }
    const { x, z } = best, gx = (G(x + 0.5, z) - G(x - 0.5, z)), gz = (G(x, z + 0.5) - G(x, z - 0.5)), l = Math.hypot(gx, gz), u = [gx / l, gz / l], v = [-u[1], u[0]], g = game.getState().game;
    world.livestock._step = () => {};   // (they stand where they are put)
    const L = world.livestock, pick = ['cow', 'steer', 'goat', 'sheep', 'pig', 'cow', 'goat'], used = new Set();
    pick.forEach((k, i) => { const a = [...L._agents.values()].find(q => q.kind === k && !used.has(q.id) && !/y\d/.test(q.id)); if (!a) return; used.add(a.id);
      const s = (i - 3) * 0.5, t = (i % 2) * 0.45 - 0.2; a.x = x + v[0] * s + u[0] * t; a.z = z + v[1] * s + u[1] * t; a.rot = Math.atan2(u[0], u[1]) + [0, Math.PI, 1.57, 0.6, Math.PI, 1.57, 0][i]; a.wait = 9999; a.via = []; a.shelter = null; a.inside = false; a.y = null; a.lie = 0; });
    world.wildlife.spawnDebug('deer', x + u[0] * 0.8, z + u[1] * 0.8, Math.atan2(u[0], u[1]), true);
    const a = world.family._agents.get(g.people.find(p => !p.kid).id); a.x = x - u[0] * 0.5 + v[0] * 0.3; a.z = z - u[1] * 0.5 + v[1] * 0.3; a.via = []; a.wait = 9999; world.updatePeople(0.01, g, 11, 1);
    for (let i = 0; i < 40; i++) { world.updateLivestock(0.05, g, 11, 1); world.updateWildlife(0.01, g, 1); }
    window.__s = { x, z, u, v }; window.__cb.qa.pose = null; cam.placeEye(x + v[0] * 2.6, z + v[1] * 2.6, x, z, 0.35); return best.m;
  });
  lap('slope ' + slope.toFixed(2)); await shot('slope-side');
  await page.evaluate(() => { const { x, z, u, v } = window.__s; window.__cb.cam.placeEye(x - u[0] * 2.4 + v[0] * 0.8, z - u[1] * 2.4 + v[1] * 0.8, x, z, 0.4); });
  await shot('slope-below');
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
