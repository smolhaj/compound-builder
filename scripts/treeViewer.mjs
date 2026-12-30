// Woodland tree sheets, fast: the real ForestRenderer and season shaders on a lawn, no game (a sheet takes seconds; scripts/treeSeasonShots.mjs shoots the game).
//   node scripts/treeViewer.mjs <outDir> [port=5997] [tag=after] [sheets=close,swap,far]
// close: rows = kinds (oak, oval, mesquite, palo verde), columns = early spring, leaf-out, late spring, fall drop, winter; swap / far: the same tree just inside and just outside a LOD switch.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = process.argv[3] || '5997', tag = process.argv[4] || 'after', sheets = (process.argv[5] || 'close,swap,far').split(',');
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', port, '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const R = { broad: 'appalachia', oval: 'mountain_west', mesquite: 'desert_southwest', paloverde: 'desert_southwest' }, K = Object.keys(R), DAYS = ['early', 'mid', 'late', 'drop', 'winter'];
const SHEETS = {
  close: [K.flatMap(kind => DAYS.map(day => ({ kind, region: R[kind], day, d: kind.length > 5 ? 3 : 5 }))), 5, 380, 330, 1],
  summer: [K.flatMap(kind => ['summer', 'turn'].map(day => ({ kind, region: R[kind], day, d: kind.length > 5 ? 3 : 5 }))), 4, 480, 400, 1],
  eye: [['early', 'winter'].flatMap(day => ['broad', 'oval'].map(kind => ({ kind, region: R[kind], day, d: 2.2, look: 1.05 }))), 2, 900, 640, 1],
  // from the air at the far version's distance: a crown must not be a clean ball
  above: [['broad', 'oval'].flatMap(kind => ['late', 'summer', 'turn', 'winter'].map(day => ({ kind, region: R[kind], day, d: 62, up: 50, fov: 7 }))), 4, 300, 240, 1.5],
  bloom: [['broad', 'oval'].flatMap(kind => ['late', 'summer'].map(day => ({ kind, region: R[kind], day, d: 4.2, look: 1 }))), 2, 900, 640, 1],
  // true pixel scale of the game at fov 45 and 800 px, enlarged 3 times: the pairs must match
  swap: [['broad', 'oval'].flatMap(kind => DAYS.flatMap(day => [21.5, 26].map(d => ({ kind, region: R[kind], day, d, up: 3, fov: 10.6 * 21.5 / d })))), 10, 128, 180, 1.5],
  far: [['broad', 'oval'].flatMap(kind => DAYS.flatMap(day => [55, 65].map(d => ({ kind, region: R[kind], day, d, up: 6, fov: 6.15 * 55 / d })))), 10, 72, 104, 2.5],
};
try {
  const page = await browser.newPage({ viewport: { width: 1960, height: 1400 } });
  page.setDefaultTimeout(200000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error' || /THREE/.test(m.text())) console.error('console:', m.text().slice(0, 900)); });
  await page.goto(`http://localhost:${port}/scripts/treeviewer.html`);
  await page.waitForFunction(() => window.__ready);
  for (const n of sheets) {
    const tris = await page.evaluate(a => window.__sheet(...a), SHEETS[n]);
    await page.locator('canvas').screenshot({ path: `${out}/${tag}-sheet-${n}.png` });
    console.log(`${out}/${tag}-sheet-${n}.png`, tris);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(), 200); }
