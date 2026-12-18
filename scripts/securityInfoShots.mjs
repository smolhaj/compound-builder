/**
 * Security and information depth: the Board radio page with the "What we know" section (net discipline, source record, road sweep, signals), 1280x800.
 *   node scripts/securityInfoShots.mjs [--port 5263] [--out shots/securityinfo]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5263));
const outDir = resolve(opt('--out', 'shots/securityinfo'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.evaluate(() => {
    const cb = window.__cb; cb.store.getState().setQuality('low'); cb.game.getState().setSpeed(0);
    const g = cb.game.getState().game;
    g.disaster.kind = 'lawless'; g.disaster.phase = 'survival'; g.disaster.hitAt = g.clock.t - 10; g.disaster.tracks.law = 0.2;
    g.stock.ham_rig = 1; g.utilities.grid = true; g.disaster.tracks.grid = 1; for (const p of g.people) p.skills.radio = 6;
    g.radio = { warnedUntil: -1, bonus: 0, truths: 3, rumors: 1, net: 'brief', ledger: { none: { ok: 1, bad: 3 }, ham: { ok: 4, bad: 0 } },
      heard: [{ id: 'h1', day: 3, text: 'Over the fence: raiders burned out a place near here last night.', kind: 'raiders', truth: false, status: 'false' }, { id: 'h2', day: 5, text: 'On the 40-meter net: crews are working on power.', kind: 'service', truth: true, status: 'open' }] };
    g.security = { signal: 'bell' };
    cb.game.setState({ game: { ...g } });
  });
  const frames = async (n) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
  await frames(3);
  await page.getByRole('button', { name: /^Board/ }).first().click();
  await frames(2);
  const chip = page.getByTestId('page-chip-radio');
  if (await chip.count()) await chip.click();
  await frames(3);
  await page.screenshot({ path: `${outDir}/desk-radio.png` });
  console.log('shot');
} finally { await browser.close(); vite.kill(); }
