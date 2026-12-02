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
  const info = await page.evaluate(() => { const cb = window.__cb, c = cb.world.camp; const st = cb.game.getState().game.structures.find(s => /^dome_/.test(s.kind)); return { camp: [c.x, c.z], dome: st ? [st.x, st.z, st.kind] : null, groundCamp: cb.world.groundAt(c.x, c.z) }; });
  console.error(JSON.stringify(info));
  const [cx, cz] = info.dome ? [info.dome[0], info.dome[1]] : info.camp;
  const g = await page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [cx, cz]);
  const figs = pts => page.evaluate(async pts => { const cb = window.__cb, m = await import('/src/game/HomesteadWorld.ts'); cb.__figs ??= []; for (const f of cb.__figs) cb.ws.scene.remove(f); cb.__figs = pts.map(([x, z]) => { const f = m.scaleFigure(x, z, cb.world.groundAt(x, z)); cb.ws.scene.add(f); return f; }); }, pts);
  const shotRaw = async name => { await frames(3); await page.evaluate(() => { const cb = window.__cb, p = cb.qa.pose; if (p) cb.ws.camera.position.set(p.x, p.y, p.z); cb.world._litNow = new Set(); cb.world._updateLights(0.3); }); await frames(2); await page.screenshot({ path: `${out}/${name}.png` }); console.error(name); };
  const pose = (e, l, fov) => page.evaluate(([e, l, fov]) => { window.__cb.qa.pose = { x: e[0], y: e[1], z: e[2], lx: l[0], ly: l[1], lz: l[2], fov }; }, [e, l, fov]);
  const pair = async (name, eye, look, fov, people) => {
    await figs(people);
    await set(`const s = cb.store.getState(); s.setBuildingView('full'); s.setWeatherMode('clear'); s.setTimeOfDay(13.5)`); await pose(eye, look, fov); await shotRaw(`${name}-day`);
    await set(`cb.store.getState().setTimeOfDay(21.5)`); await shotRaw(`${name}-night`);
  };
  const gy = (x, z) => page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [x, z]);
  // eye level: a person 4 units out, the eye at 0.26 above ground (5.2 ft), looking toward the compound
  const px = cx + 3.5, pz = cz + 5; const pg = await gy(px, pz);
  await pair('01-eye-person', [px - 2.2, pg + 0.27, pz + 2.2], [cx - 2, g + 0.3, cz - 1], 62, [[px, pz]]);
  await pair('02-oblique', [cx + 16, g + 11, cz + 22], [cx, g + 1, cz], 55, [[px, pz]]);
  await pair('03-overhead', [cx + 0.1, g + 34, cz + 6], [cx, g, cz], 55, []);
} finally { await browser.close(); srv.kill(); }
