/**
 * The New Game wizard's family step with the outlook row (sim/archetype.ts): Neither, Prepper, Dreamer.
 *   node scripts/archetypeShots.mjs --out shots/archetype [--port 5312] [--seed 7]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5312)), outDir = resolve(opt('--out', 'shots/archetype')), seed = opt('--seed', '7');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(900000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const snap = async n => { const f = `${outDir}/${n}.png`; await page.screenshot({ path: f }); console.log(f); };
try {
  await page.goto(`http://localhost:${port}/?lowrender&new&seed=${seed}`, { waitUntil: 'commit', timeout: 900000 });
  await page.waitForFunction(() => window.__cb, null, { timeout: 900000 });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.waitForTimeout(800);
  await snap('01-neither-top');
  await page.getByTestId('setup-outlook').scrollIntoViewIfNeeded();
  await snap('02-neither-outlook');
  for (const [i, name] of ['Prepper', 'Dreamer'].entries()) {
    await page.getByTestId('setup-outlook').getByRole('button', { name, exact: true }).click();
    await page.waitForTimeout(400);
    await page.getByTestId('setup-outlook').scrollIntoViewIfNeeded();
    await snap(`0${3 + i * 2}-${name.toLowerCase()}-outlook`);
    await page.getByText('Where the money came from').scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: /sources/ }).click().catch(() => {});
    await page.waitForTimeout(300);
    await snap(`0${4 + i * 2}-${name.toLowerCase()}-money`);
    await page.getByRole('button', { name: /sources/ }).click().catch(() => {});
  }
  // start a game as a prepper and read the state
  await page.getByTestId('setup-outlook').getByRole('button', { name: 'Prepper', exact: true }).click();
  await page.getByRole('button', { name: /Buy it and start/ }).click();
  await page.waitForTimeout(1500);
  const a = await page.evaluate(() => { const s = window.__cb?.state?.() ?? null; return s ? s.archetype : 'no state hook'; });
  console.log('archetype on state:', JSON.stringify(a));
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
