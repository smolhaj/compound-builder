/**
 * Run gates (clinic, forge, sawmill, grain mill) and delivery trips: the Projects tab panels and the Shop trip line at 1280x800.
 *   node scripts/gatesShots.mjs --out /tmp/qa/gates
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5373)), outDir = resolve(opt('--out', 'shots/gates'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error(`vite exited ${c}`))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(240000);
page.on('pageerror', e => console.error('pageerror:', e.message));
try {
  await page.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  const frames = async n => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(k => window.__cb.qa.frames >= k, f0 + n, { polling: 200 }); };
  const shot = async name => { await frames(2); await page.screenshot({ path: `${outDir}/${name}.png` }); console.log('shot', name); };
  await page.evaluate(() => {
    const cb = window.__cb, c = cb.world.camp, G = cb.game.getState();
    cb.store.getState().setQuality('low'); G.setSpeed(0);
    for (const [k, dx, dz] of [['forge', 0, 0], ['sawmill', 12, 0], ['grain_mill', -12, 0], ['clinic', 0, 12]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0); if (sp) G.plan(k, sp[0], sp[1], 0); }
    const g = cb.game.getState().game; g.money = 50000;
    for (const p of g.people) { p.skills.mechanic = 0; p.skills.medic = 0; }
    for (const st of g.structures) if (['forge', 'sawmill', 'grain_mill', 'clinic'].includes(st.kind)) { st.finishedAt = g.clock.t; st.stage = 99; }
    cb.game.setState({ game: { ...g } });
  });
  await frames(3);
  const select = async kind => { await page.evaluate(k => { const G = window.__cb.game.getState(); G.select(G.game.structures.find(s => s.kind === k).id); }, kind); await frames(2); };
  await page.keyboard.press('b'); await frames(2);
  const tab = page.getByRole('button', { name: /^Projects/ });
  if (await tab.count()) await tab.first().click();
  await frames(2);
  for (const k of ['forge', 'sawmill', 'grain_mill', 'clinic']) { await select(k); await shot(`1-${k}-no-hand`); }
  await page.evaluate(() => { const g = window.__cb.game.getState().game; const a = g.people.find(p => !p.kid); a.skills.mechanic = 3; a.skills.medic = 3; window.__cb.game.setState({ game: { ...g } }); });
  await select('forge'); await shot('2-forge-with-smith');
  await select('clinic'); await shot('2-clinic-with-medic');
  // the Shop: a small order is a run, a big one a delivery
  await page.evaluate(() => window.__cb.game.getState().openShop(true));
  await frames(3); await shot('3-shop-open');
  const plus = page.getByRole('button', { name: '+', exact: true });
  await plus.nth(6).click(); await frames(2); await shot('4-shop-small-order-is-a-run');   // hedge whips, $75
  await plus.first().click(); await frames(2); await shot('5-shop-big-order-is-a-truck');   // plus a lumber bundle
  await page.evaluate(() => { const g = window.__cb.game.getState().game; g.disaster.tracks.deliveries = 0.4; g.vehicles = []; window.__cb.game.setState({ game: { ...g } }); });
  await frames(2); await shot('5b-shop-trucks-stopped-on-foot');
  const box = page.getByLabel(/fetch it myself/);
  if (await box.count()) { await box.first().check(); await frames(2); await shot('6-shop-fetch-ticked'); }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
