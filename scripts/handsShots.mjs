/**
 * Hands for the job and the wood-gas unit: the Projects tab at 1280x800.
 *   flock /tmp/cb.lock node scripts/handsShots.mjs --out /tmp/qa/hands
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5371)), outDir = resolve(opt('--out', 'shots/hands'));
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
    for (const [k, dx, dz] of [['stone_house', 0, 0], ['generator_shed', 10, 0], ['barn', -10, 0]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0); if (sp) G.plan(k, sp[0], sp[1], 0); }
    const g = cb.game.getState().game; g.money = 50000; g.stock.hardware = 30; g.stock.pipe = 30; g.stock.firewood = 12;
    for (const p of g.people) { p.skills.builder = Math.min(p.skills.builder, 3); p.skills.mechanic = Math.min(p.skills.mechanic, 2); }
    for (const st of g.structures) if (st.kind === 'generator_shed') { st.finishedAt = g.clock.t; st.stage = 99; }
    cb.game.setState({ game: { ...g } });
  });
  await frames(3);
  const select = async kind => { await page.evaluate(k => { const G = window.__cb.game.getState(); G.select(G.game.structures.find(s => s.kind === k).id); }, kind); await frames(2); };
  await page.keyboard.press('b'); await frames(2);
  const tab = page.getByRole('button', { name: /^Projects/ });
  if (await tab.count()) await tab.first().click();
  await frames(2);
  await shot('1-list');
  await select('stone_house'); await shot('2-stone-house-slow');
  await select('generator_shed'); await shot('3-generator-no-mechanic');
  await page.evaluate(() => { const g = window.__cb.game.getState().game; g.people.find(p => !p.kid).skills.mechanic = 5; window.__cb.game.setState({ game: { ...g } }); });
  await frames(2); await shot('4-generator-can-fit');
  const fit = page.getByRole('button', { name: /Fit a wood-gas unit/ });
  if (await fit.count()) await fit.first().click();
  await frames(2); await shot('5-generator-fitted');
  await page.evaluate(() => { const g = window.__cb.game.getState().game; g.people.find(p => !p.kid).skills.builder = 6; window.__cb.game.setState({ game: { ...g } }); });
  await select('stone_house'); await shot('6-stone-house-with-mason');
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
