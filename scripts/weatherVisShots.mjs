/**
 * Weather visuals QA (copy of weatherShots.mjs: day/dusk/night x aerial/eye at 1280x800): a built place (cabin, barn, palisade, a person) in each weather and disaster state, eye level + aerial.
 *   flock /tmp/cb.lock node scripts/weatherShots.mjs --scenes rain,snow --out /tmp/claude-0/weathervis/after [--q medium] [--region plains]
 * scenes: clear rain storm snow fire wildfire nuclear raid dust fog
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
const port = Number(opt('--port', 5391)), outDir = resolve(opt('--out', '/tmp/claude-0/weathervis/after')), qual = opt('--q', 'medium');
const scenes = opt('--scenes', 'rain').split(',');
const regionDef = opt('--region', 'plains');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
// scene: [mode, doy, region, extra]; hours: day, dusk (by season), night
const SC = {
  rain: ['rain', 292, null], storm: ['storm', 292, null], fog: ['fog', 292, null], snow: ['snow', 20, null],
  ice: ['rain', 20, null, 'ice'], heat: ['clear', 200, null, 'heat'], wind: ['overcast', 292, null, 'wind'], blizzard: ['snow', 20, null, 'blizzard'],
};
const times = opt('--times', 'day,dusk,night').split(',');
const HOURS = { day: 13, dusk: 17.6, night: 23 };
const DUSK_SUMMER = 19.6;
try {
  for (const name of scenes) {
    const [mode, doy, reg, extra] = SC[name];
    const region = reg ?? regionDef;
    await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=${region}${region === 'desert' ? '&lot=flat&relief=4&acres=40&lotseed=3&elev=300' : ''}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
    await page.evaluate(async ([q]) => {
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
    }, [qual]);
    await page.waitForTimeout(1500);
    for (const tn of times) {
      const hour = tn === 'dusk' && doy > 120 && doy < 270 ? DUSK_SUMMER : HOURS[tn];
      await page.evaluate(async ([name, mode, doy, hour, extra]) => {
        const cb = window.__cb, s = cb.store.getState();
        cb.qa.weather = true;
        s.setWeatherMode(mode); s.setSeasonMode(doy > 330 || doy < 80 ? 'winter' : doy < 270 ? 'summer' : 'fall'); s.setDayOfYear(doy); s.setTimeOfDay(hour);
        const season = doy < 80 ? 'winter' : doy < 270 ? 'summer' : 'fall';
        for (let i = 0; i < 16; i++) cb.weather.sim.update(5, season, hour, mode); cb.valley?.snap?.();
        if (extra === 'wind' || extra === 'blizzard') cb.weather.sim.out.wind = 1;
        // the severe-weather looks the sim's storms drive (game/atmosphere/threatLook.ts); a no-op on a build without the hook
        const TH = { ice: { mode: 'rain', k: 1, glaze: 1, wind: 0.25, heat: 0 }, heat: { mode: 'clear', k: 1, glaze: 0, wind: 0, heat: 1 }, blizzard: { mode: 'snow', k: 1, glaze: 0, wind: 0.95, heat: 0 }, wind: { mode: 'overcast', k: 1, glaze: 0, wind: 0.95, heat: 0 } };
        cb.qa.threat = TH[extra] ?? undefined;
        if (extra === 'ice' && cb.weather._glaze !== undefined) cb.weather._glaze = 1;
        if (extra === 'heat' && cb.weather._heat !== undefined) cb.weather._heat = 1;
        if (name === 'storm') cb.weather.qaStrike?.(undefined, 0);
      }, [name, mode, doy, hour, extra]);
      await page.waitForTimeout(800);
      const shot = async n => { await page.evaluate(() => window.__cb.qa.renderFull('medium')); await page.waitForTimeout(200); const f = `${outDir}/${name}-${tn}-${n}.png`; await page.screenshot({ path: f }); console.log(f); };
      await page.evaluate(() => { const { world, cam } = window.__cb, h = window.__home.cabin; cam.target.set(h[0] + 3, world.groundAt(h[0], h[1]), h[1]); cam.radius = 26; cam.pitch = 0.7; cam.yaw = 0.5; });
      await page.waitForTimeout(1500);
      console.log(name, tn, JSON.stringify(await page.evaluate(() => { const c = window.__cb; return { fogD: c.ws?.scene?.fog?.density, out: Object.fromEntries(Object.entries(c.weather.outputs).map(([k, v]) => [k, Math.round(v * 100) / 100])) }; })));
      await shot('aerial');
      // eye spot: try several candidates and keep the first whose lens has nothing solid (a crown, a trunk) within 3 units ahead
      console.log('eye', name, tn, await page.evaluate(async () => {
        const { world, cam, ws } = window.__cb, h = window.__home.cabin;
        const THREE = await import('/node_modules/three/build/three.module.js').catch(() => null);
        const [fx, fz] = world.openSpotNear(h[0] - 2.2, h[1] + 5, 0.5); world.qaFigure?.(fx, fz);
        const cands = [[-4, 9], [-6, 11], [-2, 12], [-8, 8], [0, 13], [-10, 10], [-5, 14]];
        let used = -1;
        for (let i = 0; i < cands.length; i++) {
          const [ex, ez] = world.openSpotNear(h[0] + cands[i][0], h[1] + cands[i][1], 0.8);
          cam.placeEye(ex, ez, h[0] + 3, h[1], 0.3); ws.camera.updateMatrixWorld(true);
          let clear = true;
          if (THREE) {
            const rc = new THREE.Raycaster(); rc.far = 3;
            for (const [dx, dy] of [[0, 0], [-0.8, 0], [0.8, 0], [0, 0.6], [0, -0.6], [-0.8, 0.6], [0.8, 0.6]]) {
              rc.setFromCamera({ x: dx, y: dy }, ws.camera);
              const hit = rc.intersectObjects(ws.scene.children, true).find(x => x.object.visible && x.object.isMesh && !x.object.userData?.type?.startsWith?.('weather') && x.object.material?.transparent !== true);
              if (hit) { clear = false; break; }
            }
          }
          used = i; if (clear) break;
        }
        return 'candidate ' + used + (THREE ? '' : ' (no raycast)');
      }));
      await page.waitForTimeout(500);
      await shot('eye');
      if (name === 'storm' && tn !== 'day') {
        await page.evaluate(() => { const d = new (window.__cb.ws.camera.position.constructor)(); window.__cb.ws.camera.getWorldDirection(d); window.__cb.weather.qaStrike(Math.atan2(d.z, d.x) + 0.3, 0.75); });
        await page.waitForTimeout(300);
        await shot('flash');
        await page.evaluate(() => { window.__cb.weather.qaHoldFlash = 0; });
      }
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
