/**
 * The Water page in the real app at 1280x800 (depth-food): the Utilities drawer, Water chip, in several states.
 *   node scripts/waterPageShots.mjs [--port 5981] [--out /tmp/claude-0/water]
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
const port = Number(opt('--port', 5981));
const outDir = resolve(opt('--out', '/tmp/claude-0/water'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(300000);
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
  await page.waitForFunction(() => window.__cb?.game && window.__cb?.qa, null, { timeout: 300000 });
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  const open = async () => {
    await page.getByRole('button', { name: /^Utilities/ }).first().click().catch(() => undefined);
    await page.getByRole('button', { name: /^Water/ }).first().click().catch(() => undefined);
    await page.waitForTimeout(600);
  };
  const shot = async name => { await page.screenshot({ path: `${outDir}/${name}.png` }); console.log('shot', name); };
  await open(); await shot('01-default');
  const setup = (patch) => page.evaluate(p => { window.__cb.game.getState().money(d => { d.utilities.hauling = true; d.utilities.haulFar = !!p.far; if (p.fuel != null) d.stock.fuel = p.fuel; if (p.bleach != null) d.stock.water_bleach = p.bleach; if (p.wood != null) d.stock.firewood = p.wood; if (p.method) { d.waterCare = d.waterCare ?? {}; d.waterCare.method = p.method; } return null; }); }, patch);
  await setup({ far: true, wood: 3 }); await page.waitForTimeout(500); await shot('02-creek-fuel');
  await setup({ far: true, wood: 0, bleach: 40, method: 'bleach' }); await page.waitForTimeout(500); await shot('03-bleach-nofuel');
  await setup({ far: true, wood: 0, bleach: 0 }); await page.waitForTimeout(500); await shot('04-nothing');
  await page.getByRole('button', { name: /^Boil/ }).first().click().catch(() => undefined); await page.waitForTimeout(400); await shot('05-clicked-boil');
  await setup({ far: true, wood: 3, method: 'boil' }); await page.evaluate(() => window.__cb.game.getState().setSpeed(4)); await page.waitForTimeout(6000); await page.evaluate(() => window.__cb.game.getState().setSpeed(0)); await page.waitForTimeout(500); await shot('06-after-days');
  console.log('errors', JSON.stringify(errs.slice(0, 8)));
} finally { await browser.close(); vite.kill(); }
