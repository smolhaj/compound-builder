// Seasonal gate cards on the real HUD (1280x800 and 1512x860): stages a card of each kind through the sim and screenshots the whole frame.
//   flock /tmp/cb.lock node scripts/folkShots.mjs --out /tmp/claude-0/seasonal --port 6177
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 6177)), outDir = resolve(opt('--out', '/tmp/claude-0/folk'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite exited ' + c))); });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(120000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender&looktier=high`);
  await page.waitForFunction(() => window.__cb, null, { timeout: 180000 });
  for (const [vw, vh] of [[1280, 800], [1512, 860]]) {
  await page.setViewportSize({ width: vw, height: vh });
  for (const [id, mood] of [['sick_ask', 'good'], ['barnfire_seen', 'good'], ['water_claim', 'good'], ['drifters_week', 'bad'], ['fair_notice', 'good']]) {
    await page.evaluate(async ([id, mood]) => {
      const m = await import('/src/sim/seasonalEncounters.ts');
      const G = window.__cb.game;
      const g = structuredClone(G.getState().game);
      g.stock.canned = 30; g.stock.firewood = 20;
      g.clock.t = Math.floor(g.disaster.hitAt) + 100.5;
      g.gate.pending = null; g.gate.seasonal = { next: 1e9, chains: [{ id, due: Math.floor(g.clock.t), mood, nid: g.neighbors[0].id, who: 'Dale' }], seen: {} };
      const e = m.seasonalDay(g, Math.floor(g.clock.t) + 1); g.gate.pending = e;
      G.setState({ game: g });
      G.getState().setSpeed?.(0);
    }, [id, mood]);
    await page.waitForTimeout(900);
    await page.evaluate(() => window.__cb.qa?.renderNow?.());
    await page.screenshot({ path: `${outDir}/${id}_${mood}_${vw}.png` });
    console.log('shot', id, vw);
  }
  }
  console.log('DONE');
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
