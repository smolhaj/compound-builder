/** Prints the road structures (kind, x, z, length) of each scene in a siting scenes file: find lots whose drive has a bridge. flock /tmp/cb.lock node scripts/sitingStructureProbe.mjs --scenes scenes.json [--port 5751] */
/**
 * Siting gallery: boot a lot, lay the real starter proposal ("Place all", finished look) with the old rule or the scored rule, and shoot an aerial and an eye-level frame.
 *   flock /tmp/cb.lock node scripts/sitingShots.mjs --scenes scenes.json --out /tmp/siting [--port 5733]
 * scenes.json: [{ "name": "mw-gorge-1", "query": "seed=7&region=mountain_west&lot=gorge&lotseed=6&relief=8&acres=40&elev=1800", "modes": ["legacy","scored"] }]
 * Software GL: frames are drawn at Medium through qa.renderFull (the game itself steps down to Low on software GL).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5741)), outDir = resolve(opt('--out', '/tmp/siting'));
const scenes = JSON.parse(readFileSync(opt('--scenes', 'scenes.json'), 'utf8'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--num-raster-threads=1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const info = [];
try {
  for (const sc of scenes) for (const mode of sc.modes ?? ['scored']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message.slice(0, 300)));
    await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&firsthour&${sc.query}`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 1200000 });
    const res = await page.evaluate(async () => {
      const cb = window.__cb, { roadPlanOf } = await import('/src/sim/roadState.ts');
      const p = cb.world.parcel; return [p.creek.halfWidth, p.creekHome, roadPlanOf(cb.game.getState().game).structures.map(q => [q.kind, +q.x.toFixed(1), +q.z.toFixed(1), +(q.s1-q.s0).toFixed(1)])];
    });
    console.log(sc.name, JSON.stringify(res));
    await page.close();
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
