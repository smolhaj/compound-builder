// Night readability frames (mountain showcase, Medium/High, lowrender): open ground with a person, forest floor, forest looking up, aerial, at
// dusk / midnight / deep night / dawn, on a new moon (the dark worst case) or a full moon.
//   node scripts/nightReadShots.mjs --out dir [--region pnw|appalachia|...] [--port 5981] [--q medium|high] [--size 1280x800] [--doy 107] [--weather clear|rain|snow|storm|fog] [--season summer|winter|...] [--frames open@23.5,forest@23.5,...]
// frame spec kind@hour[@tier[@dayOfYear[@WxH]]] (107 = new moon, 4 = full moon), kinds: yard (eye 3 units from the camp's picnic table, fire pit and tents), edge (eye at the forest edge looking along the tree line), pad (eye, downhill of the cabin pad), open (eye, person in view), forest (eye in the densest wood), up (looking up in the wood), aerial, cabin (eye at the house pad)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), outDir = resolve(opt('--out', 'nightframes')), q = opt('--q', 'medium'), doy = Number(opt('--doy', 107)), tag = opt('--tag', ''), region = opt('--region', 'pnw'), weather = opt('--weather', 'clear'), season = opt('--season', 'summer');
const [vw, vh] = opt('--size', '1280x800').split('x').map(Number);
const want = opt('--frames', 'open@20,open@23.5,open@3,open@5.7,forest@23.5,up@23.5,aerial@23.5,cabin@23.5').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&region=${region}&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__showcase, null, { timeout: 900000 });
  const rep = await page.evaluate(() => window.__showcase);
  if (rep.error) { console.error(rep.error); process.exit(2); }
  await page.evaluate(([d, w, se]) => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setTimeOfDay(10); store.getState().setWeatherMode(w); store.getState().setSeasonMode(se); store.getState().setDayOfYear(d); }, [doy, weather, season]);
  for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }
  let tierNow = q;
  const draw = async () => { for (let i = 0; i < 3; i++) await page.evaluate(qq => window.__cb.qa.renderFull(qq), tierNow); };
  const save = async name => { await draw(); const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png')); writeFileSync(`${outDir}/${name}.png`, Buffer.from(png.split(',')[1], 'base64')); console.error('shot', name); };
  await page.evaluate(() => {
    const cb = window.__cb, W = cb.world, c = W.camp, ts = W.treeSpecs.filter(t => Math.hypot(t.x - c.x, t.z - c.z) > 30); let best = null, bn = -1;
    for (let i = 0; i < ts.length; i += 7) { let n = 0; for (const u of ts) if (Math.hypot(u.x - ts[i].x, u.z - ts[i].z) < 3) n++; if (n > bn) { bn = n; best = ts[i]; } }
    window.__spot = best;
  });
  const pose = (kind, hour) => page.evaluate(([kind, hour]) => {
    const cb = window.__cb, W = cb.world, g = W.groundAt, c = W.camp; cb.store.getState().setTimeOfDay(hour); cb.qa.pose = null;
    if (kind === 'aerial') { const { cam } = cb; cb.qa.pose = null; cam.target.set(c.x, g(c.x, c.z), c.z); cam.radius = 60; cam.pitch = 0.9; cam.yaw = 0.6; return; }
    if (kind === 'yard') {   // the camp's picnic table, grill and benches (camp-local picnic 0.42,0.78; grill 0.9,0.6) from person height, the fire and tent behind
      const cs = Math.cos(c.rot), sn = Math.sin(c.rot), w = (lx, lz) => [c.x + lx * cs + lz * sn, c.z - lx * sn + lz * cs];
      const [ex, ez] = w(0.0, 1.55), [tx, tz] = w(0.62, 0.72), [cx, cz] = W.openSpotNear(ex, ez, 0.1);
      cb.qa.pose = { x: cx, y: g(cx, cz) + 0.2, z: cz, lx: tx, ly: g(tx, tz) + 0.1, lz: tz, fov: 60 }; return;
    }
    if (kind === 'edge') {   // the tree nearest the camp that has open ground on its camp side: stand 4 units out, look along the edge
      const ts = W.treeSpecs.filter(t => Math.hypot(t.x - c.x, t.z - c.z) > 14).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z)), t = ts[0];
      const dx = c.x - t.x, dz = c.z - t.z, dl = Math.hypot(dx, dz) || 1, [cx, cz] = W.openSpotNear(t.x + dx / dl * 4, t.z + dz / dl * 4, 0.2);
      cb.qa.pose = { x: cx, y: g(cx, cz) + 0.22, z: cz, lx: t.x - dz / dl * 3, ly: g(t.x, t.z) + 0.4, lz: t.z + dx / dl * 3, fov: 70 }; return;
    }
    if (kind === 'pad') {   // from the downhill side of the cabin's graded pad, looking at the cut under it
      const st = cb.game.getState().game.structures.find(t => /cabin/.test(t.kind)) ?? cb.game.getState().game.structures[0];
      let bx = 0, bz = 0, bl = 1e9; for (let a = 0; a < 16; a++) { const x = st.x + Math.cos(a * Math.PI / 8) * 5, z = st.z + Math.sin(a * Math.PI / 8) * 5, y = g(x, z); if (y < bl) { bl = y; bx = Math.cos(a * Math.PI / 8); bz = Math.sin(a * Math.PI / 8); } }
      const [cx, cz] = W.openSpotNear(st.x + bx * 7.5, st.z + bz * 7.5, 0.2);
      cb.qa.pose = { x: cx, y: g(cx, cz) + 0.3, z: cz, lx: st.x, ly: g(st.x, st.z) + 0.1, lz: st.z, fov: 65 }; return;
    }
    if (kind === 'open' || kind === 'cabin') {
      const ps = W.family.positions(); if (!ps.length) throw new Error('no people drawn'); const p = ps[0];
      const [cx, cz] = W.openSpotNear(p.x + (kind === 'cabin' ? 3.2 : 1.1), p.z + (kind === 'cabin' ? 3.2 : 1.1), 0.2);
      cb.qa.pose = { x: cx, y: g(cx, cz) + 0.22, z: cz, lx: p.x, ly: g(p.x, p.z) + 0.16, lz: p.z, fov: kind === 'cabin' ? 70 : 55 }; return;
    }
    const best = window.__spot, [cx, cz] = W.openSpotNear(best.x + 1.2, best.z, 0.2), up = kind === 'up';
    cb.qa.pose = up ? { x: cx, y: g(cx, cz) + 0.16, z: cz, lx: cx - 1.0, ly: g(cx, cz) + 1.56, lz: cz + 0.4, fov: 70 } : { x: cx, y: g(cx, cz) + 0.22, z: cz, lx: best.x - 1.5, ly: g(best.x, best.z) + 0.3, lz: best.z + 0.6, fov: 70 };
  }, [kind, hour]);
  let sizeNow = `${vw}x${vh}`;
  for (const k of want) {
    const [kind, h, t = q, d = String(doy), sz = `${vw}x${vh}`] = k.split('@');
    tierNow = t;
    if (sz !== sizeNow) { const [w, hh] = sz.split('x').map(Number); await page.setViewportSize({ width: w, height: hh }); sizeNow = sz; await page.waitForTimeout(400); }
    await page.evaluate(dd => window.__cb.store.getState().setDayOfYear(dd), Number(d));
    await pose(kind, Number(h));
    await save(`${tag}${kind}-${String(h).replace('.', '_')}-${t}-d${d}${sz === `${vw}x${vh}` ? '' : '-' + sz}`);
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
