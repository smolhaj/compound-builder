/**
 * Night 107: same-pose frames of the ground and material reads (road track at night, bog / meadow in summer, caliche drive in sun, retaining-wall stair slabs,
 * a year-15 log house's metal roof) on the grown homestead, per pose and hour. One frame each (the live loop), the first pose twice for the noise floor.
 *   flock /tmp/cb.lock node scripts/groundMaterialShots107.mjs --out /tmp/claude-0/night107/before [--times 12,18.5,23] [--views air,paint,logh,eye,gate,drive] [--url 'clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1']
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = resolve(opt('--out', '/tmp/claude-0/night107/before')), port = Number(opt('--port', 5481)), q = opt('--q', 'medium');
const times = opt('--times', '12,18.5,23').split(',').map(Number), views = opt('--views', 'air,paint,logh,eye').split(',');
const query = opt('--url', 'clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1');
const tagp = opt('--tag', 'a'), noise = opt('--noise', '0') === '1';
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?${query}`);
  await page.waitForFunction(() => window.__cb?.qa && (window.__grown || !/grown=1/.test(location.search)));
  const settle = async n => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(([f0, n]) => window.__cb.qa.frames >= f0 + n, [f0, n], { polling: 100 }); };
  await settle(25);
  await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); store.getState().setQuality(q); window.__cb.qa.hideHud?.(true);
    const G = game, g = structuredClone(G.getState().game); g.clock.t = 2 * 365 + (((200 - g.clock.startDoy) % 365) + 365) % 365 + 0.5; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24)); G.setState({ game: g }); window.__cb.world.lakes?.setIce(-1); }, q);
  const poses = {
    air: () => page.evaluate(() => { const { cam, world } = window.__cb; const c = world.camp; window.__cb.qa.pose = null; cam.target.set(c.x, 0, c.z); cam.yaw = 0.4; cam.pitch = 0.75; cam.radius = 60; }),
    paint: () => page.evaluate(() => { const { world, game } = window.__cb, h = game.getState().game.structures.find(s => s.kind === 'cottage') ?? game.getState().game.structures.find(s => s.kind === 'guest_house'), gr = world.groundAt, ex = h.x + 2.2, ez = h.z + 3.2; window.__cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.5, z: ez, lx: h.x, ly: gr(h.x, h.z) + 0.3, lz: h.z, fov: 60 }; }),
    logh: () => page.evaluate(() => { const { world, game } = window.__cb, h = game.getState().game.structures.find(s => s.kind === 'log_house'), gr = world.groundAt, ex = h.x + 2.2, ez = h.z + 3.2; window.__cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.5, z: ez, lx: h.x, ly: gr(h.x, h.z) + 0.3, lz: h.z, fov: 60 }; }),
    eye: () => page.evaluate(() => { const { world, game } = window.__cb, h = game.getState().game.structures.find(s => s.kind === 'log_house') ?? game.getState().game.structures[0], gr = world.groundAt, ex = h.x + 4.2, ez = h.z + 5.2; window.__cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.5, z: ez, lx: h.x, ly: gr(h.x, h.z) + 0.35, lz: h.z, fov: 55 }; }),
    gate: () => page.evaluate(() => { const { world, cam } = window.__cb, g = world.access.gate; window.__cb.qa.pose = null; cam.target.set(g.x, world.groundAt(g.x, g.z), g.z); cam.radius = 40; cam.pitch = 0.8; cam.yaw = 0.2; }),
    drive: () => page.evaluate(() => { const { world } = window.__cb, d = world.access.drive, k = Math.min(d.length - 2, 6), a = d[k], b = d[k + 1], gr = world.groundAt, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; window.__cb.qa.pose = { x: a[0] - dx / l * 3, y: gr(a[0], a[1]) + 0.5, z: a[1] - dz / l * 3, lx: a[0] + dx / l * 10, ly: gr(a[0], a[1]) + 0.3, lz: a[1] + dz / l * 10, fov: 60 }; }),
  };
  for (const t of times) {
    await page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), t);
    await settle(8);
    for (const v of views) {
      await poses[v](); await settle(4);
      const tag = `${tagp}-${v}-${String(t).replace('.', 'h')}`;
      await page.screenshot({ path: `${out}/${tag}.png` }); console.log(`${out}/${tag}.png`);
      if (opt('--pick', '')) for (const pk of opt('--pick', '').split(';')) {
        const [px, py] = pk.split(',').map(Number);
        console.log('PICK', pk, JSON.stringify(await page.evaluate(([px, py]) => {
          const cb = window.__cb, T = cb.THREE, cam = cb.ws.camera, rc = new T.Raycaster(); rc.layers.enableAll();
          rc.setFromCamera(new T.Vector2(px / 1280 * 2 - 1, -(py / 800) * 2 + 1), cam);
          const hits = []; cb.ws.scene.traverse(o => { if (!o.isMesh || !o.visible) return; try { hits.push(...rc.intersectObject(o, false)); } catch { /* a mesh with a custom raycast */ } }); hits.sort((a, b) => a.distance - b.distance); hits.length = Math.min(hits.length, 5);
          const chain = o => { const a = []; for (let q = o; q && a.length < 6; q = q.parent) a.push(q.name || q.type); return a.join('<'); };
          return hits.map(h => ({ d: +h.distance.toFixed(2), chain: chain(h.object), mat: h.object.material?.name || h.object.material?.type, col: h.object.material?.color?.getHexString?.(), nm: h.object.name }));
        }, [px, py])));
      }
      if (noise && v === views[0]) { await settle(3); await page.screenshot({ path: `${out}/${tag}-again.png` }); }
    }
  }
} finally { await browser.close(); vite.kill(); }
