// Land ladder frames: an expanded property (home + west forty + northwest forty bought), property line on.
//   flock /tmp/cb.lock node scripts/landLadderShots.mjs <outDir> [port=5991] [bought=2]
// Frames: aerial (property line), eye level with a person, and the Land tab (UI, hud visible).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5991), bought = Number(process.argv[4] || 2);
const W = 1280, H = 800;
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.9&looktier=high`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  const frames = async (n = 1) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); };
  const shot = async name => { await frames(3); await page.evaluate(() => { const p = window.__cb.qa.pose; if (p) window.__cb.ws.camera.position.set(p.x, p.y, p.z); }); await frames(2); await page.evaluate(() => window.__cb.qa.renderFull('high')); await page.screenshot({ path: `${out}/${name}.png` }); console.error('shot', name); };
  const info = await page.evaluate(async bought => {
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
    G.setState(s => { const g = structuredClone(s.game); g.money = 5_000_000; const names = ['the west forty', 'the northwest forty', 'the north forty'];
      names.slice(0, bought).forEach(n => { const p = g.land.parcels.find(q => q.name === n); if (p) { p.owner = 'you'; p.paid = 40000; } }); return { game: g }; });
    cb.store.getState().setTimeOfDay(13.5); cb.store.getState().setWeatherMode('clear'); cb.store.getState().setHudHidden(true);
    const mine = G.getState().game.land.parcels.filter(p => p.owner === 'you').map(p => ({ name: p.name, kind: p.kind, rect: p.rect }));
    return { home: cb.world.home, mine, camp: cb.world.camp };
  }, bought);
  console.error(JSON.stringify(info));
  await page.evaluate(() => window.__cb.store.getState().setShowBoundary?.(true));
  await frames(3);
  const xs = [info.home.x0, ...info.mine.map(m => m.rect.x0)], zs = [info.home.z0, ...info.mine.map(m => m.rect.z0)];
  const cx = (Math.min(...xs) + info.home.x1) / 2, cz = (Math.min(...zs) + info.home.z1) / 2;
  const pose = (e, l, fov = 55) => page.evaluate(([e, l, fov]) => { window.__cb.qa.pose = { x: e[0], y: e[1], z: e[2], lx: l[0], ly: l[1], lz: l[2], fov }; }, [e, l, fov]);
  const gy = (x, z) => page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [x, z]);
  await pose([cx + 20, 150, cz + 110], [cx, 0, cz], 50);
  await shot('aerial-property-line');
  // eye level: flattest spot on the bought west land near its outer edge; a person there, the camera 3 units off, looking along the line
  const spot = await page.evaluate(() => { const w = window.__cb.world; let best = null; for (let x = -62; x <= -40; x += 2) for (let z = 8; z <= 60; z += 2) { const h = w.groundAt(x, z), sl = Math.abs(w.groundAt(x + 3, z) - h) + Math.abs(w.groundAt(x, z + 3) - h) + Math.abs(w.groundAt(x - 3, z) - h) + Math.abs(w.groundAt(x, z - 3) - h); if (!best || sl < best.sl) best = { x, z, sl }; } return best; });
  console.error('spot', JSON.stringify(spot));
  const py = await gy(spot.x, spot.z);
  await page.evaluate(async ([x, z]) => { const cb = window.__cb, m = await import('/src/game/HomesteadWorld.ts'); const f = m.scaleFigure(x, z, cb.world.groundAt(x, z)); cb.ws.scene.add(f); }, [spot.x, spot.z]);
  await pose([spot.x + 4.5, (await gy(spot.x + 4.5, spot.z + 1.5)) + 0.26, spot.z + 1.5], [spot.x, py + 0.16, spot.z], 55);
  await shot('eye-person-bought-land');
  await pose([spot.x + 1.5, py + 0.26, spot.z], [spot.x - 40, py + 0.15, spot.z + 8], 62);
  await shot('eye-looking-out');
  await pose([info.home.x0 + 3, (await gy(info.home.x0 + 3, 30)) + 0.26, 30], [-60, (await gy(-60, 34)) + 0.1, 34], 62);
  await shot('eye-from-home-across');
  // the Land tab
  await page.evaluate(() => { window.__cb.store.getState().setHudHidden(false); window.__cb.game.getState().dismissCard?.(); });
  await page.getByRole('button', { name: /^Land/ }).first().click({ timeout: 8000 }).catch(e => console.error('land tab', e.message));
  await page.getByRole('button', { name: /Next door/ }).first().click({ timeout: 8000 }).catch(e => console.error('next door', e.message));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/hud-land-tab.png` });
  // buy one parcel through the UI to show the confirm text
  await page.evaluate(() => window.__cb.game.setState(s => { const g = structuredClone(s.game); const p = g.land.parcels.find(q => q.name === 'the north forty'); if (p) { p.forSale = true; } return { game: g }; }));
  await page.getByRole('button', { name: /^Buy 40 acres/ }).first().click({ timeout: 8000 }).catch(e => console.error('buy', e.message));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/hud-land-confirm.png` });
} finally { await browser.close(); vite.kill(); }
