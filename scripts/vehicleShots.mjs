/**
 * Parked vehicles: eye level beside one with a person for scale, and from above, day and night, on the mountain showcase.
 *   flock /tmp/cb.lock node scripts/vehicleShots.mjs --out /tmp/claude-0/veh26/after [--tag after] [--q medium] [--size 1280x800] [--times 12,22]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = resolve(opt('--out', '/tmp/claude-0/veh26/shots')), q = opt('--q', 'medium'), port = Number(opt('--port', 5461)), tag = opt('--tag', 'v');
const [W, H] = opt('--size', '1280x800').split('x').map(Number), times = opt('--times', '12,22').split(',').map(Number);
mkdirSync(out, { recursive: true });
setTimeout(() => { console.error('watchdog'); process.exit(2); }, 540000).unref();
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } }); page.setDefaultTimeout(300000);
  page.on('console', m => { if (m.type() === 'error') console.error('console', m.text().slice(0, 300)); });
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__showcase);
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); });
  await page.evaluate(q => window.__cb.store.getState().setQuality(q), q);
  for (let i = 0; i < 12; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(100); }
  const V = await page.evaluate(() => { const w = window.__cb.world; return w.fleet.group.children.filter(g => g.visible && ['motorhome', 'tractor', 'atv', 'trailer'].includes(g.userData.kind)).map(g => ({ kind: g.userData.kind, x: g.position.x, y: g.position.y, z: g.position.z, rot: g.rotation.y, gy: w.groundAt(g.position.x, g.position.z) })); });
  console.error('vehicles', JSON.stringify(V));
  console.error('census', JSON.stringify(await page.evaluate(() => window.__cb.census())));
  const frames = async () => { await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
  const shoot = async name => { await frames(); await frames(); await page.screenshot({ path: `${out}/${tag}-${name}.png` }); console.error('shot', name); };
  const eye = (x, z, lx, lz, h) => page.evaluate(([x, z, lx, lz, h]) => { const { world } = window.__cb, gr = world.groundAt; window.__cb.qa.pose = { x, y: gr(x, z) + h, z, lx, ly: gr(lx, lz) + 0.12, lz, fov: 55 }; }, [x, z, lx, lz, h]);
  const place = (px, pz, fx, fz) => page.evaluate(([x, z, fx, fz]) => { const w = window.__cb.world; const a = [...w.family._agents.values()][1] ?? [...w.family._agents.values()][0]; if (!a) return false; a.x = x; a.z = z; a.rot = Math.atan2(fx - x, fz - z); a.via = []; a.viaFor = null; return true; }, [px, pz, fx, fz]);
  if (args.includes('--debug')) {
    console.error('contact', JSON.stringify(await page.evaluate(() => { const c = window.__cb.world.contact, m = c.mesh; return { n: m.count, vis: m.visible, par: !!m.parent, en: c.enabled, view: window.__cb.world._view, under: window.__cb.world._under, uni: { n: m.material.uniforms.uNight.value, o: m.material.uniforms.uOpacity.value } }; })));
    await page.evaluate(() => { const m = window.__cb.world.contact.mesh.material; m.uniforms.uColor.value.set(1, 0, 0); m.uniforms.uOpacity.value = 6; });
  }
  const pick = [...new Map(V.map(v => [v.kind, v])).values()].slice(0, Number(opt('--n', 3)));
  console.error('pick', JSON.stringify(pick.map(v => v.kind)));
  for (const t of times) {
    await page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), t);
    for (const v of pick) {
      const c = Math.cos(v.rot), s = Math.sin(v.rot);       // local +x / +z in world
      const px = v.x + c * 0.5 + s * 0.1, pz = v.z - s * 0.5 + c * 0.1;   // person beside the flank
      await place(px, pz, v.x, v.z); await eye(v.x + c * 1.1 + s * 0.9, v.z - s * 1.1 + c * 0.9, v.x, v.z, 0.22); await place(px, pz, v.x, v.z);
      await shoot(`${t}h-${v.kind}-eye`);
      await page.evaluate(([x, z]) => { const { world, cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(x, world.groundAt(x, z) + 0.2, z); cam.radius = 2.6; cam.pitch = 1.0; cam.yaw = 0.7; }, [v.x, v.z]);
      await shoot(`${t}h-${v.kind}-top`);
    }
    await page.evaluate(([x, z]) => { const { world, cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(x, world.groundAt(x, z) + 0.3, z); cam.radius = 9; cam.pitch = 0.7; cam.yaw = 0.7; }, [V[0].x, V[0].z]);
    await shoot(`${t}h-yard-air`);
  }
  console.error('final census', JSON.stringify(await page.evaluate(() => window.__cb.census())));
} finally { await browser.close(); vite.kill(); }
