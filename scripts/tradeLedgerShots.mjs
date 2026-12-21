/**
 * The Trade ledger card (sim/tradeDepth.ts, ui/TradeLedger.tsx), desktop 1280 x 800 and 1512 x 860:
 *   flock /tmp/cb.lock node scripts/tradeLedgerShots.mjs [--port 5977] [--out /tmp/claude-0/trade]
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
const outDir = resolve(opt('--out', '/tmp/claude-0/trade'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--no-sandbox'] });
let bad = 0;
try {
  for (const [w, h] of [[1280, 800], [1512, 860]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.setDefaultTimeout(600000);
    page.on('pageerror', e => { bad++; console.error('pageerror:', e.message); });
    await page.goto(`http://localhost:${port}/?seed=5&lowrender`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
    await page.evaluate(async () => {
      const { tradeDay } = await import('/src/sim/tradeDepth.ts');
      const { depthOf } = await import('/src/sim/tradeShocks.ts');
      const { useDrawerStore } = await import('/src/store/drawerStore.ts');
      window.__cb.store.setState({ hudHidden: false, layout: 'a' });
      window.__cb.game.setState(s => {
        const g = structuredClone(s.game);
        g.clock.speed = 0; g.gate.pending = null; g.gate.card = null; g.clock.t = g.disaster.hitAt + 20;
        g.disaster.tracks = { ...g.disaster.tracks, stores: 0, banks: 0, deliveries: 0 };
        for (const n of g.neighbors) { n.status = 'home'; n.members = Math.max(2, n.members); n.disposition = Math.max(n.disposition, 45); }
        tradeDay(g); g.gate.raidsHeld += 1; for (let i = 0; i < 14; i++) { g.clock.t += 1; tradeDay(g); }
        depthOf(g).track[g.neighbors[0].id] = { right: 2, wrong: 1 };
        return { game: g };
      });
      useDrawerStore.getState().showPage('outside', 'neighbors');
    });
    await page.waitForTimeout(800);
    const group = page.getByText('Trade ledger');
    await group.first().click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${outDir}/ledger-${w}x${h}.png` });
    console.log(`ledger-${w}x${h}`);
    await page.close();
  }
} finally { await browser.close(); vite.kill(); }
process.exit(bad ? 1 : 0);
