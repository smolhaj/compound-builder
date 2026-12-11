// Practice runs: the Projects card (gaps, results), the "owned, nobody trained" line and the shop line.
//   flock /tmp/cb.lock node scripts/drillsShots.mjs <outDir> [port=5951]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5951);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(() => window.__cb.store.getState().setQuality('low'));
  const frames = () => page.evaluate(() => window.__cb.qa.renderNow());
  await frames();
  await page.evaluate(async () => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
    const g = structuredClone(G.getState().game);
    g.stock.generator = 1; g.stock.fuel = 0; g.stock.ham_rig = 1; g.stock.ifak = 2; g.stock.bugout_bag = 1; g.stock.water_jugs = 2;
    for (const p of g.people) { p.skills.mechanic = 0; p.skills.radio = 0; p.skills.medic = 0; }
    G.setState({ game: g });
    G.getState().advance(0.02);
  });
  await frames();
  const shot = async name => { await frames(); await page.screenshot({ path: `${out}/${name}.png` }); };
  await shot('01-hud-untrained-line');
  await page.getByRole('button', { name: /Projects/ }).first().click().catch(() => {});
  await frames();
  await page.getByText('Practice runs').first().click().catch(() => {});
  await frames(); await shot('02-card-open');
  for (const label of ['Water-out day', 'Power-out night', 'Bug-out bag check']) {
    await page.locator('[data-testid="drills-card"] div', { hasText: label }).getByRole('button', { name: 'Run it' }).first().click().catch(e => console.error('run', label, e.message));
    await frames();
  }
  await page.evaluate(() => document.querySelector('[data-testid="drills-card"]')?.scrollIntoView({ block: 'start' }));
  await shot('03-after-runs');
  await page.keyboard.press('m').catch(() => {});
  await frames(); await shot('04-shop');
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
