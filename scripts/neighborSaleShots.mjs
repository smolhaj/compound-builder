/**
 * The neighbor-sells-up card and the post-buy state (sim/neighborSale.ts), 1280 x 800:
 *   node scripts/neighborSaleShots.mjs [--port 5976] [--out shots/neighbor-sale]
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
const port = Number(opt('--port', 5976));
const outDir = resolve(opt('--out', 'shots/neighbor-sale'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--no-sandbox'] });
let bad = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => { bad++; console.error('pageerror:', e.message); });
  await page.goto(`http://localhost:${port}/?seed=5&lowrender`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  const shot = async name => { await page.waitForTimeout(500); await page.screenshot({ path: `${outDir}/${name}.png` }); console.log(name); };
  // a burned-out widow next door, cash in hand: raise the card
  await page.evaluate(async () => {
    const { neighborSaleDay } = await import('/src/sim/neighborSale.ts');
    const { lifeOf } = await import('/src/sim/neighborLife.ts');
    const { recordFavor } = await import('/src/sim/neighborLedger.ts');
    window.__cb.store.setState({ hudHidden: false });
    window.__cb.game.setState(s => {
      const g = structuredClone(s.game);
      g.money = 400000; g.clock.speed = 0; g.clock.t += 120; g.gate.pending = null; g.gate.card = null;
      const p = g.land.parcels.find(q => q.name === 'the west forty'), n = g.neighbors.find(x => x.id === p.owner);
      n.members = 3; n.status = 'home'; const l = lifeOf(g, n); l.farm = 'burned'; l.burnedDay = Math.floor(g.clock.t) - 5;
      recordFavor(g, n.id, 120);
      for (let i = 0; i < 4000 && !g.neighborSale?.card; i++) { g.clock.t += 1; neighborSaleDay(g); }
      g.clock.speed = 0;
      return { game: g, resumeTo: null, dayCard: null };
    });
  });
  await page.waitForSelector('[data-testid=neighbor-sale-card]', { timeout: 20000 });
  await shot('01-card');
  // poor: the Buy option shows why it is unavailable
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.money = 5000; return { game: g }; }));
  await shot('02-card-poor');
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); g.money = 400000; return { game: g }; }));
  await page.getByText('Buy the place').click();
  await shot('03-after-buy-contract');
  // the deed records; the bundle and the joiner come in
  await page.evaluate(async () => {
    const { landClosingDay } = await import('/src/sim/landDeals.ts');
    window.__cb.game.setState(s => {
      const g = structuredClone(s.game);
      const p = g.land.parcels.find(q => q.closes != null);
      g.clock.t = p.closes + 1; g.clock.speed = 0; landClosingDay(g);
      return { game: g };
    });
  });
  await shot('04-deed-recorded-gate-card');
  // the gate card answered (turned away here, only to clear the view; the joiner flow itself is the ordinary arrival card)
  await page.getByText('Turn them away').click();
  await page.waitForTimeout(800);
  await page.getByText('Continue', { exact: true }).click();
  await page.waitForTimeout(500);
  if (!(await page.getByText('Next door', { exact: true }).isVisible())) await page.keyboard.press('l');
  await page.getByText('Next door', { exact: true }).click();
  await shot('05-land-tab-next-door');
  await page.evaluate(async () => { (await import('/src/store/drawerStore.ts')).useDrawerStore.getState().close(); window.__cb.game.setState(s => { const g = structuredClone(s.game); g.clock.speed = 0; return { game: g }; }); });
  await page.evaluate(() => { const cb = window.__cb; cb.qa.pose = { x: 40, y: 60, z: 100, lx: -30, ly: 0, lz: 33, fov: 50 }; });
  await page.waitForTimeout(1500); await page.evaluate(() => window.__cb.qa?.renderNow?.());
  await shot('06-world-above');
  await page.evaluate(() => { const cb = window.__cb; cb.qa.pose = { x: 8, y: 14, z: 10, lx: -50, ly: 4, lz: 36, fov: 60 }; });
  await page.waitForTimeout(1500); await page.evaluate(() => window.__cb.qa?.renderNow?.());
  await shot('07-world-eye-level');
} finally { await browser.close(); vite.kill(); }
process.exit(bad ? 1 : 0);
