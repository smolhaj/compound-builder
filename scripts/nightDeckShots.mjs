// Night frames of the wall-top deck and its stair foot (lamp pools, fx/lampPool.ts): the same walled yard as guardStairShots.mjs, still frames at the stair foot,
// on the deck and from above, then the guard on the stair. The stair and deck pools are found from the pool mesh itself.
//   node scripts/nightDeckShots.mjs <outDir> [port=5972] [width=1280] [height=800] [hour=23.5] [quality=medium] [doy=107]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5972), W = Number(process.argv[4] || 1280), H = Number(process.argv[5] || 800), tier = process.argv[7] || 'medium', doy = Number(process.argv[8] || 107), hour = Number(process.argv[6] || 23.5);
mkdirSync(out, { recursive: true });
const yard = `{ if (!window.__gs) { window.__gs = true;
  const G = cb.game, c = cb.world.camp, R = 9, x0 = c.x - R, x1 = c.x + R, z0 = c.z - R, z1 = c.z + R;
  G.getState().planRun('container_wall', [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], []);
  G.setState(s => { const g = structuredClone(s.game);
    for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = g.clock.t - 400; }
    g.utilities.lit = ['qa-lit'];   /* the deck lamps are lit with power (fenceLive) */ g.stock.rebar = 99; g.stock.roofing = 99; g.stock.hardware = 99; g.money = 90000;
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
  await page.evaluate(([h, q, d]) => { const { store } = window.__cb, st = store.getState(); st.setQuality(q); window.__cb.game.getState().setSpeed(0); st.setTimeOfDay(h); st.setSeasonMode('summer'); st.setWeatherMode('clear'); st.setDayOfYear(d); }, [hour, tier, doy]);
  await page.evaluate(s => { new Function('cb', s)(window.__cb); }, yard);
  for (let k = 0; k < 10; k++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(150); }
  // the pool quads of the deck run: the larger one is a stair foot, the smaller ones sit under deck lamps
  const quads = await page.evaluate(() => {
    const out = []; const W = window.__cb.world;
    for (const g of W._runGroups.values()) { const m = g.group.getObjectByName('lamppool'); if (!m) continue; const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 4) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y = 0; for (let k = 0; k < 4; k++) { x0 = Math.min(x0, p.getX(i + k)); x1 = Math.max(x1, p.getX(i + k)); z0 = Math.min(z0, p.getZ(i + k)); z1 = Math.max(z1, p.getZ(i + k)); y = p.getY(i + k); } out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, y, s: x1 - x0 }); } }
    return out;
  });
  console.log('pool quads', quads.length);
  const feet = quads.filter(q => q.s > 0.65), decks = quads.filter(q => q.s <= 0.65);
  const shoot = async (name, pose) => { await page.evaluate(p => { window.__cb.qa.pose = p; }, pose); for (let i = 0; i < 3; i++) await page.evaluate(qq => window.__cb.qa.renderFull(qq), tier); await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
  const f = feet[0], d = decks[0];
  if (f) {
    const cx = (await page.evaluate(() => window.__cb.world.camp.x)), cz = (await page.evaluate(() => window.__cb.world.camp.z));
    const dx = cx - f.x, dz = cz - f.z, dl = Math.hypot(dx, dz) || 1;   // toward the yard middle (the stair foot is inside the wall)
    const gy = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [f.x + dx / dl * 2.6, f.z + dz / dl * 2.6]);
    await shoot('foot-eye', { x: f.x + dx / dl * 2.6, y: gy + 0.22, z: f.z + dz / dl * 2.6, lx: f.x, ly: f.y + 0.25, lz: f.z, fov: 60 });
    await shoot('foot-wide', { x: f.x + dx / dl * 5, y: gy + 0.25, z: f.z + dz / dl * 5, lx: f.x, ly: f.y + 0.3, lz: f.z, fov: 60 });
    await page.evaluate(([x, y, z]) => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(x, y, z); cb.cam.radius = 6; cb.cam.pitch = 0.85; cb.cam.yaw = 0.6; }, [f.x, f.y, f.z]);
    for (let i = 0; i < 3; i++) await page.evaluate(qq => window.__cb.qa.renderFull(qq), tier);
    await page.screenshot({ path: `${out}/foot-air.png` });
  }
  if (d) {
    const cx = (await page.evaluate(() => window.__cb.world.camp.x)), cz = (await page.evaluate(() => window.__cb.world.camp.z));
    const dx = cx - d.x, dz = cz - d.z, dl = Math.hypot(dx, dz) || 1;
    const gy = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [d.x + dx / dl * 4, d.z + dz / dl * 4]);
    await shoot('deck-eye', { x: d.x + dx / dl * 4, y: gy + 0.22, z: d.z + dz / dl * 4, lx: d.x, ly: d.y + 0.1, lz: d.z, fov: 60 });
    await shoot('deck-up', { x: d.x + dx / dl * 1.6, y: d.y + 0.2, z: d.z + dz / dl * 1.6, lx: d.x - dx / dl * 1, ly: d.y + 0.05, lz: d.z - dz / dl * 1, fov: 70 });
    await page.evaluate(([x, y, z]) => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(x, y, z); cb.cam.radius = 8; cb.cam.pitch = 0.8; cb.cam.yaw = 0.6; }, [d.x, d.y, d.z]);
    for (let i = 0; i < 3; i++) await page.evaluate(qq => window.__cb.qa.renderFull(qq), tier);
    await page.screenshot({ path: `${out}/deck-air.png` });
  }
  // the guard on the stair and the deck (person for scale), as guardStairShots
  let got = 0;
  for (let t = 0; t < 140 && got < 4; t++) {
    const st = await page.evaluate(() => { const w = window.__cb.world, p = w.family.positions()[0]; return p ? { x: p.x, z: p.z, y: p.y, gy: w.groundAt(p.x, p.z) } : null; });
    if (st && st.y !== null && st.y - st.gy > 0.12) {
      await page.evaluate(async ([x, y, z]) => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(x, y + 0.12, z); cb.cam.radius = 2.4; cb.cam.pitch = 0.12; cb.cam.yaw = -0.9; for (let k = 0; k < 4; k++) await cb.qa.renderNow(); }, [st.x, st.y, st.z]);
      await page.screenshot({ path: `${out}/guard-${++got}.png` }); console.log('shot guard', got, (st.y - st.gy).toFixed(2));
    }
    await new Promise(r => setTimeout(r, 400));
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
