/**
 * What drives the county road, on the road shapes of docs/layout/roads147.md: a rig and cars taking the corner of a T, a crew coming in by the open end of a dead end, a convoy on a bend,
 * the delivery truck turning in, a party on foot leaving the gate. One start a run, two frames each (from above, and eye level with a person on the verge).
 *   flock /tmp/cb.lock node scripts/roadShapeShots.mjs --only tee|dead|bend|truck|leave --out /tmp/claude-0/roads147 --port 5847
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5847)), out = resolve(opt('--out', '/tmp/claude-0/roads147')), only = opt('--only', 'tee');
mkdirSync(out, { recursive: true });
/** query, hour */
const PLACES = {
  tee: ['region=ozarks&nocreek&seed=9&lay=facing:W,road:teeR', 15],
  dead: ['region=ozarks&nocreek&seed=7&lay=facing:N,road:deadR,woods:back', 17],
  bend: ['region=pnw&seed=8&lay=facing:W,creek:diagL,road:bendR', 13],
  truck: ['region=hill_country&nocreek&seed=5&lay=facing:S,road:cornerL', 11],
  leave: ['region=new_england&nocreek&seed=5&lay=facing:S,road:across', 10],
};
const [query, hour] = PLACES[only];
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
try {
  await page.goto(`http://localhost:${port}/?lowrender&clean&${query}`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(h => { const { game, store } = window.__cb, s = store.getState(); game.getState().setSpeed(0); s.setQuality('medium'); s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(190); s.setTimeOfDay(h); }, hour);
  // set the scene and say where to look: [x, z, heading of the road there]
  const at = await page.evaluate(async what => {
    const { world: w, game: G } = window.__cb, rl = w.roadLife, gz = w.access.drive[0][1];
    const C = await import('/src/game/region/countyRoad.ts'), T = await import('/src/sim/roadTraffic.ts');
    const M = (kind, dir, gap = 0, tint = 0.3) => ({ kind, gap, lat: -dir * 0.25, tint, riders: 0, loaded: true });
    const car = (kind, dir, z, tint) => ({ spec: { id: `q${z}`, cls: 'traffic', dir, speed: 0, members: [M(kind, dir, 0, tint)], lights: false, heads: 1 }, z });
    const enc = (kind, size) => ({ id: 'q_' + kind, kind, size, armed: true, day: 3, title: '', dossier: [], strength: 1, wants: {}, stances: ['defend'] });
    const spot = z => { const [x, zz] = C.roadAt(w.county, z), [bx, bz] = C.roadAt(w.county, z + 1); return [x, zz, Math.atan2(bx - x, bz - zz)]; };
    const set = f => { const g = structuredClone(G.getState().game); f(g); G.setState({ game: g }); };
    if (what === 'tee') { const e = w.county.end, z = e.z - e.dir * 0.4; rl.qaSet([car('semi', e.dir, z, 0.2), car('sedan', -e.dir, z + e.dir * 3.4, 0.1), car('pickup', e.dir, z - e.dir * 5, 0.5), car('suv', -e.dir, z + e.dir * 6, 0.8)]); return spot(z); }
    if (what === 'dead') { rl.freeze(true); set(g => { g.gate.pending = null; g.gate.incoming = { e: enc('gang', 9), from: g.clock.t - 0.38, at: g.clock.t + 0.02 }; }); return spot(gz - w.county.end.dir * 5); }
    if (what === 'bend') { const z = 67 + 40; rl.qaSet([{ spec: { id: 'c', cls: 'convoy', dir: -1, speed: 0, lights: true, heads: 6, members: [M('suv', -1), M('military', -1, 1.9), M('military', -1, 3.8)] }, z }, car('bus', 1, z + 3)]); return spot(z); }
    if (what === 'truck') { const way = w.truck.ways()[0], [dx, dz] = w.access.drive[0]; let d = 0, best = 1e9, at = 0; for (let i = 1; i < way.length; i++) { d += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); const e = Math.hypot(way[i][0] - dx, way[i][1] - dz); if (e < best) { best = e; at = d; } } w.truck.qaHold([{ material: 'lumber', qty: 4 }], at - 0.8); return spot(gz); }
    void T;
    rl.qaSet([]); rl.freeze(false); set(g => { g.gate.pending = enc('trader', 1); });
    return spot(gz);
  }, only);
  if (only === 'leave') {
    await page.evaluate(() => window.__cb.qa.renderNow());
    await page.evaluate(async () => { const { game: G } = window.__cb, g = structuredClone(G.getState().game); g.gate.pending = null; g.gate.history = []; g.clock.speed = 1; G.setState({ game: g }); for (let i = 0; i < 9; i++) await window.__cb.qa.renderNow(); G.getState().setSpeed(0); });
  }
  console.log(only, 'at', at.map(v => v.toFixed(1)).join());
  for (const view of ['above', 'eye']) {
    await page.evaluate(([[x, z, h], view]) => {
      const { world: w, cam } = window.__cb, y = w.groundAt(x, z);
      cam.target.set(x, y + (view === 'eye' ? 0.15 : 0), z); cam.radius = view === 'eye' ? 4.2 : 15; cam.pitch = view === 'eye' ? 0.12 : 0.95; cam.yaw = h + (view === 'eye' ? 2.6 : 2.2);
      if (view === 'eye') { const fx = x + Math.cos(h) * 0.85, fz = z - Math.sin(h) * 0.85; w.qaFigure(fx, fz); }
    }, [at, view]);
    await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/${only}-${view}.png` });
    console.log(`${only}-${view}`, JSON.stringify(await page.evaluate(() => ({ drawn: window.__cb.world.roadLife.drawnNow().map(d => [d.kind, +d.x.toFixed(1), +d.z.toFixed(1), +d.yaw.toFixed(2)]).slice(0, 8), truck: window.__cb.world.truck.at }))));
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
