/**
 * Life and effects frames (people, animals, vehicles, fire, rain, raid): the real world at eye level and from above, day and night.
 *   flock /tmp/cb.lock node scripts/lifeShots.mjs --out /tmp/claude-0/gfx/life/before [--q high] [--only fire,people] [--port 5471]
 * ?lowrender (software GL would step the tier down), frames drawn with renderFull(tier).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5471)), out = resolve(opt('--out', '/tmp/claude-0/gfx/life/before')), Q = opt('--q', 'high');
const only = opt('--only', '').split(',').filter(Boolean);
const want = n => !only.length || only.some(o => n.includes(o));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] });
const [VW, VH] = opt('--size', '1280x800').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
page.setDefaultTimeout(600000);
page.on('pageerror', e => console.error('PAGEERROR', e.message.slice(0, 300)));
let n = 0;
const shot = async name => { if (!want(name)) return; await page.evaluate(() => { const fp = window.__cb.world.atmos?.firePit; if (fp && window.__fireOn) fp._lit = 0.9; }); await page.evaluate(q => window.__cb.qa.renderFull(q), Q); await page.waitForTimeout(150); const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f }); console.log(f); };
const env = (h, weather = 'clear', doy = 200) => page.evaluate(([h, weather, doy]) => { const cb = window.__cb, s = cb.store.getState(); s.setWeatherMode(weather); const season = doy > 330 || doy < 80 ? 'winter' : 'summer'; s.setSeasonMode(season); s.setDayOfYear(doy); s.setTimeOfDay(h); cb.qa.weather = true; for (let i = 0; i < 16; i++) cb.weather.sim.update(5, season, h, weather); cb.valley?.snap?.(); }, [h, weather, doy]);
const wx = (mode, doy, h) => page.evaluate(([mode, doy, h]) => { const cb = window.__cb; cb.qa.weather = true; const season = doy > 330 || doy < 80 ? 'winter' : 'summer'; for (let i = 0; i < 16; i++) cb.weather.sim.update(5, season, h, mode); cb.valley?.snap?.(); }, [mode, doy, h]);
const run = (k, h) => page.evaluate(([k, h]) => { const { world, game } = window.__cb, g = game.getState().game; for (let i = 0; i < k; i++) { world.updatePeople(0.1, g, h, 1); world.updateLivestock?.(0.1, g, h, 1); } }, [k, h]);
const eyeAt = (tx, tz, dist, h, bearing, ty = 0.14) => page.evaluate(([tx, tz, dist, h, b, ty]) => { const { cam, world } = window.__cb; const ex = tx + Math.cos(b) * dist, ez = tz + Math.sin(b) * dist; window.__cb.qa.pose = null; cam.placeEye(ex, ez, tx, tz, h); }, [tx, tz, dist, h, bearing, ty]);
const personPos = i => page.evaluate(i => { const p = window.__cb.world.family.positions(); const q = p[i % p.length]; return q ? [q.x, q.z, p.length] : null; }, i);
try {
  await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=plains`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 });
  await page.evaluate(async q => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    G.getState().setSpeed(0); cb.store.getState().setQuality(q); cb.store.getState().setHudHidden?.(true);
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
    G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    const sp2 = cb.tool.findSpot('barn', sp[0] + 10, sp[1] + 1, 0);
    G.getState().plan('barn', sp2[0], sp2[1], 0);
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; st.supplied = true; } g.stock.cow = 3; g.stock.sheep = 4; g.stock.goat = 2; g.stock.pig = 2; g.gate.next = 1e9; g.gate.pending = null; g.gate.card = null; return { game: g }; });
    window.__home = { cabin: sp, barn: sp2 };
  }, Q);
  await page.waitForTimeout(1500);
  console.log('people', JSON.stringify(await personPos(0)));
  // 1. people: each household member close, at several hours (work, meal, evening)
  if (want('people') || want('yard')) for (const [h, tag] of [[10, 'work'], [12.5, 'meal'], [20, 'evening']]) {
    await env(h); await run(250, h);
    for (let i = 0; i < 4; i++) {
      const p = await personPos(i); if (!p) break;
      await eyeAt(p[0], p[1], 0.62, 0.15, 0.9 + i * 1.3);
      await shot(`people-${tag}-${i}`);
    }
  }
  await env(10); await run(100, 10);
  { const p = await personPos(0); await eyeAt(p[0], p[1], 2.2, 0.35, 1.2); await shot('people-mid'); }
  await page.evaluate(() => { const { cam, world } = window.__cb, h = window.__home.cabin; cam.target.set(h[0] + 2, world.groundAt(h[0], h[1]), h[1]); cam.radius = 9; cam.pitch = 0.75; cam.yaw = 0.5; });
  await shot('yard-aerial-day');
  // 4. fire pit at night
  await env(21.5); await run(200, 21.5);
  await page.evaluate(() => { window.__cb.world.atmos.qa.fire = 0.9; window.__cb.world.atmos.firePit._lit = 0.9; window.__fireOn = true; });
  { const fp = await page.evaluate(() => { const g = window.__cb.world.atmos.firePit.group.position; return [g.x, g.z]; }); await eyeAt(fp[0], fp[1], 1.1, 0.14, 1.0); await shot('fire-night-eye'); await eyeAt(fp[0], fp[1], 3, 0.3, 0.2); await shot('fire-night-mid');
    await page.evaluate(([x, z]) => { const { world, game } = window.__cb, g = game.getState().game; const ag = world.family._agents; let i = 0; for (const a of ag.values()) { a.x = x + Math.cos(i * 1.9) * 0.45; a.z = z + Math.sin(i * 1.9) * 0.45; a.via = []; a.wait = 99; i++; } world.updatePeople(0.01, g, 21.5, 1); }, fp);
    await eyeAt(fp[0], fp[1], 1.6, 0.2, 0.5); await shot('fire-night-people'); }
  await page.evaluate(() => { window.__fireOn = false; });
  // chimney / cabin at night
  await page.evaluate(() => { const { cam, world } = window.__cb, h = window.__home.cabin; cam.target.set(h[0], world.groundAt(h[0], h[1]) + 0.3, h[1]); cam.radius = 6; cam.pitch = 0.35; cam.yaw = 0.7; });
  await shot('cabin-night-chimney');
  // 5. rain with a person
  await env(14, 'rain', 292); await wx('rain', 292, 14); await run(100, 14);
  { const p = await personPos(0); await page.evaluate(([x, z]) => { const { world, game } = window.__cb, g = game.getState().game; for (const a of world.family._agents.values()) { a.x = x; a.z = z; a.via = []; a.wait = 99; break; } world.updatePeople(0.01, g, 14, 1); }, p); await eyeAt(p[0], p[1], 1.3, 0.17, 0.9); await shot('rain-eye'); await eyeAt(p[0], p[1], 4, 0.4, 0.9); await shot('rain-mid'); }
  await env(14, 'snow', 20); await wx('snow', 20, 14); await run(60, 14);
  { const p = await personPos(0); await eyeAt(p[0], p[1], 1.5, 0.17, 0.9); await shot('snow-eye'); }
  // vehicles: a row of the fleet's kinds on open ground (paint, glass, wear), then a pickup with its dust trail
  if (want('vehicles') || want('dust')) {
    await env(11);
    const row = await page.evaluate(async () => {
      const cb = window.__cb, V = await import('/src/game/props/vehicleGeometry.ts'), c = cb.world.camp;
      const [bx, bz] = cb.world.openSpotNear(c.x - 8, c.z + 9, 3);
      const kinds = ['pickup', 'suv', 'old_pickup', 'tractor', 'motorhome'], out = [];
      kinds.forEach((k, i) => { const g = V.buildVehicle(k, V.paintFor(k, 'qa' + i)); const x = bx + i * 1.25, z = bz + (i % 2) * 0.25; g.position.set(x, cb.world.groundAt(x, z), z); g.rotation.y = 0.5 + (i % 2) * 0.3; cb.ws.scene.add(g); out.push(g.uuid); });
      window.__vehRow = { bx, bz, out };
      return [bx, bz];
    });
    await page.evaluate(([bx, bz]) => { const { cam } = window.__cb; cam.placeEye(bx + 2.2, bz + 3.4, bx + 2.2, bz, 0.25); }, row);
    await shot('vehicles-day-front');
    await page.evaluate(([bx, bz]) => { const { cam } = window.__cb; cam.placeEye(bx + 0.2, bz + 1.6, bx + 0.4, bz, 0.2); }, row);
    await shot('vehicles-day-side');
    await env(22); await page.evaluate(([bx, bz]) => { const { cam } = window.__cb; cam.placeEye(bx + 2.2, bz + 3.0, bx + 2.2, bz, 0.25); }, row);
    await shot('vehicles-night');
    // the dust: a pickup driving past, the trail left behind it
    await env(11);
    await page.evaluate(async ([bx, bz]) => {
      const cb = window.__cb, V = await import('/src/game/props/vehicleGeometry.ts'), w = cb.world;
      const z = bz + 3.2, g = V.buildVehicle('pickup', 0x5b8fc4); g.rotation.y = Math.PI / 2; cb.ws.scene.add(g);
      let x = bx - 2.5;
      for (let k = 0; k < 40; k++) { x += 0.07; w.dust.update(0.1, [{ x, y: w.groundAt(x, z), z }], 0, 1, 0.05, 0.02, 800); }
      g.position.set(x, w.groundAt(x, z), z);
      cb.cam.placeEye(x - 0.9, z + 1.5, x - 0.7, z, 0.18);
    }, row);
    await shot('dust-trail-side');
    await page.evaluate(([bx, bz]) => { const { cam, world } = window.__cb; cam.placeEye(bx - 3.6, bz + 3.2, bx - 1.0, bz + 3.2, 0.25); }, row);
    await shot('dust-trail-rear');
  }
  // cold breath: a winter dawn, a person close, two moments of the breathing cycle
  await env(7, 'clear', 20); await run(30, 7);
  for (const k of [0, 1]) { const p = await personPos(1 + k); await eyeAt(p[0], p[1], 0.95, 0.22, 2.4 + k * 1.5); await shot(`breath-winter-${k}`); await run(8, 7); }
  // 6. fire on a building
  await env(21, 'clear', 226);
  await page.evaluate(async () => { const G = window.__cb.game; const { startFires } = await import('/src/sim/raidFire.ts'); G.setState(st => { const g = structuredClone(st.game); startFires(g, g.structures.filter(x => /barn/.test(x.kind)).map(x => ({ structure: x.id, x: x.x, z: x.z }))); for (const f of g.raidFires ?? []) f.intensity = 0.8; return { game: g }; }); });
  await page.waitForTimeout(800);
  await page.evaluate(() => { const { cam, world } = window.__cb, h = window.__home.barn; cam.target.set(h[0], world.groundAt(h[0], h[1]) + 0.3, h[1]); cam.radius = 8; cam.pitch = 0.3; cam.yaw = 0.6; });
  await shot('building-fire-night');
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
