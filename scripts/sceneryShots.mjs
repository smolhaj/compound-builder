/**
 * Scenery QA: a small furnished, lit homestead seen by night (2 AM and 10 PM, eye and aerial), and the county road at eye level by day and night, with a person for scale.
 *   flock /tmp/cb.lock node scripts/sceneryShots.mjs --out /tmp/claude-0/scenery [--q medium] [--region mountain_west] [--only night,road] [--w 1280 --h 800] [--port 5563]
 * Frames are drawn on request (?lowrender, the tier set for the page). Frames are never committed.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5563)), outDir = resolve(opt('--out', '/tmp/claude-0/scenery')), qual = opt('--q', 'medium'), region = opt('--region', 'mountain_west');
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800)), only = opt('--only', 'night,road').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
try {
  await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=${region}`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  console.log(JSON.stringify(await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    G.setState(s => ({ game: { ...s.game, money: 400000 } }));
    const at = [['timber_cabin', 0, 0], ['cottage', 8, 1], ['sheep_barn', -8, 2], ['garden', 3, 8]], ids = [];
    let p0 = null;
    for (const [k, dx, dz] of at) { const b = p0 ?? [c.x, c.z], sp = cb.tool.findSpot(k, b[0] + dx, b[1] + dz, 0); if (!sp) continue; p0 ??= sp; G.getState().plan(k, sp[0], sp[1], 0); const st = G.getState().game.structures.at(-1); ids.push([k, st?.id, sp[0], sp[1]]); }
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; } return { game: g }; });
    for (const [k, id] of ids) if (/cabin|cottage/.test(k)) G.getState().furnishAll(id);
    window.__home = p0; cb.store.setState({ hudHidden: true });
    return { ids, camp: [c.x, c.z] };
  })));
  await page.waitForTimeout(2500);
  const time = h => page.evaluate(h => { const s = window.__cb.store.getState(); s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(200); s.setTimeOfDay(h);
    const late = h >= 23 || h < 5;   // (the clock is held, so the household is put to bed by hand)
    window.__cb.game.setState(st => ({ game: { ...st.game, personState: st.game.personState.map(p => ({ ...p, task: late ? 'sleep' : 'leisure' })), clock: { ...st.game.clock, t: Math.floor(st.game.clock.t) + ((h - 12 + 24) % 24) / 24, speed: 0 } } })); }, h);
  const orbit = (r, pitch, yaw = 0.5) => page.evaluate(([r, pitch, yaw]) => { const { world, cam, qa } = window.__cb, h = window.__home; qa.pose = null; cam.target.set(h[0] + 2, world.groundAt(h[0], h[1]), h[1] + 1); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [r, pitch, yaw]);
  const pose = js => page.evaluate(new Function('const cb = window.__cb, w = cb.world, gr = w.groundAt, h = window.__home;' + js));
  const shot = async n => {
    await page.evaluate(async q => { const cb = window.__cb; if (cb.ws.quality !== q) { cb.ws.setGraphicsQuality(q); cb.world.setQuality(q); cb.weather.setQuality(q); } for (let i = 0; i < 5; i++) await cb.qa.renderNow(); }, qual);
    await page.waitForTimeout(900);
    await page.evaluate(async () => { for (let i = 0; i < 3; i++) await window.__cb.qa.renderNow(); });
    await page.screenshot({ path: `${outDir}/${n}.png` }); console.log(`${outDir}/${n}.png`);
  };
  const eyeCabin = `const x = h[0] + 1.6, z = h[1] + 4.6; w.qaFigure?.(h[0] + 1.5, h[1] + 2.9); cb.qa.pose = { x, y: gr(x, z) + 0.3, z, lx: h[0], ly: gr(h[0], h[1]) + 0.35, lz: h[1], fov: 58 };`;
  if (only.includes('night')) for (const [hn, h] of [['2am', 2], ['10pm', 22]]) {
    await time(h);
    await orbit(34, 0.75); await shot(`night-${hn}-aerial`);
    if (h === 2) { await orbit(64, 1.0); await shot(`night-${hn}-high`); }
    await pose(eyeCabin); await shot(`night-${hn}-eye`);
    console.log('LIT', JSON.stringify(await page.evaluate(() => { const o = []; window.__cb.ws.scene.traverse(m => { if (m.material?.name?.startsWith?.('glow') || /glow_|spill_/.test(m.name)) o.push(m.name + ':' + m.visible); }); return [...new Set(o)].slice(0, 30); })));
  }
  if (only.includes('road')) for (const [hn, h] of [['noon', 13], ['late', 18], ['night', 23]]) {
    await time(h);
    await pose(`const z0 = (w.home.z0 + w.home.z1) / 2 + 9; window.__rz = z0; const rx = w.county.x(z0); const [ex, ez] = w.openSpotNear(rx - 2.4, z0 - 2, 0.3); cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.28, z: ez, lx: rx + 1.2, ly: gr(rx, z0 + 6) + 0.1, lz: z0 + 7, fov: 62 }; if (!window.__fig) { window.__fig = 1; w.qaCountyFigure(z0 + 4, -0.9); }`); await shot(`road-${hn}-verge`);
    if (h === 23) continue;
    await pose(`const z0 = window.__rz, rx = w.county.x(z0); const [ex, ez] = w.openSpotNear(rx - 7, z0 - 1, 0.5); cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.3, z: ez, lx: rx, ly: gr(rx, z0) + 0.1, lz: z0 + 1, fov: 62 };`); await shot(`road-${hn}-lot`);
    await pose(`const z0 = window.__rz, rx = w.county.x(z0); cb.qa.pose = { x: rx - 0.1, y: gr(rx, z0 - 3) + 0.32, z: z0 - 3, lx: w.county.x(z0 + 12), ly: gr(rx, z0 + 12) + 0.15, lz: z0 + 12, fov: 62 };`); await shot(`road-${hn}-along`);
    await pose(`const c = w.camp, x = c.x + 3, z = c.z + 3; cb.qa.pose = { x, y: gr(x, z) + 0.3, z, lx: x + 20, ly: gr(x, z) + 0.2, lz: z + 6, fov: 62 };`); await shot(`road-${hn}-camp`);
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
