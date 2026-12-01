/**
 * The ring goal's "Close the ring" order and the Established line, desktop 1280x800.
 *   node scripts/goalsReachShots.mjs [--port 5981] [--out /tmp/claude-0/goals-reach]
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
const port = Number(opt('--port', 5981));
const outDir = resolve(opt('--out', '/tmp/claude-0/goals-reach'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error(`vite exited ${c}`))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(300000);
  await page.goto(`http://localhost:${port}/?lowrender&looktier=high&seed=7`);
  await page.waitForFunction(() => window.__cb?.game && window.__cb?.qa, null, { timeout: 300000 });
  await page.evaluate(() => window.__cb.game.getState().setSpeed(0));
  const scenario = process.argv.includes('--established') ? 'established' : 'ring';
  await page.evaluate(sc => {
    window.__cb.game.getState().money(d => {
      d.money = 90000; d.disaster.phase = 'quiet'; d.disaster.hitAt = 99999; d.disaster.warnAt = 99999;
      d.clock.t = sc === 'established' ? 13 * 365 : 400;
      d.lineage.selfFedDays = 200;
      return null;
    });
  }, scenario);
  // a finished house, well, field, solar and fence so "Get operational" is ticked and the Settle-in card leads
  await page.evaluate(async () => {
    const pm = await import('/src/sim/perimeter.ts'), c = await import('/src/sim/construction.ts'), b = await import('/src/sim/blueprints.ts');
    window.__cb.game.getState().money(d => {
      const h = d.site.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
      [['timber_cabin', 0, 0], ['well_hand', 4, 2], ['field', -5, 4], ['garden', -3, -4], ['cistern', 6, -3]].forEach(([k, dx, dz]) => { try { c.planStructure(d, k, cx + dx, cz + dz, 0); } catch { /* skip */ } });
      for (const st of d.structures) st.stage = b.BLUEPRINTS[st.kind].stages.length;
      const r = pm.planRun(d, 'woven_wire', [[cx - 9, cz - 9], [cx - 9, cz + 9]], [], 0, true); r.finishedAt = 0; r.done = r.hours;
      d.stock.staples = 4000; d.stock.water_jugs = 30;
      return null;
    });
  });
  await page.waitForTimeout(2500);
  const text = await page.evaluate(() => document.body.innerText.slice(0, 1500));
  console.log(text.replace(/\n+/g, ' | ').slice(0, 900));
  await page.screenshot({ path: `${outDir}/${scenario}.png` });
  if (scenario === 'ring') {
    await page.getByRole('button', { name: 'Close the ring' }).first().click();
    await page.waitForTimeout(800);
    const confirm = page.getByRole('button', { name: /^(Spend|Confirm|Yes|Order|Pay)/ }).first();
    if (await confirm.count()) await confirm.click();
    await page.waitForTimeout(1500);
    console.log('after', await page.evaluate(() => { const g = window.__cb.game.getState().game; return JSON.stringify({ runs: g.perimeter.length, money: g.money }); }));
    await page.screenshot({ path: `${outDir}/ring-after.png` });
  }
  if (scenario === 'established') { await page.getByRole('button', { name: /^Years/ }).first().click().catch(() => undefined); await page.waitForTimeout(800); await page.screenshot({ path: `${outDir}/established-years.png` }); }
} finally { await browser.close(); vite.kill(); }
