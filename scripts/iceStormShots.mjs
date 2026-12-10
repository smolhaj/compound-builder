/**
 * The ice storm warning day on the Land page (docs/depth/ice_storm.md): cards, gauge, then after a few answers. Frames go to --out (never committed).
 *   node scripts/iceStormShots.mjs [--port 5981] [--out /tmp/claude-0/icestorm]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), kind = opt('--kind', 'mega_quake'), outDir = resolve(opt('--out', '/tmp/claude-0/icestorm'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error(`vite exited ${c}`))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(async () => {
    const G = window.__cb.game;
    const { dayIndex } = await import('/src/sim/state.ts');
    const g = structuredClone(G.getState().game);
    g.money = 6000; g.stock.goat = 6; g.stock.fuel = 1; g.stock.firewood = 2;
    for (const [i, k] of ['timber_cabin', 'generator_shed', 'barn'].entries()) g.structures.push({ id: 'p' + i, kind: k, x: g.site.home.x0 + 4 + i * 5, z: g.site.home.z0 + 6, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 });
    const d = dayIndex(g.clock.t); g.weather = { active: { kind: 'ice_storm', at: d + 1, until: d + 3 }, last: -999 };
    G.setState({ game: g });
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/ice_canvas.png` });
  await page.getByText('Land', { exact: true }).first().click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${outDir}/ice_land_1.png` });
  for (const t of ['Cut and stack', 'Everyone in the one room', 'Shut the main', 'Fuel for the essentials', 'Bed them down']) {
    const b = page.getByText(t).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(300); }
  }
  await page.screenshot({ path: `${outDir}/ice_land_2.png` });
  console.log('done');
} finally { await browser.close(); vite.kill(); }
