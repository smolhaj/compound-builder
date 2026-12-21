/**
 * Sweep gallery: per region and season, a built-up start (cabin, workshop, barn) with the HUD on and off, weather, a person for scale and a close-up.
 *   flock /tmp/cb.lock node scripts/sweepWeather.mjs --out /tmp/claude-0/sweep5/wx [--port 5710] [--w 1280 --h 800] [--only region,...]
 * Frames are never committed.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5710)), outDir = resolve(opt('--out', '/tmp/claude-0/sweep5/wx'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
mkdirSync(outDir, { recursive: true });
const STARTS = [
  { id: 'mw-winter-snow', region: 'mountain_west', season: 'winter', weather: 'snow', hour: 14 },
  { id: 'ap-winter-willow', region: 'appalachia', season: 'winter', weather: 'snow', hour: 14, willow: true },
  { id: 'um-winter-willow', region: 'upper_midwest', season: 'winter', weather: 'snow', hour: 14, willow: true },
  { id: 'mw-winter-dusk', region: 'mountain_west', season: 'winter', weather: 'snow', hour: 17.3 },
  { id: 'um-spring-rain', region: 'upper_midwest', season: 'spring', weather: 'rain', hour: 16 },
  { id: 'ap-fall-fog', region: 'appalachia', season: 'fall', weather: 'fog', hour: 9 },
  { id: 'pnw-summer-storm', region: 'pnw', season: 'summer', weather: 'storm', hour: 17.5 },
];
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const S of STARTS) {
    if (only && !only.some(o => S.id.includes(o))) continue;
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.setDefaultTimeout(600000);
    page.on('pageerror', e => console.error('pageerror:', e.message.slice(0, 200)));
    await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.8&region=${S.region}&acres=40&lotseed=5&looktier=high`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 600000 });
    const info = await page.evaluate(async S => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
      G.setState(s => ({ game: { ...s.game, money: 5_000_000 } }));
      const placed = [];
      for (const [k, dx, dz] of [['timber_cabin', 8, 0], ['workshop', -8, 4], ['barn', 0, -12]]) { const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0, 4); if (sp) { G.getState().plan(k, sp[0], sp[1], 0); placed.push([k, sp[0], sp[1]]); } }
      G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; } g.utilities.lit = ['x']; g.disaster.kind = null; g.disaster.phase = 'peace'; return { game: g }; });
      const st = cb.store.getState(); st.setQuality('medium'); st.setSeasonMode(S.season); st.setWeatherMode(S.weather); st.setTimeOfDay(S.hour); cb.qa.weather = true;
      return { placed, camp: [c.x, c.z] };
    }, S);
    console.error(S.id, JSON.stringify(info));
    // the weather and season ease in over rendered frames: draw 40 cheap ones, then a full one
    // the weather layer and the valley fog ease in over real seconds: step them (as scripts/lookPresets.mjs does)
    await page.evaluate(S => { const { weather, valley } = window.__cb; if (!weather?.sim) return; for (let i = 0; i < 16; i++) weather.sim.update(5, S.season === 'summer' ? 'summer' : S.season === 'winter' ? 'winter' : 'fall', S.hour, S.weather); valley?.snap?.(); }, S);
    const draw = async () => { for (let i = 0; i < Number(process.env.WXFRAMES ?? 12); i++) await page.evaluate(() => window.__cb.qa.renderNow()); for (let i = 0; i < 2; i++) await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(300); };
    const SHOTS = process.env.SHOTS ? process.env.SHOTS.split(',') : null;   // SHOTS=hud shoots only the frames whose name starts with one of these
    const shot = async (n, hud) => { if (SHOTS && !SHOTS.some(k => n.startsWith(k))) return; await draw(); const f = `${outDir}/${S.id}-${n}-${W}x${H}.png`; if (hud) await page.screenshot({ path: f }); else { const png = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png')); (await import('node:fs')).writeFileSync(f, Buffer.from(png.split(',')[1], 'base64')); } console.error('shot', S.id, n); };
    const [cx, cz] = info.camp;
    // aerial
    await page.evaluate(([cx, cz]) => { const { cam, world } = window.__cb; window.__cb.qa.pose = null; cam.target.set(cx, world.groundAt(cx, cz), cz); cam.radius = 36; cam.pitch = 0.6; cam.yaw = 0.5; }, [cx, cz]);
    await shot('aerial', false);   // (weather stays clear here: it eases in over real time, so weather frames come from scripts/shots.mjs weather)
    if (S.willow) {   // a shore willow in snow: aim two cameras (an aerial and an eye-level frame) at the first willow the water edge planted
      const wp = await page.evaluate(() => { const w = window.__cb.world; let m = null; (w._ws ?? w.ws)?.scene?.traverse(o => { if (o.name === 'water_willows') m = o; }); if (!m) return null; const mm = new (m.matrixWorld.constructor)(); m.getMatrixAt(0, mm); const e = mm.elements; return [e[12], e[13], e[14]]; });
      console.error(S.id, 'willow', JSON.stringify(wp));
      if (wp) {
        await page.evaluate(([x, y, z]) => { const { cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(x, y + 0.6, z); cam.radius = 7; cam.pitch = 0.4; cam.yaw = 0.8; }, wp);
        await shot('willow-near', false);
        await page.evaluate(([x, y, z]) => { const { cam } = window.__cb; cam.target.set(x, y + 0.6, z); cam.radius = 20; cam.pitch = 0.5; cam.yaw = 2.2; }, wp);
        await shot('willow-wide', false);
      }
    }
    // eye level with a person (a figure planted by the QA hook), then a close-up of the same figure
    const fig = await page.evaluate(([cx, cz]) => { const w = window.__cb.world; const [fx, fz] = w.openSpotNear(cx + 2.5, cz + 2.5, 0.6); w.qaFigure(fx, fz); const [ex, ez] = w.openSpotNear(fx - 2.4, fz + 1.4, 0.6); window.__cb.qa.pose = null; window.__cb.cam.placeEye(ex, ez, fx, fz, 0.42); return [fx, fz]; }, [cx, cz]);
    await shot('eye-person', false);
    await page.evaluate(([fx, fz]) => { const w = window.__cb.world; const [ex, ez] = w.openSpotNear(fx - 0.8, fz + 0.5, 0.2); window.__cb.cam.placeEye(ex, ez, fx, fz, 0.2); }, fig);
    await shot('person-closeup', false);
    // HUD on: eye level, then a drawer open
    await page.evaluate(([cx, cz]) => { const { cam, world } = window.__cb; window.__cb.qa.pose = null; cam.target.set(cx, world.groundAt(cx, cz), cz); cam.radius = 22; cam.pitch = 0.35; cam.yaw = 0.7; }, [cx, cz]);
    await shot('hud', true);
    for (const id of ['supplies', 'family']) {
      const b = page.locator(`[data-testid="bar-${id}"]`).first();
      if (await b.count()) { await b.click(); await page.waitForTimeout(300); await shot(`hud-${id}`, true); await b.click(); await page.waitForTimeout(150); }
    }
    await page.close();
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
