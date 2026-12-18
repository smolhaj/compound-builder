/**
 * Small-home room kit plans (docs/buildkit/room-kits.md section 4): every small home bare and with every kit installed, cutaway from above and
 * low, day and night, a person for scale. Frames stay out of the repo.
 *   flock /tmp/cb.lock timeout 1500 node scripts/smallKitShots.mjs --out /tmp/claude-0/kits19/before [--port 5996] [--only grid,close,eye,night] [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5996)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/kits19/shots'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const parts = (opt('--only', 'grid,close,eye,night')).split(','), mode = opt('--mode', 'kits');   // kits: every kit installed; bare: no kit
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tag = `${W}x${H}`;
const settle = async page => { for (let i = 0; i < 1; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(100); };
const HOMES = ['cottage', 'guest_house', 'stone_house', 'timber_cabin', 'moms_house', 'stilted_house', 'container_house', 'modular_home', 'travel_trailer', 'rv_camper'];
const ALL = ['dining', 'bedroom', 'sitting', 'workroom', 'kitchen', 'bunks', 'shop', 'clinic', 'armory', 'school'];
const only = opt('--homes', '').split(',').filter(Boolean), want = k => !only.length || only.includes(k);
const pos = i => [(i % 5) * 5 - 10, Math.floor(i / 5) * 9 - 12];
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull);
  await page.evaluate(([q, HOMES, ALL, pos, mode]) => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
    const c = cb.world.camp, g = structuredClone(G.getState().game);
    g.clock.t = 3700;
    const P = new Function('return ' + pos)();
    const list = [];
    HOMES.forEach((k, i) => { const [dx, dz] = P(i); list.push({ id: 'h' + i, kind: k, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 3700, ...(mode === 'kits' ? { furnish: ALL } : {}) }); });
        g.structures = list;
    g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
    G.setState({ game: g });
    window.__c = { x: c.x, z: c.z };
  }, [q, HOMES, ALL, pos.toString(), mode]);
  await settle(page);
  const shot = async (name, o) => {
    await page.evaluate(([o]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      s.setTimeOfDay(o.hour); s.setBuildingView(o.view ?? 'cutaway'); s.setWeatherMode('clear');
      cam.target.set(c.x + o.x, world.groundAt(c.x + o.x, c.z + o.z) + (o.ty ?? 0.2), c.z + o.z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
    }, [o]);
    await settle(page); await settle(page);
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  const person = async (name, hour, i, dx, dz, yaw = 0.35) => {
    const [hx, hz] = pos(i);
    const ok = await page.evaluate(([hour, px, pz, yaw]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      const ag = [...world.family._agents.values()][0]; if (!ag) return false;
      ag.x = c.x + px; ag.z = c.z + pz;
      s.setTimeOfDay(hour); s.setBuildingView('cutaway'); s.setWeatherMode('clear');
      cam.target.set(ag.x, world.groundAt(ag.x, ag.z) + 0.2, ag.z); cam.radius = 1.8; cam.pitch = 0.5; cam.yaw = yaw; return true;
    }, [hour, hx + dx, hz + dz, yaw]);
    if (!ok) { console.error('no walker for', name); return; }
    await settle(page); await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  if (parts.includes('grid') && !only.length) {
    await shot(`grid-${mode}-row1`, { hour: 12, x: 0, z: -12, r: 9, pitch: 1.35, yaw: 0 });
    await shot(`grid-${mode}-row2`, { hour: 12, x: 0, z: -3, r: 9, pitch: 1.35, yaw: 0 });
  }
  if (parts.includes('close')) {
    for (const [i, k] of HOMES.entries()) { if (!want(k)) continue; const [x, z] = pos(i); await shot(`close-${mode}-${k}`, { hour: 12, x, z, r: 3.0, pitch: 1.0, yaw: 0.25 }); }
  }
  if (parts.includes('eye')) {
    for (const [i, k] of HOMES.entries()) { if (!want(k)) continue; const [x, z] = pos(i); await shot(`eye-${mode}-${k}`, { hour: 12, x, z, r: 2.2, pitch: 0.45, yaw: 0.6 }); }
    if (want('cottage')) await person(`person-${mode}-cottage`, 12, 0, 0.0, 0.1);
    if (want('guest_house')) await person(`person-${mode}-guest_house`, 12, 1, 0.0, 0.1);
    if (want('timber_cabin')) await person(`person-${mode}-timber_cabin`, 12, 3, 0.0, 0.1);
  }
  if (parts.includes('night')) {
    for (const i of [0, 1, 2, 3]) { if (!want(HOMES[i])) continue; const [x, z] = pos(i); await shot(`night-${mode}-${HOMES[i]}`, { hour: 21.5, x, z, r: 3.0, pitch: 0.9, yaw: 0.3 }); }
  }
  await page.close();
} finally { await browser.close(); vite.kill(); }
