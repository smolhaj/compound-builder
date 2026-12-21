// A household guard on the wall watch climbing to the wall-top deck by its stair and coming down (game/people/deckRoute.ts).
//   node scripts/guardStairShots.mjs <outDir> [port=5971] [width=1280] [height=800] [hour=10]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5971), W = Number(process.argv[4] || 1280), H = Number(process.argv[5] || 800), hour = Number(process.argv[6] || 10);
mkdirSync(out, { recursive: true });
const yard = `{ if (!window.__gs) { window.__gs = true;
  const G = cb.game, c = cb.world.camp, R = 9, x0 = c.x - R, x1 = c.x + R, z0 = c.z - R, z1 = c.z + R;
  G.getState().planRun('container_wall', [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], []);
  G.setState(s => { const g = structuredClone(s.game);
    for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = g.clock.t - 400; }
    g.stock.rebar = 99; g.stock.roofing = 99; g.stock.hardware = 99; g.money = 90000;
    return { game: g }; });
  const id = G.getState().game.perimeter[0].id; console.log('walkway', G.getState().addWalkway(id));
  G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = g.clock.t - 400; }
    g.personState[0].task = 'watch'; g.people[0].guard = true; return { game: g }; });
} }`;
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(120000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() !== 'log' || m.text().startsWith('walkway')) console.log('console:', m.text()); });
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.evaluate(h => { const { store } = window.__cb, st = store.getState(); st.setQuality('medium'); window.__cb.game.getState().setSpeed(0); st.setTimeOfDay(h); st.setSeasonMode('summer'); st.setWeatherMode('clear'); }, hour);
  await page.evaluate(s => { new Function('cb', s)(window.__cb); }, yard);
  let n = 0, down = false, up = false, deckN = 0, shots = 0;
  await page.evaluate(() => { window.process_dbg = undefined; });
  if (process.env.DBG) console.log('PERIM', await page.evaluate(() => JSON.stringify(window.__cb.game.getState().game.perimeter.map(r => [r.kind, r.pts, r.gates]))));
  const cams = async (view, tx, ty, tz) => page.evaluate(async ([view, tx, ty, tz]) => {
    const cb = window.__cb;
    if (view === 'eye') { cb.cam.target.set(tx, ty + 0.12, tz); cb.cam.radius = 2.4; cb.cam.pitch = 0.12; cb.cam.yaw = -0.9; }
    else { cb.cam.target.set(tx, ty, tz); cb.cam.radius = 6; cb.cam.pitch = 0.85; cb.cam.yaw = 0.6; }
    for (let k = 0; k < 4; k++) await cb.qa.renderNow();
  }, [view, tx, ty, tz]);
  for (let t = 0; t < (process.env.DBG ? 500 : 120); t++) {
    const st = await page.evaluate(([down]) => {
      const cb = window.__cb, w = cb.world, p = w.family.positions()[0];
      if (!p) return null;
      if (down) cb.game.setState(s => { const g = structuredClone(s.game); g.personState[0].task = 'leisure'; return { game: g }; });
      const ag = [...w.family._agents.values()][0];
      return { x: p.x, z: p.z, y: p.y, gy: w.groundAt(p.x, p.z), dbg: ag ? JSON.stringify({ deck: ag.deck, nvia: ag.via.length, via: ag.via.slice(0, 4).map(v => v.map(n => n === undefined ? null : +n.toFixed(2))), sl: ag.stairLegs.length }) : '' };
    }, [down]);
    if (!st) { await new Promise(r => setTimeout(r, 500)); continue; }
    const rise = (st.y ?? st.gy) - st.gy;
    const phase = st.y === null ? (up ? 'down-ground' : 'ground') : rise > 0.3 ? (down ? 'down-deck' : 'deck') : (down ? 'down-stair' : 'stair');
    if (phase === 'deck') { up = true; if (++deckN > 8) down = true; }
    console.log(t, phase, st.x.toFixed(2), st.z.toFixed(2), rise.toFixed(3), process.env.DBG ? st.dbg : '');
    const want = !process.env.DBG && (phase === 'stair' || phase === 'down-stair' || (phase === 'ground' && t % 8 === 0) || (phase === 'deck' && deckN % 3 === 1) || (phase === 'down-deck' && t % 2 === 0) || (phase === 'down-ground' && shots < 40));
    if (want && shots < 40) {
      for (const view of ['eye', 'air']) { await cams(view, st.x, st.y ?? st.gy, st.z); await page.screenshot({ path: `${out}/${String(++n).padStart(3, '0')}-${view}-${phase}.png` }); shots++; }
    }
    if (phase === 'down-ground' && shots >= 36) break;
    await new Promise(r => setTimeout(r, process.env.DBG ? 400 : 150));
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
