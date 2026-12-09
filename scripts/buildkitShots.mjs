/**
 * Building and base design frames (docs/buildkit/buildkit-pass.md): finishes on houses and outbuildings (eye level and above, day and night, a person for scale),
 * a furnished house in cutaway and x-ray, and the Blueprint overlay on the fortified showcase.
 *   flock /tmp/cb.lock timeout 1500 node scripts/buildkitShots.mjs --out /tmp/claude-0/buildkit [--port 5993] [--only looks,rooms,fort] [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5993)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/buildkit'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const parts = (opt('--only', 'looks,rooms,fort')).split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tag = `${W}x${H}`;
const settle = async page => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(200); };
try {
  if (parts.includes('looks') || parts.includes('rooms')) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull);
    // a row of houses and outbuildings, each in its own finish, facing the camera; the farmhouse (furnished) stands apart
    await page.evaluate(([q]) => {
      const cb = window.__cb, G = cb.game; G.getState().setSpeed(0); cb.store.getState().setQuality(q);
      const c = cb.world.camp, g = structuredClone(G.getState().game);
      const s = (id, kind, dx, dz, finish, furnish) => ({ id, kind, x: c.x + dx, z: c.z + dz, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0, ...(finish ? { finish } : {}), ...(furnish ? { furnish } : {}) });
      g.structures = [
        s('c0', 'cottage', -9, -9),
        s('c1', 'cottage', -5, -9, { wall: 'board_batten', roof: 'standing_seam' }),
        s('c2', 'cottage', -1, -9, { wall: 'painted_lap', roof: 'asphalt' }),
        s('c3', 'cottage', 3, -9, { wall: 'log', roof: 'shake' }),
        s('c4', 'cottage', 7, -9, { wall: 'stone', roof: 'standing_seam' }),
        s('c5', 'cottage', 11, -9, { wall: 'stucco', roof: 'sod' }),
        s('c6', 'cottage', 15, -9, { wall: 'shake', roof: 'shake' }),
        s('b1', 'barn', -4, 2, { wall: 'board_batten', roof: 'sod' }),
        s('o1', 'outhouse', 4, 4, { wall: 'log', roof: 'shake' }),
        s('k1', 'chicken_coop', 7, 4, { wall: 'lap', roof: 'asphalt' }),
        s('f1', 'farmhouse', 14, 4, { wall: 'stucco', roof: 'asphalt' }, ['dining', 'bedroom', 'sitting', 'workroom']),
      ];
      g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.speed = 0;
      G.setState({ game: g });
      window.__c = { x: c.x, z: c.z };
    }, [q]);
    await settle(page);
    const shot = async (name, o) => {
      await page.evaluate(([o]) => {
        const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
        s.setTimeOfDay(o.hour); s.setBuildingView(o.view ?? 'full'); s.setWeatherMode('clear');
        cam.target.set(c.x + o.x, world.groundAt(c.x + o.x, c.z + o.z) + (o.ty ?? 0.35), c.z + o.z); cam.radius = o.r; cam.pitch = o.pitch; cam.yaw = o.yaw;
      }, [o]);
      await settle(page); await settle(page);
      await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
    };
    if (parts.includes('looks')) {
      // a person at the front of the log cottage for scale
      const person = async (name, hour, px, pz) => {
        const ok = await page.evaluate(([hour, px, pz]) => {
          const { world, cam, store } = window.__cb, s = store.getState(), c = window.__c;
          const ag = [...world.family._agents.values()][0]; if (!ag) return false;
          ag.x = c.x + px; ag.z = c.z + pz; if (ag.rot !== undefined) ag.rot = Math.PI;
          s.setTimeOfDay(hour); s.setBuildingView('full'); s.setWeatherMode('clear');
          cam.target.set(ag.x, world.groundAt(ag.x, ag.z) + 0.2, ag.z); cam.radius = 2.4; cam.pitch = 0.12; cam.yaw = 0.35; return true;
        }, [hour, px, pz]);
        if (!ok) { console.error('no walker for', name); return; }
        await settle(page); await settle(page);
        await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name);
      };
      await shot('looks-day-row-eye', { hour: 12, x: 3, z: -9, r: 20, pitch: 0.16, yaw: 0 });
      await shot('looks-day-row-above', { hour: 12, x: 3, z: -4, r: 24, pitch: 0.75, yaw: 0.1 });
      await shot('looks-day-sheds', { hour: 12, x: 4, z: 3, r: 9, pitch: 0.2, yaw: 0.3 });
      await shot('looks-day-farmhouse', { hour: 12, x: 14, z: 4, r: 7, pitch: 0.2, yaw: 0.5 });
      await person('looks-day-person-log', 12, 3, -7.4);
      await person('looks-day-person-stone', 12, 7, -7.4);
      await shot('looks-night-row', { hour: 21.5, x: 3, z: -9, r: 20, pitch: 0.2, yaw: 0 });
      await shot('looks-night-farmhouse', { hour: 21.5, x: 14, z: 4, r: 7, pitch: 0.2, yaw: 0.5 });
    }
    if (parts.includes('rooms')) {
      await shot('rooms-day-cutaway-high', { hour: 12, view: 'cutaway', x: 14, z: 4, r: 4.5, pitch: 0.95, yaw: 0.3 });
      await shot('rooms-day-cutaway-low', { hour: 12, view: 'cutaway', x: 14, z: 4, r: 3.2, pitch: 0.5, yaw: 0.4 });
      await shot('rooms-day-xray', { hour: 12, view: 'xray', x: 14, z: 4, r: 4, pitch: 0.7, yaw: 0.5 });
      await shot('rooms-night-cutaway', { hour: 21.5, view: 'cutaway', x: 14, z: 4, r: 4, pitch: 0.8, yaw: 0.3 });
    }
    await page.close();
  }
  if (parts.includes('fort')) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain&rings=2&wall=stone&layout=shelf`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__showcase, null, { timeout: 900000 });
    await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('low'); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer');
      const g = structuredClone(game.getState().game); g.stock.gate_intercom = 1; g.stock.gate_motor = 1; g.stock.sally_gate = 1; for (const r of g.perimeter) if (r.kind === 'stone_wall') r.razor = true; g.gate.vet = 'both'; game.setState({ game: g }); });
    for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }
    const info = await page.evaluate(() => { const w = window.__cb.world, f = w.parcel.lot.fall; return { camp: [w.camp.x, w.camp.z], up: Math.atan2(Math.cos(f), Math.sin(f)) }; });
    const orbit = (r, pitch, yaw, hour) => page.evaluate(([r, pitch, yaw, c, hour]) => { const { world, cam, store } = window.__cb; store.getState().setTimeOfDay(hour); cam.target.set(c[0], world.groundAt(c[0], c[1]) + 0.8, c[1]); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [r, pitch, yaw, info.camp, hour]);
    const fshot = async name => { await settle(page); await settle(page); await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); console.error('shot', name); };
    await page.evaluate(() => window.__cb.store.getState().setBlueprint(false));
    await orbit(40, 0.55, info.up + 0.3, 10); await fshot('fort-day-aerial-plain');
    await page.evaluate(() => window.__cb.store.getState().setBlueprint(true)); await page.waitForTimeout(900);
    await orbit(40, 0.55, info.up + 0.3, 10); await fshot('fort-day-aerial-blueprint');
    await orbit(22, 0.9, info.up + 0.3, 10); await fshot('fort-day-top-blueprint');
    await page.evaluate(() => window.__cb.store.getState().setBlueprint(false));
    await orbit(14, 0.14, info.up + 0.5, 10); await fshot('fort-day-eye');
    await orbit(40, 0.55, info.up + 0.3, 22); await fshot('fort-night-aerial');
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
