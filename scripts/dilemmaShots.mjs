/**
 * The neighbor-sells-up card and the post-buy state (sim/neighborSale.ts), 1280 x 800:
 *   node scripts/dilemmaShots.mjs [--port 5977] [--out /tmp/claude-0/moral] [--w 1280|1512]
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
const port = Number(opt('--port', 5977));
const outDir = resolve(opt('--out', 'shots/moral'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--no-sandbox'] });
let bad = 0;
try {
  const VP = Number(opt('--w', 1280)), page = await browser.newPage({ viewport: { width: VP, height: VP === 1280 ? 800 : 860 } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => { bad++; console.error('pageerror:', e.message); });
  await page.goto(`http://localhost:${port}/?seed=5&lowrender`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  const shot = async name => { await page.waitForTimeout(500); await page.screenshot({ path: `${outDir}/${name}.png` }); console.log(name); };
  for (const id of ['medicine', 'winter_gate', 'raider_trade', 'census', 'orphan']) {
    const ok = await page.evaluate(async id => {
      const { raiseDilemma } = await import('/src/sim/dilemmas.ts');
      let ok = false;
      window.__cb.game.setState(s => {
        const g = structuredClone(s.game);
        g.disaster.kind = 'grid_down'; g.disaster.hitAt = 5; g.clock.t = 300 + (id === 'winter_gate' ? 330 : 0); g.clock.speed = 0; g.gate.pending = null; g.gate.card = null;
        g.stock.canned = 30; g.stock.staples = 3; g.stock.firewood = 6; g.stock.antibiotics = 1; g.stock.meds = 0; g.money = 5000; g.gate.raidsHeld = 1;
        for (const n of g.neighbors) { n.status = 'home'; n.members = 4; n.disposition = 20; }
        if (id === 'orphan') { g.stock.canned = 4; g.stock.staples = 0; }
        ok = raiseDilemma(g, id);
        return { game: g, resumeTo: null, dayCard: null };
      });
      return ok;
    }, id);
    console.log(id, 'raised', ok);
    await page.waitForSelector('[data-testid=dilemma-card]', { timeout: 20000 });
    const box = await page.locator('[data-testid=dilemma-card]').boundingBox();
    const clipped = await page.evaluate(() => { const e = document.querySelector('[data-testid=dilemma-card]'); return e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1; });
    console.log(id, JSON.stringify(box), 'overflow-scroll', clipped);
    await shot(id + '-' + VP);
  }
} finally { await browser.close(); vite.kill(); }
process.exit(bad ? 1 : 0);
