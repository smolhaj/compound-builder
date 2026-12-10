/**
 * Room kits by use and building age frames (docs/buildkit/room-kits.md): each kit in cutaway, the same houses new vs ten years old,
 * day and night, a person for scale. Frames stay out of the repo.
 *   flock /tmp/cb.lock timeout 1500 node scripts/roomSageShots.mjs --out /tmp/claude-0/roomsage [--port 5994] [--only kits,age] [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5994)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/roomsage'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const parts = (opt('--only', 'kits,mix,pair,age')).split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tag = `${W}x${H}`;
const settle = async page => { for (let i = 0; i < 2; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(100); };
// the aging layer runs on frame time (every half second): a few real frames let it catch up after the state changes
const warm = async page => { for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(250); } };
const KITS = ['kitchen', 'bunks', 'shop', 'clinic', 'armory', 'school'];
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull);
  await page.evaluate(([q, KITS, age]) => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
    const c = cb.world.camp, g = structuredClone(G.getState().game);
    g.clock.t = 3700;
    const s = (id, kind, dx, dz, o = {}) => ({ id, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 3700, ...o });
    const list = [];
    // six lodges (big enough for every kit), one kit each
    KITS.forEach((k, i) => list.push(s('k' + i, 'lodge', (i % 3) * 6 - 6, Math.floor(i / 3) * 7 - 14, { furnish: [k] })));
    // the same houses new and ten years old
    list.push(s('n1', 'cottage', -8, 4), s('o1', 'cottage', -3, 4, { finishedAt: 50 }));
    list.push(s('n2', 'farmhouse', 4, 4), s('o2', 'farmhouse', 10, 4, { finishedAt: 50 }));
    list.push(s('n3', 'barn', -8, 11), s('o3', 'barn', -1, 11, { finishedAt: 50 }));
    list.push(s('m1', 'guest_house', 6, 11, { finishedAt: 1200 }));
    // two kits in one house, so each is told from the next; and one cottage that is aged between two frames
    list.push(s('mx0', 'lodge', 12, -14, { furnish: ['kitchen', 'bunks'] }), s('mx1', 'lodge', 18, -14, { furnish: ['clinic', 'school'] }), s('mx2', 'lodge', 12, -7, { furnish: ['shop', 'armory'] }));
    list.push(s('pr', 'cottage', -8, 20));
    g.structures = list;
    g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
    G.setState({ game: g });
    window.__c = { x: c.x, z: c.z };
  }, [q, KITS]);
  await settle(page);
  const shot = async (name, o) => {
    if (existsSync(`${outDir}/${name}-${tag}.png`) && !args.includes('--redo')) return;
    await page.evaluate(([o]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      s.setTimeOfDay(o.hour); s.setBuildingView(o.view ?? 'full'); s.setWeatherMode('clear');
      cam.target.set(c.x + o.x, world.groundAt(c.x + o.x, c.z + o.z) + (o.ty ?? 0.35), c.z + o.z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
    }, [o]);
    await warm(page); await settle(page);
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  const person = async (name, hour, px, pz, yaw = 0.35) => {
    if (existsSync(`${outDir}/${name}-${tag}.png`) && !args.includes('--redo')) return;
    const ok = await page.evaluate(([hour, px, pz, yaw]) => {
      const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
      const ag = [...world.family._agents.values()][0]; if (!ag) return false;
      ag.x = c.x + px; ag.z = c.z + pz; if (ag.rot !== undefined) ag.rot = Math.PI;
      s.setTimeOfDay(hour); s.setBuildingView('full'); s.setWeatherMode('clear');
      cam.target.set(ag.x, world.groundAt(ag.x, ag.z) + 0.2, ag.z); cam.radius = 2.4; cam.pitch = 0.12; cam.yaw = yaw; return true;
    }, [hour, px, pz, yaw]);
    if (!ok) { console.error('no walker for', name); return; }
    await settle(page);
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
  };
  if (parts.includes('kits')) {
    for (const [i, k] of KITS.entries()) await shot(`kit-${k}-cutaway-high`, { hour: 12, view: 'cutaway', x: (i % 3) * 6 - 6, z: Math.floor(i / 3) * 7 - 14, r: 4.2, pitch: 1.0, yaw: 0.2 });
    await shot('kit-kitchen-cutaway-low', { hour: 12, view: 'cutaway', x: -6, z: -14, r: 2.8, pitch: 0.55, yaw: 0.5 });
    await shot('kit-clinic-xray', { hour: 12, view: 'xray', x: -6, z: -7, r: 4.2, pitch: 0.9, yaw: 0.3 });
    await shot('kit-school-night-cutaway', { hour: 21.5, view: 'cutaway', x: 6, z: -7, r: 4.2, pitch: 0.9, yaw: 0.3 });
    await shot('kit-bunks-night-cutaway', { hour: 21.5, view: 'cutaway', x: 0, z: -14, r: 4.2, pitch: 0.9, yaw: 0.3 });
  }
  if (parts.includes('mix')) {
    // a kitchen in one house and a bunk room in the next, in one frame
    await shot('mix-kitchen-next-to-bunks', { hour: 12, view: 'cutaway', x: -3, z: -14, r: 8.5, pitch: 1.0, yaw: 0.1 });
    for (const [id, x, z] of [['kitchen-bunks', 12, -14], ['clinic-school', 18, -14], ['shop-armory', 12, -7]]) {
      await shot(`mix-${id}-cutaway-high`, { hour: 12, view: 'cutaway', x, z, r: 4.2, pitch: 1.0, yaw: 0.2 });
      await shot(`mix-${id}-cutaway-low`, { hour: 12, view: 'cutaway', x, z, r: 2.8, pitch: 0.5, yaw: 0.5 });
    }
    await shot('mix-kitchen-bunks-night', { hour: 21.5, view: 'cutaway', x: 12, z: -14, r: 4.2, pitch: 0.9, yaw: 0.3 });
  }
  if (parts.includes('pair')) {
    const setBuilt = f => page.evaluate(f => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.structures.find(x => x.id === 'pr').finishedAt = f; G.setState({ game: g }); }, f);
    const view = { x: -8, z: 20, r: 4.5, pitch: 0.16, yaw: 0.35 };
    await setBuilt(3700);
    await shot('pair-before-new-eye', { hour: 12, ...view });
    await shot('pair-before-new-above', { hour: 12, x: -8, z: 20, r: 9, pitch: 0.85, yaw: 0.35 });
    await shot('pair-before-new-roof', { hour: 12, x: -8, z: 20, r: 3.4, pitch: 0.75, yaw: 0.3, ty: 0.4 });
    await shot('pair-before-new-porch', { hour: 12, x: -8, z: 21, r: 2.4, pitch: 0.12, yaw: 0.15, ty: 0.3 });
    await setBuilt(50);
    await shot('pair-after-ten-years-eye', { hour: 12, ...view });
    await shot('pair-after-ten-years-above', { hour: 12, x: -8, z: 20, r: 9, pitch: 0.85, yaw: 0.35 });
    await shot('pair-after-ten-years-roof', { hour: 12, x: -8, z: 20, r: 3.4, pitch: 0.75, yaw: 0.3, ty: 0.4 });
    await shot('pair-after-ten-years-porch', { hour: 12, x: -8, z: 21, r: 2.4, pitch: 0.12, yaw: 0.15, ty: 0.3 });
    await shot('pair-after-ten-years-night', { hour: 21.5, ...view });
    await setBuilt(3700);
  }
  if (parts.includes('age')) {
    await shot('age-day-cottages-close', { hour: 12, x: -5.5, z: 4, r: 5.5, pitch: 0.18, yaw: 0.2 });
    await shot('age-day-cottages-eave', { hour: 12, x: -5.5, z: 4.6, r: 3.2, pitch: 0.3, yaw: 0.7, ty: 0.3 });
    await shot('age-day-farmhouses-close', { hour: 12, x: 7, z: 4, r: 7.5, pitch: 0.2, yaw: 0.1 });
    await shot('age-day-barns', { hour: 12, x: -4.5, z: 11, r: 9, pitch: 0.22, yaw: 0.3 });
    await shot('age-day-roof-close', { hour: 12, x: -3, z: 4, r: 3.4, pitch: 0.75, yaw: 0.3, ty: 0.4 });
    await shot('age-day-above', { hour: 12, x: 1, z: 6, r: 26, pitch: 0.85, yaw: 0.1 });
    await shot('age-night-row', { hour: 21.5, x: 1, z: 4, r: 14, pitch: 0.2, yaw: 0 });
    await person('age-day-person-old-cottage', 12, -3, 5.6);
    await person('age-day-person-new-cottage', 12, -8, 5.6);
  }
  await page.close();
} finally { await browser.close(); vite.kill(); }
