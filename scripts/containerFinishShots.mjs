/**
 * Container house finishes (sim/finishes.ts): a row of container houses in each paint, boards and roof look; eye level with a person, above, behind, night.
 *   flock /tmp/cb.lock timeout 900 node scripts/containerFinishShots.mjs --out /tmp/claude-0/finish17 [--port 5994] [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5994)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/finish17')), W = Number(opt('--w', 1280)), H = Number(opt('--h', 800)), tag = `${W}x${H}`;
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const settle = async page => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull);
  await page.evaluate(([q]) => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
    const c = cb.world.camp, g = structuredClone(G.getState().game);
    const s = (id, dx, dz, finish) => ({ id, kind: 'container_house', x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0, ...(finish ? { finish } : {}) });
    g.structures = [
      s('a0', -8, 0), s('a1', -4, 0, { wall: 'steel_rust' }), s('a2', 0, 0, { wall: 'steel_forest', roof: 'standing_seam' }), s('a3', 4, 0, { wall: 'steel_navy', roof: 'sod' }), s('a4', 8, 0, { wall: 'steel_grey', roof: 'asphalt' }), s('a5', 12, 0, { wall: 'board_batten', roof: 'sod' }),
    ];
    g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
    G.setState({ game: g }); window.__c = { x: c.x, z: c.z };
  }, [q]);
  await settle(page);
  const shot = async (name, o) => {
    await page.evaluate(([o]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      s.setTimeOfDay(o.hour); s.setBuildingView('full'); s.setWeatherMode('clear');
      cam.target.set(c.x + o.x, world.groundAt(c.x + o.x, c.z + o.z) + (o.ty ?? 0.3), c.z + o.z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
    }, [o]);
    await settle(page); await settle(page);
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  const person = async (name, hour, px, pz, yaw) => {
    const ok = await page.evaluate(([hour, px, pz, yaw]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      const ag = [...world.family._agents.values()][0]; if (!ag) return false;
      ag.x = c.x + px; ag.z = c.z + pz; if (ag.rot !== undefined) ag.rot = Math.PI;
      s.setTimeOfDay(hour); s.setBuildingView('full'); s.setWeatherMode('clear');
      cam.target.set(ag.x, world.groundAt(ag.x, ag.z) + 0.25, ag.z); cam.radius = 2.6; cam.pitch = 0.12; cam.yaw = yaw; return true;
    }, [hour, px, pz, yaw]);
    if (!ok) { console.error('no walker for', name); return; }
    await settle(page); await settle(page);
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  const only = new Set((opt('--only', '')).split(',').filter(Boolean)), want = n => !only.size || only.has(n);
  const S = [
    ['row-eye', () => shot('cf-day-row-eye', { hour: 12, x: 2, z: 0, r: 11, pitch: 0.14, yaw: 0.1 })],
    ['row-behind', () => shot('cf-day-row-behind', { hour: 12, x: 2, z: 0, r: 12, pitch: 0.35, yaw: Math.PI - 0.15 })],
    ['rust', () => shot('cf-day-rust-close', { hour: 12, x: -4, z: 0, r: 3.6, pitch: 0.3, yaw: 0.7 })],
    ['forest', () => shot('cf-day-forest-close', { hour: 12, x: 0, z: 0, r: 3.6, pitch: 0.3, yaw: -0.7 })],
    ['navy', () => shot('cf-day-navy-sod-above', { hour: 12, x: 4, z: 0, r: 3.6, pitch: 0.95, yaw: 0.6 })],
    ['grey', () => shot('cf-day-grey-asphalt-above', { hour: 12, x: 8, z: 0, r: 3.6, pitch: 0.95, yaw: 0.6 })],
    ['batten', () => shot('cf-day-batten-close', { hour: 12, x: 12, z: 0, r: 3.6, pitch: 0.3, yaw: 0.7 })],
    ['plain', () => shot('cf-day-plain-close', { hour: 12, x: -8, z: 0, r: 3.6, pitch: 0.3, yaw: 0.7 })],
    ['p1', () => person('cf-day-person-navy', 12, 4, 1.7, 0.4)],
    ['p2', () => person('cf-day-person-batten', 12, 12, 1.7, 0.4)],
    ['night', () => shot('cf-night-row', { hour: 21.5, x: 2, z: 0, r: 12, pitch: 0.2, yaw: 0.1 })],
  ];
  for (const [n, f] of S) if (want(n)) await f();
} finally { await browser.close(); vite.kill(); }
