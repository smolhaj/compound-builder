/**
 * Terrain hazard frames (docs/depth/terrain_hazards.md): the Hazards overlay and its readout on a steep wet pnw hillside, and the aftermath of a slide
 * (the building knocked back to its frame). HUD on, 1280x800.
 *   flock /tmp/cb.lock node scripts/hazardShots.mjs --out /tmp/claude-0/terrainhaz [--port 5455]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5455)), outDir = resolve(opt('--out', '/tmp/claude-0/terrainhaz'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const LOT = 'region=pnw&lot=hillside&relief=9&acres=40&lotseed=8&elev=600';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(900000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
await page.goto(`http://localhost:${port}/?lowrender=0.75&seed=7&${LOT}`);
await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 900000 });
await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('low'); store.getState().setTimeOfDay(10); store.getState().setWeatherMode('clear'); });
// two finished cottages: one on the worst ground the readout finds, one on the safest flat
const info = await page.evaluate(async () => {
  const th = await import('/src/sim/terrainHazards.ts');
  const cb = window.__cb, g = structuredClone(cb.game.getState().game);
  const probe = (x, z) => { const st = { id: 'p', kind: 'cottage', x, z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }; g.structures.push(st); const r = th.structureRisks(g, st); g.structures.pop(); return Math.max(0, ...r.map(q => q.pYear)); };
  const h = g.site.home; let worst = null, safe = null;
  for (let x = h.x0 + 6; x < h.x1 - 6; x += 3) for (let z = h.z0 + 6; z < h.z1 - 6; z += 3) {
    const p = probe(x, z);
    if (!worst || p > worst.p) worst = { x, z, p };
    if (!safe || (p < safe.p && Math.hypot(x - (worst?.x ?? x), z - (worst?.z ?? z)) > 12)) safe = { x, z, p };
  }
  const mk = (id, s) => ({ id, kind: 'cottage', x: s.x, z: s.z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0, permit: 'ok' });
  g.structures.push(mk('hz_a', worst), mk('hz_b', safe));
  cb.game.setState({ game: g });
  return { worst, safe };
});
console.error('spots', JSON.stringify(info));
const pump = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); } };
const orbit = (c, r, pitch, yaw) => page.evaluate(([c, r, pitch, yaw]) => { const { world, cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(c.x, world.groundAt(c.x, c.z) + 0.8, c.z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [c, r, pitch, yaw]);
const shot = async name => { await pump(6); await page.evaluate(() => window.__cb.qa.renderFull('low')); await page.waitForTimeout(400); await page.screenshot({ path: `${outDir}/${name}.png` }); console.error('shot', name); };
await page.evaluate(() => window.__cb.store.getState().setTerrainMode('hazard'));
await pump(8);
await page.waitForTimeout(1500);
const mid = { x: (info.worst.x + info.safe.x) / 2, z: (info.worst.z + info.safe.z) / 2 };
await orbit(mid, 70, 1.1, 0.6); await shot('hazard-aerial');
await orbit(info.worst, 22, 0.9, 0.6); await shot('hazard-worst-close');
await page.evaluate(() => window.__cb.store.getState().setTerrainMode('off'));
await orbit(info.worst, 14, 0.35, 0.6); await shot('before-eye');
// the aftermath: a slide knocks the worst cottage back to its frame, the log says so
await page.evaluate(async () => {
  const cb = window.__cb, g = structuredClone(cb.game.getState().game), st = g.structures.find(s => s.id === 'hz_a');
  const th = await import('/src/sim/terrainHazards.ts'), eng = await import('/src/sim/economy.ts');
  const lines = [];
  const t0 = g.clock.t;
  for (let d = 0; d < 800 && !lines.some(l => /slid and took/.test(l)); d++) { g.clock.t += 1; g.hazards = g.hazards ?? { works: [], pending: [], last: {} }; g.hazards.last = {}; g.hazards.pending = [{ kind: 'slump', at: Math.floor(g.clock.t) }]; for (const l of th.hazardDay(g)) { lines.push(l); eng.log(g, l); } }
  window.__hz = { lines: lines.slice(-2), days: g.clock.t - t0, stage: st.stage };
  g.clock.t = t0 + 1;   // keep the date near the start; only the damage and the log stay
  cb.game.setState({ game: g });
});
console.error('aftermath', JSON.stringify(await page.evaluate(() => window.__hz)));
await orbit(info.worst, 16, 0.9, 0.6); await shot('aftermath-above');
await orbit(info.worst, 12, 0.3, 0.6); await shot('aftermath-eye');
await browser.close(); vite.kill();
