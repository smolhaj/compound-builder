/**
 * Point-light count probe (lights99): the scene's visible point lights, the live shader programs and the time of the first night-fire frame.
 *   flock /tmp/cb.lock node scripts/lightProbe.mjs [--root .] [--out /tmp/claude-0/lights99/x] [--q medium] [--shots 1]
 * Software GL: compare the times between two runs on the same box, not against a GPU.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = resolve(opt('--root', '.')), port = Number(opt('--port', 5483)), qual = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/lights99/probe'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', [resolve(root, 'node_modules/vite/bin/vite.js'), '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const res = {};
try {
  await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=plains`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  const lights = () => page.evaluate(() => { const cb = window.__cb; let n = 0, on = 0; cb.ws.scene.traverseVisible(o => { if (o.isPointLight) { n++; if (o.intensity > 0) on++; } }); const pr = cb.qa.programs(); const rf = (cb.game.getState().game.raidFires ?? []).length; const fl = cb.ws.scene.getObjectByName('fire_light'); return { raidFires: rf, fire: fl ? { visible: fl.visible, intensity: +fl.intensity.toFixed(2) } : null, pointLights: n, lit: on, programs: pr.length, litPrograms: pr.filter(p => /POINT_LIGHTS\s*\d|NUM_POINT_LIGHTS/.test(p.keyHead) || /\b\d+\b/.test(p.keyHead)).length }; });
  await page.evaluate(async q => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    G.getState().setSpeed(0); cb.store.getState().setQuality(q);
    // (the tier is set for the page, so the per-frame logic, the fire light included, runs at it: renderFull alone would leave the fire light at the lowrender tier)
    if (cb.ws.quality !== q) { cb.ws.setGraphicsQuality(q); cb.world.setQuality(q); cb.weather.setQuality(q); }
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0); G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    const sp2 = cb.tool.findSpot('sheep_barn', sp[0] + 7, sp[1] + 1, 0); G.getState().plan('sheep_barn', sp2[0], sp2[1], 0);
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } return { game: g }; });
    window.__home = { cabin: sp, barn: sp2 };
    const s = cb.store.getState(); cb.qa.weather = true; s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(226);
  }, qual);
  await page.waitForTimeout(1500);
  const pose = async mode => page.evaluate(m => {
    const cb = window.__cb, h = window.__home.cabin, gr = cb.world.groundAt;
    if (m === 'eye') { const x = h[0] + 3, z = h[1] + 8; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: h[0] + 3.5, ly: gr(h[0], h[1]) + 1.0, lz: h[1], fov: 62 }; }
    else { cb.qa.pose = null; cb.cam.target.set(h[0] + 3, gr(h[0], h[1]), h[1]); cb.cam.radius = 26; cb.cam.pitch = 0.7; cb.cam.yaw = 0.5; }
  }, mode);
  const frame = async () => page.evaluate(async () => { const t = performance.now(); await window.__cb.qa.renderNow(); const gl = window.__cb.ws.renderer.getContext(); gl.finish(); return performance.now() - t; });
  const setHour = h => page.evaluate(hh => window.__cb.store.getState().setTimeOfDay(hh), h);
  const shot = async n => { await page.evaluate(async q => { for (let i = 0; i < 4; i++) await window.__cb.qa.renderNow(); }, qual); await page.screenshot({ path: `${outDir}/${n}.png` }); };
  await setHour(14); await pose('eye');
  for (let i = 0; i < 3; i++) await frame();
  res.frame3 = await lights();
  await shot('day-eye'); await pose('aerial'); await shot('day-aerial'); await pose('eye');
  await setHour(19.6); for (let i = 0; i < 6; i++) await frame();
  res.dusk = await lights();
  await shot('dusk-eye');
  await page.evaluate(async () => {
    const cb = window.__cb, G = cb.game; const { startFires } = await import('/src/sim/raidFire.ts');
    G.setState(st => { const g = structuredClone(st.game); startFires(g, g.structures.filter(x => /barn|cabin/.test(x.kind)).map(x => ({ structure: x.id, x: x.x, z: x.z }))); for (const f of g.raidFires ?? []) f.intensity = 0.8; return { game: g }; });
  });
  res.firstFireFrameMs = await frame();
  const later = []; for (let i = 0; i < 4; i++) later.push(Math.round(await frame()));
  res.laterFireFramesMs = later; res.firstFireFrameMs = Math.round(res.firstFireFrameMs);
  res.fireDusk = await lights();
  await shot('dusk-fire-eye'); await pose('aerial'); await shot('dusk-fire-aerial'); await pose('eye');
  await setHour(22); for (let i = 0; i < 6; i++) await frame();
  res.fireNight = await lights();
  await shot('night-fire-eye'); await pose('aerial'); await shot('night-fire-aerial');
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); vite.kill(); }
