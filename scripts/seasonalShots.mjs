// Seasonal gate cards on the real HUD (1280x800): stages a card of each kind through the sim and screenshots the whole frame.
//   flock /tmp/cb.lock node scripts/seasonalShots.mjs --out /tmp/claude-0/seasonal --port 6177
//   --peace hardcore: the first cards that really come through the gate in a peace of that difficulty (days run through gateDay), then the answer.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 6177)), outDir = resolve(opt('--out', '/tmp/claude-0/seasonal'));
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
  const peace = opt('--peace', '');
  if (peace) for (let n = 1; n <= 3; n++) {
    const id = await page.evaluate(async ([peace, n]) => {
      const m = await import('/src/sim/encounters.ts'), S = await import('/src/sim/state.ts');
      const G = window.__cb.game, g = structuredClone(G.getState().game);
      if (n === 1) { g.disaster = S.newGame(7, 102, 2027, { mode: 'surprise', difficulty: peace }).disaster; g.gate = S.newGame(7).gate; g.clock.t = 5.5; }
      g.gate.card = null; g.gate.pending = null; g.stock.canned = 30; g.stock.firewood = 20;
      for (let d = 0; d < 200 && !g.gate.pending; d++) { g.clock.t += 1; m.gateDay(g); }
      G.setState({ game: g }); G.getState().setSpeed?.(0);
      return `day${Math.floor(g.clock.t)}_${g.gate.pending?.seasonal?.id ?? g.gate.pending?.kind}`;
    }, [peace, n]);
    await page.waitForTimeout(900);
    await page.evaluate(() => window.__cb.qa?.renderNow?.());
    await page.screenshot({ path: `${outDir}/${peace}_${n}_${id}.png` });
    console.log('shot', id);
    if (n < 3) continue;
    await page.evaluate(async () => { const m = await import('/src/sim/encounters.ts'), G = window.__cb.game, g = structuredClone(G.getState().game); m.resolve(g, 'opt_a'); G.setState({ game: g }); });
    await page.waitForTimeout(900);
    await page.evaluate(() => window.__cb.qa?.renderNow?.());
    await page.screenshot({ path: `${outDir}/${peace}_answer.png` });
  }
  else for (const [id, mood] of [['winter_walkers', 'good'], ['washout', 'good'], ['peddler', 'good'], ['walkers_again', 'bad'], ['fall_hunters', 'good']]) {
    await page.evaluate(async ([id, mood]) => {
      const m = await import('/src/sim/seasonalEncounters.ts');
      const G = window.__cb.game;
      const g = structuredClone(G.getState().game);
      g.stock.canned = 30; g.stock.firewood = 20;
      g.clock.t = Math.floor(g.disaster.hitAt) + 100.5;
      g.gate.pending = null; g.gate.seasonal = { next: 1e9, chains: [{ id, due: Math.floor(g.clock.t), mood, nid: g.neighbors[0].id, who: 'the Hendersons' }], seen: {} };
      const e = m.seasonalDay(g, Math.floor(g.clock.t) + 1); g.gate.pending = e;
      G.setState({ game: g });
      G.getState().setSpeed?.(0);
    }, [id, mood]);
    await page.waitForTimeout(900);
    await page.evaluate(() => window.__cb.qa?.renderNow?.());
    await page.screenshot({ path: `${outDir}/${id}_${mood}.png` });
    console.log('shot', id);
  }
  console.log('DONE');
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
