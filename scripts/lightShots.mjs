/**
 * Lighting / sky / post QA (gfx-light-1): a built place (cabin, barn, palisade, a person) in each weather and disaster state, eye level + aerial.
 *   flock /tmp/cb.lock node scripts/lightShots.mjs --scenes noon,golden --out /tmp/claude-0/gfx/light/after [--q medium] [--region plains]
 * scenes: sunrise noon golden dusk night moonrise storm stormnight snow snownight fog rain smoke fire wildfire
 * Always ?lowrender (frames drawn on request with renderFull).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5471)), outDir = resolve(opt('--out', '/tmp/claude-0/gfx/light/after')), qual = opt('--q', 'medium');
const scenes = opt('--scenes', 'rain').split(',');
const regionDef = opt('--region', 'plains');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
// scene: [weather mode, doy, hour, region, fire setup]

const SC = {
  sunrise: ['clear', 226, 6.0, null], noon: ['clear', 226, 12.5, null], golden: ['clear', 226, 18.7, null], dusk: ['clear', 226, 20.0, null],
  night: ['clear', 226, 23, null], moonrise: ['clear', 226, 21.2, null], storm: ['storm', 160, 15, null], stormnight: ['storm', 160, 22, null],
  snow: ['snow', 20, 11, null], snownight: ['snow', 20, 22, null], fog: ['fog', 288, 7, null], rain: ['rain', 292, 14, null],
  smoke: ['clear', 226, 15, null], fire: ['clear', 226, 21, null], wildfire: ['clear', 226, 17, null],
};
try {
  for (const name of scenes) {
    const [mode, doy, hour, reg] = SC[name];
    const region = reg ?? regionDef;
    await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=${region}${region === 'desert' ? '&lot=flat&relief=4&acres=40&lotseed=3&elev=300' : ''}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
    await page.evaluate(async ([q, name]) => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp;
      G.getState().setSpeed(0); cb.store.getState().setQuality(q);
      const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
      G.getState().plan('timber_cabin', sp[0], sp[1], 0);
      const sp2 = cb.tool.findSpot('sheep_barn', sp[0] + 7, sp[1] + 1, 0);
      G.getState().plan('sheep_barn', sp2[0], sp2[1], 0);
      const h = 11;
      G.getState().planRun('log_palisade', [[sp[0] - h, sp[1] - h], [sp[0] + h + 6, sp[1] - h], [sp[0] + h + 6, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]], [], 0);
      G.setState(s => {
        const g = structuredClone(s.game);
        for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; }
        for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
        return { game: g };
      });
      window.__home = { cabin: sp, barn: sp2 };
    }, [qual, name]);
    await page.waitForTimeout(1500);
    await page.evaluate(async ([name, mode, doy, hour]) => {
      const cb = window.__cb, G = cb.game, s = cb.store.getState();
      cb.qa.weather = true;
      s.setWeatherMode(mode); s.setSeasonMode(doy > 330 || doy < 80 ? 'winter' : doy < 170 ? 'summer' : doy < 270 ? 'summer' : 'fall'); s.setDayOfYear(doy); s.setTimeOfDay(hour);
      const stepW = (m, season) => { for (let i = 0; i < 16; i++) cb.weather.sim.update(5, season, hour, m); cb.valley?.snap?.(); };
      stepW(mode, doy < 80 ? 'winter' : doy < 270 ? 'summer' : 'fall');
      const { startFires } = await import('/src/sim/raidFire.ts');
      if (name === 'fire' || name === 'smoke') {
        G.setState(st => { const g = structuredClone(st.game); startFires(g, g.structures.filter(x => /barn|cabin/.test(x.kind)).map(x => ({ structure: x.id, x: x.x, z: x.z }))); for (const f of g.raidFires ?? []) f.intensity = name === 'smoke' ? 0.95 : f.structure === g.structures[0].id ? 0.45 : 0.75; return { game: g }; });
      }
      if (name === 'wildfire') {
        G.setState(st => { const g = structuredClone(st.game); g.disaster.kind = 'wildfire'; g.disaster.phase = 'survival'; g.disaster.hitAt = g.clock.t - 1; return { game: g }; });
      }
    }, [name, mode, doy, hour]);
    await page.waitForTimeout(800);
    const shot = async n => { if (opt('--manual', null)) { await page.evaluate(async q => { const cb = window.__cb; if (cb.ws.quality !== q) { cb.ws.setGraphicsQuality(q); cb.world.setQuality(q); cb.weather.setQuality(q); } for (let i = 0; i < 3; i++) await cb.qa.renderNow(); }, opt('--manual', null)); } else await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(200); const f = `${outDir}/${name}-${n}.png`; await page.screenshot({ path: f }); console.log(f); };
    const tick = async n => { await page.waitForTimeout(n * 100); };
    await page.evaluate(() => { const { world, cam } = window.__cb, h = window.__home.cabin; cam.target.set(h[0] + 3, world.groundAt(h[0], h[1]), h[1]); cam.radius = 26; cam.pitch = 0.7; cam.yaw = 0.5; });
    await tick(30);
    if (opt('--pre', null)) await page.evaluate('(() => { const cb = window.__cb; ' + opt('--pre', null) + ' })()');
    await shot('aerial');
    if (opt('--probe', null) && opt('--probeAt', 'aerial') === 'aerial') console.log('PROBE', JSON.stringify(await page.evaluate('(() => { const cb = window.__cb; return (' + opt('--probe', null) + '); })()') ?? null));
    await page.evaluate(() => { const { world, cam } = window.__cb, h = window.__home.cabin; const [ex, ez] = world.openSpotNear(h[0] - 4, h[1] + 9, 0.8); const [fx, fz] = world.openSpotNear(h[0] - 2.2, h[1] + 5, 0.5); world.qaFigure?.(fx, fz); cam.placeEye(ex, ez, h[0] + 3, h[1], 0.3); });
    await tick(5);
    await shot('eye');
    if (opt('--probe', null) && opt('--probeAt', 'aerial') === 'eye') console.log('PROBE', JSON.stringify(await page.evaluate('(() => { const cb = window.__cb; return (' + opt('--probe', null) + '); })()') ?? null));
    if (!opt('--nosun', null)) {
      console.log('INFO', JSON.stringify(await page.evaluate(() => { const w = window.__cb.ws; return { sun: w._sunDir.toArray().map(v => +v.toFixed(2)), sunI: +w._sunLight.intensity.toFixed(2), shI: w._sunLight.shadow.intensity, shOn: w.renderer.shadowMap.enabled, shMap: w._sunLight.shadow.mapSize.x, focus: w._shadowFocus, q: w._quality, tm: w.renderer.toneMappingExposure }; })));
      await page.evaluate(() => { const { world, cam, ws } = window.__cb, h = window.__home.cabin; const d = ws._sunDir; const [ex, ez] = world.openSpotNear(h[0] - 4, h[1] + 9, 0.8); cam.placeEye(ex, ez, ex + d.x * 40, ez + d.z * 40, 0.55); });
      await tick(5);
      await shot('sun');
    }
    await shot('eye');
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
