/**
 * Path stair flights on a hillside (OLD 124): lays gravel between the camp and a building up the slope, finds a trail with a drawn stair run and
 * shoots its foot and head (lead-ins), eye level with a figure, day and night.
 *   flock /tmp/cb.lock node scripts/pathStairShots.mjs --out /tmp/claude-0/verify141/pathstairs [--port 5331]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5331)), outDir = resolve(opt('--out', 'shots/pathstairs'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const HILL = 'region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600';
try {
  await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7&${HILL}`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('high', true); store.getState().setTimeOfDay(14); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); });
  const frame = async (n = 2) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(300); };
  const shot = async name => { await frame(); await page.evaluate(() => window.__cb.qa.renderFull?.('high')); await page.screenshot({ path: `${outDir}/${name}.png` }); console.error('shot', name); };
  await frame(3);
  const info = await page.evaluate(async () => {
    const cb = window.__cb, G = cb.game, w = cb.world, c = w.camp;
    G.setState(s => ({ game: { ...s.game, money: 50_000_000 } }));
    const W = await import('/src/game/paths/walkRoute.ts');
    // candidate sites up and down the slope, highest rise first
    const cands = [];
    for (let dx = -45; dx <= 45; dx += 3) for (let dz = -45; dz <= 45; dz += 3) { const x = c.x + dx, z = c.z + dz; if (Math.hypot(dx, dz) < 14) continue; cands.push({ x, z, dh: Math.abs(w.groundAt(x, z) - w.groundAt(c.x, c.z)) }); }
    cands.sort((a, b) => b.dh - a.dh);
    for (const cd of cands.slice(0, 60)) {
      const sp = cb.tool.findSpot('workshop', cd.x, cd.z, 0, 2); if (!sp) continue;
      const g = structuredClone(G.getState().game); g.structures = [{ id: 'w1', kind: 'workshop', x: sp[0], z: sp[1], rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }];
      g.paths = { laid: [{ a: 'camp', b: 'w1', kind: 'gravel', at: 0 }] };
      G.setState({ game: g });
      await new Promise(r => setTimeout(r, 400)); cb.qa.renderNow(); await new Promise(r => setTimeout(r, 400)); cb.qa.renderNow();
      const net = w.paths.network;
      const runs = [];
      for (const t of net.trails) for (const r of W.stairRuns(t.pts, w.groundAt)) runs.push({ t: t.id, laid: t.laid, worn: t.worn, a: t.pts[r.a], b: t.pts[r.b], rise: r.riseU, len: r.lenU });
      if (runs.length) return { ok: true, site: sp, runs, trails: net.trails.length };
    }
    return { ok: false };
  });
  console.error(JSON.stringify(info));
  if (info.ok) {
    const run = info.runs.sort((a, b) => b.rise - a.rise)[0];
    const frameRun = async (tag, tod) => {
      await page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), tod);
      const mid = [(run.a[0] + run.b[0]) / 2, (run.a[1] + run.b[1]) / 2];
      const gy = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), mid);
      // aerial
      await page.evaluate(([x, z, gy]) => { const { cam } = window.__cb; cam.target.set(x, gy, z); cam.radius = 9; cam.pitch = 0.95; cam.yaw = 0.7; }, [...mid, gy]);
      await shot(`${tag}-aerial`);
      // figure at the foot, lower end
      const lo = await page.evaluate(([a, b]) => { const w = window.__cb.world, lo = w.groundAt(a[0], a[1]) < w.groundAt(b[0], b[1]) ? a : b, hi = lo === a ? b : a; return { lo, hi }; }, [run.a, run.b]);
      await page.evaluate(({ lo, hi }) => { const w = window.__cb.world; const dx = hi[0] - lo[0], dz = hi[1] - lo[1], d = Math.hypot(dx, dz) || 1; const [fx, fz] = w.openSpotNear(lo[0] - dx / d * 0.6, lo[1] - dz / d * 0.6, 0.2); w.qaFigure(fx, fz); }, lo);
      // foot looking up the flight, from the side, and the head
      for (const [nm, p, yawAdd] of [['foot-side', lo.lo, Math.PI / 2], ['head-side', lo.hi, Math.PI / 2]]) {
        const g2 = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), p);
        const yaw = Math.atan2(lo.hi[0] - lo.lo[0], lo.hi[1] - lo.lo[1]) + yawAdd;
        await page.evaluate(([x, z, gy, yaw]) => { const { cam } = window.__cb; cam.target.set(x, gy + 0.2, z); cam.radius = 3.4; cam.pitch = 0.16; cam.yaw = yaw; }, [...p, g2, yaw]);
        await shot(`${tag}-${nm}`);
      }
      const yawUp = Math.atan2(lo.hi[0] - lo.lo[0], lo.hi[1] - lo.lo[1]) + Math.PI;
      const g3 = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), lo.lo);
      await page.evaluate(([x, z, gy, yaw]) => { const { cam } = window.__cb; cam.target.set(x, gy + 0.25, z); cam.radius = 2.4; cam.pitch = 0.14; cam.yaw = yaw; }, [...lo.lo, g3, yawUp]);
      await shot(`${tag}-foot-up`);
    };
    await frameRun('day', 14);
    await frameRun('night', 22.5);
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
