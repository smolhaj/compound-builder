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
  for (const [w, h] of [[1280, 800], [1512, 860]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message));
    await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.7`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
    await page.evaluate(() => window.__cb.store.getState().setQuality('low'));
    const frames = () => page.evaluate(() => window.__cb.qa.renderNow());
    const shot = async name => { await frames(); await page.screenshot({ path: `${out}/${w}-${name}.png` }); };
    // early: goods owned, nobody trained, no roof, day 0: nothing about drills shows
    await page.evaluate(() => {
      const G = window.__cb.game; G.getState().setSpeed(0);
      const g = structuredClone(G.getState().game);
      g.stock.generator = 1; g.stock.ham_rig = 1; g.stock.ifak = 2;
      for (const p of g.people) { p.skills.mechanic = 0; p.skills.radio = 0; p.skills.medic = 0; }
      G.setState({ game: g }); G.getState().advance(0.02);
    });
    await frames(); await shot('01-early-nothing');
    await page.getByRole('button', { name: /Projects/ }).first().click().catch(() => {}); await frames(); await shot('02-early-projects-nothing');
    await page.getByRole('button', { name: /Projects/ }).first().click().catch(() => {});
    // mid-game: a home, a well, a garden, a month of food, three weeks in
    await page.evaluate(async () => {
      const C = await import('/src/sim/construction.ts');
      const G = window.__cb.game;
      const g = structuredClone(G.getState().game);
      g.structures = [];
      for (const [k, x, y] of [['timber_cabin', -6, 0], ['well_hand', 6, 4], ['garden', 6, -6]]) { const st = C.planStructure(g, k, x, y, 0); if (st) { st.finishedAt = 0; st.stage = 99; } }
      g.stock.canned = 3000; g.stock.staples = 3000; g.stock.fuel = 0; g.utilities.storedL = 6000; g.stock.bugout_bag = 1; g.stock.water_jugs = 2;
      g.clock.t = 21;
      G.setState({ game: g }); G.getState().advance(0.02);
    });
    await page.getByRole('button', { name: 'OK' }).click({ timeout: 3000 }).catch(() => {});
    await frames(); await shot('03-mid-hud-line');
    await page.getByRole('button', { name: /Projects/ }).first().click().catch(() => {}); await frames();
    await page.getByText('Practice runs').first().click().catch(() => {}); await frames(); await shot('04-mid-card-open');
    for (const label of ['Water-out day', 'Power-out night', 'Bug-out bag check']) {
      await page.locator('[data-testid="drills-card"] div', { hasText: label }).getByRole('button', { name: 'Run it' }).first().click().catch(e => console.error('run', label, e.message));
      await frames();
    }
    await shot('05-mid-after-runs');
    await page.evaluate(() => document.querySelector('[data-testid="drills-card"]')?.scrollIntoView({ block: 'end' }));
    await shot('06-mid-after-runs-scrolled');
    await page.keyboard.press('m').catch(() => {}); await frames(); await shot('07-mid-shop');
    await page.close();
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
