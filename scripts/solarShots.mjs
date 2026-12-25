/**
 * Solar pieces against the drawn noon sun, on places that front each side of the compass (solar150): the ground rack, the 20 kW farm, the garage and the lodge with roof panels.
 *   flock /tmp/cb.lock node scripts/solarShots.mjs --facing E,S --views aerial,eye,roof --out /tmp/claude-0/solar150/frames [--port 5871] [--rot 0] [--aged]
 * Every frame has north at the top of the picture (aerial) or looks north-west from the sunny side (eye, roof), so all four places should look alike.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5871)), out = resolve(opt('--out', '/tmp/claude-0/solar150/frames')), rot = Number(opt('--rot', 0)), aged = args.includes('--aged');
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(200000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
page.on('console', m => { if (/shader|WebGLProgram|ERROR:/i.test(m.text())) console.error('GL', m.text().slice(0, 600)); });
try {
  for (const facing of opt('--facing', 'E,S,W,N').split(',')) {
    const t0 = Date.now();
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&drive&region=mountain_west&nocreek&seed=16&lay=facing:${facing}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 200000 });
    await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); const s = store.getState(); window.__cb.qa.hideHud?.(true); s.setWeatherMode('clear'); s.setTimeOfDay(12); });
    const spots = await page.evaluate(({ rot, aged }) => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp, g = structuredClone(G.getState().game), got = [];
      const q = { E: 0, S: 1, W: 2, N: 3 }[g.site.layout?.facing ?? 'E'], ES = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]][q];   // east and south in the frame
      const at = (e, s) => [c.x + e * ES[0] + s * ES[2], c.z + e * ES[1] + s * ES[3]];
      for (const [kind, e, s] of [['solar_array', -3, 5], ['solar_farm', 0, 6], ['garage_solar', 4, 5], ['lodge_solar', 9, 6]]) {
        const [x, z] = at(e, s), sp = cb.tool.findSpot(kind, x, z, rot, kind === 'lodge_solar' ? 45 : 14);
        if (!sp) { got.push([kind, null]); continue; }
        g.structures.push({ id: 'q_' + kind, kind, x: sp[0], z: sp[1], rot, stage: 99, done: 0, supplied: true, finishedAt: aged ? g.clock.t - 365 * 25 : 0 });
        G.setState({ game: structuredClone(g) }); got.push([kind, sp]);
      }
      return { q, ES, got };
    }, { rot, aged });
    console.log(facing, JSON.stringify(spots), Math.round((Date.now() - t0) / 1000) + 's');
    for (let i = 0; i < 8; i++) await page.evaluate(() => window.__cb.qa.renderNow());
    for (const v of opt('--views', 'aerial,eye').split(',')) {
      const info = await page.evaluate(({ v, spots }) => {
        const { world, cam, ws } = window.__cb, { q, ES } = spots, P = Object.fromEntries(spots.got.filter(k => k[1])), all = Object.entries(P).filter(k => k[0] !== 'lodge_solar').map(k => k[1]);
        const off = (p, e, s) => [p[0] + e * ES[0] + s * ES[2], p[1] + e * ES[1] + s * ES[3]];
        const orbit = (p, R, pitch, dy) => { cam.target.set(p[0], world.groundAt(p[0], p[1]) + 0.25, p[1]); cam.radius = R; cam.pitch = pitch; cam.yaw = q * Math.PI / 2 + dy; };
        if (v === 'aerial') { const m = [0, 1].map(i => (Math.min(...all.map(p => p[i])) + Math.max(...all.map(p => p[i]))) / 2), span = Math.max(...[0, 1].map(i => Math.max(...all.map(p => p[i])) - Math.min(...all.map(p => p[i])))); orbit(m, span * 1.1 + 5, 0.9, 0); }
        const k = { eye: 'solar_array', farm: 'solar_farm', roof: 'garage_solar', lodge: 'lodge_solar' }[v];
        if (k && !P[k]) return 'none';
        if (k) { const f = off(P[k], 0.9, v === 'eye' ? 1.0 : 1.9); world.qaFigure(...f); if (v === 'eye') { const e = off(P[k], 1.7, 2.6), t = off(P[k], 0, 0); cam.placeEye(e[0], e[1], t[0], t[1], 0.28); } else orbit(P[k], v === 'lodge' ? 6.5 : 5, v === 'lodge' ? 1.05 : 0.42, 0.5); }
        const d = ws.sunDirection; return { sun: [d.x, d.y, d.z].map(n => +n.toFixed(2)) };
      }, { v, spots });
      if (info === 'none') { console.log(facing, v, 'none'); continue; }
      await page.evaluate(() => window.__cb.qa.renderFull('high')); await page.waitForTimeout(200);
      await page.screenshot({ path: `${out}/${facing}${rot ? 'r' + rot : ''}-${v}.png` });
      console.log(facing, v, JSON.stringify(info), Math.round((Date.now() - t0) / 1000) + 's');
    }
  }
} catch (e) { console.error('ERR', e.message.slice(0, 400)); } finally { await browser.close(); vite.kill(); }
process.exit(0);
