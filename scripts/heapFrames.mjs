// Before/after frames for the heap work: a perfBudget scene shot at eye level (with a scale figure), from above, day and night.
//   node scripts/heapFrames.mjs <outDir> --scene mountain|dome_arcology [--root checkoutDir] [--port 4310] [--tier high]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2); const out = args[0]; const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const scene = opt('--scene', 'mountain'), port = Number(opt('--port', 4310)), tier = opt('--tier', 'high'), dist = opt('--dist', '');
const sc = JSON.parse(readFileSync(new URL('./perfBudget.json', import.meta.url), 'utf8')).scenes[scene];
mkdirSync(out, { recursive: true });
// the dev server (the QA hooks import /src modules); --root picks the checkout (the baseline worktree for the before frames)
const srv = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { cwd: opt('--root', process.cwd()), stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } }); page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?${sc.query}&lowrender=0.9&looktier=${tier}`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 600000 });
  await page.waitForFunction(() => window.__showcase, null, { polling: 300 });
  const frames = async n => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); };
  const set = js => page.evaluate(js => new Function('cb', js)(window.__cb), js);
  await frames(3);
  const info = await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp; const S = cb.game.getState().game.structures, st = S.find(s => /^dome_/.test(s.kind)) ?? S.find(s => /house|cabin|lodge|manor/.test(s.kind)) ?? S[0]; return { camp: [c.x, c.z], dome: st && /^dome_/.test(st.kind) ? [st.x, st.z, st.kind] : null, any: st ? [st.x, st.z, st.kind] : null, groundCamp: cb.world.groundAt(c.x, c.z) }; });
  console.error(JSON.stringify(info));
  const [cx, cz] = info.dome ? [info.dome[0], info.dome[1]] : (info.any ?? info.camp);
  const g = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [cx, cz]);
  const figs = pts => page.evaluate(async pts => { const cb = window.__cb, m = await import('/src/game/HomesteadWorld.ts'); cb.__figs ??= []; for (const f of cb.__figs) cb.ws.scene.remove(f); cb.__figs = pts.map(([x, z]) => { const f = m.scaleFigure(x, z, cb.world.groundAt(x, z)); cb.ws.scene.add(f); return f; }); }, pts);
  const shotRaw = async name => { await frames(3); await page.evaluate(() => { const cb = window.__cb, p = cb.qa.pose; if (p) cb.ws.camera.position.set(p.x, p.y, p.z); cb.world._litNow = new Set(); cb.world._updateLights(0.3); }); await frames(2); await page.screenshot({ path: `${out}/${name}.png` }); console.error(name); };
  const pose = (e, l, fov) => page.evaluate(([e, l, fov]) => { window.__cb.qa.pose = { x: e[0], y: e[1], z: e[2], lx: l[0], ly: l[1], lz: l[2], fov }; }, [e, l, fov]);
  const pair = async (name, eye, look, fov, people) => {
    await figs(people);
    await set(`const s = cb.store.getState(); s.setBuildingView('full'); s.setWeatherMode('clear'); s.setTimeOfDay(13.5)`); await pose(eye, look, fov); await shotRaw(`${name}-day`);
    await set(`cb.store.getState().setTimeOfDay(21.5)`); await shotRaw(`${name}-night`);
  };
  // eye-level camera that is not inside anything (from scripts/showcase.mjs)
  const eyeAt = (look, bearing, radii, eyeH, lookH = 0.25) => page.evaluate(([look, bearing, radii, eyeH, lookH]) => {
  const cb = window.__cb, T = cb.THREE, w = cb.world, scene = cb.ws.scene, rc = new T.Raycaster();
  const cands = [];
  for (const r of radii) for (let k = 0; k < 16; k++) { const a = bearing + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 9); cands.push([look[0] + Math.cos(a) * r, look[1] + Math.sin(a) * r]); }
  const meshes = [];
  scene.traverse(o => { if (o.isMesh && o.visible && o.geometry && o.material && !Array.isArray(o.material) && o.material.opacity !== 0) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 80) meshes.push(o); } });
  // every mesh counts from both sides while we look for walls the eye might be inside of
  const sides = meshes.map(m => m.material.side); meshes.forEach(m => { m.material.side = T.DoubleSide; });
  const solid = h => h.object.material.opacity > 0.5 || h.object.material.opacity === undefined;
  const backFace = (h, dir) => { if (!h.face) return false; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); return n.dot(dir) > 0.02; };
  let picked = null;
  for (const [x, z] of cands) {
    const eye = new T.Vector3(x, w.groundAt(x, z) + eyeH, z), tgt = new T.Vector3(look[0], w.groundAt(look[0], look[1]) + lookH, look[1]);
    const d = tgt.clone().sub(eye), dist = d.length(); d.normalize();
    let ok = true;
    for (const dir of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]]) {
      const v = new T.Vector3(...dir).normalize(); rc.set(eye, v); rc.far = 3;
      const hit = rc.intersectObjects(meshes, false).find(solid);
      if (hit && (hit.distance < 0.35 || backFace(hit, v))) { ok = false; break; }
    }
    if (!ok) continue;
    rc.set(eye, d); rc.far = dist;
    const hits = rc.intersectObjects(meshes, false).filter(solid);
    if (hits.length && hits[0].distance < dist * 0.8) continue;
    picked = [x, z]; break;
  }
  meshes.forEach((m, i) => { m.material.side = sides[i]; });
  if (picked) cb.cam.placeEye(picked[0], picked[1], look[0], look[1], eyeH);
  return picked;
}, [look, bearing, radii, eyeH, lookH]);
  const gy = (x, z) => page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [x, z]);
  // eye level (0.3 above the ground, about 6 ft): a clear spot round the main building (or the dome's middle), a person standing between
  const lodge = await page.evaluate(() => { const S = window.__cb.game.getState().game.structures; const l = S.find(s => s.kind === 'lodge'); return l ? [l.x, l.z] : null; });
  const [lx, lz] = info.dome ? [cx, cz] : (lodge ?? [cx, cz]);
  const eyeShot = async (name, bearing, radii) => {
    await set(`const s = cb.store.getState(); s.setBuildingView('full'); s.setWeatherMode('clear'); s.setTimeOfDay(13.5); cb.qa.pose = null`);
    const spot = await eyeAt([lx, lz], bearing, radii, 0.3, 0.3); console.error('eye spot', JSON.stringify(spot));
    if (!spot) return;
    await figs([[lx + (spot[0] - lx) * 0.4, lz + (spot[1] - lz) * 0.4]]);
    await set(`cb.qa.pose = null`); await shotRaw(`${name}-day`);
    await set(`cb.store.getState().setTimeOfDay(21.5)`); await shotRaw(`${name}-night`);
  };
  await eyeShot('01-eye-person', Number(process.env.BEARING ?? 0.9), process.env.RADII ? process.env.RADII.split(',').map(Number) : info.dome ? [8, 10, 6] : [5, 6.5, 4]);
  if (process.env.ONLY === 'eye') throw new Error('only eye');
  await pair('02-oblique', [cx + 16, g + 11, cz + 22], [cx, g + 1, cz], 55, [[cx + 3.5, cz + 5]]);
  await pair('03-overhead', [cx + 0.1, g + 34, cz + 6], [cx, g, cz], 55, []);
} finally { await browser.close(); srv.kill(); }
