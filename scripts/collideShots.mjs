/**
 * Collision look sweep: a finished mountain-showcase compound (walls, gate, towers, moat) on a region, then aerial and eye-level frames (a person for scale) at the
 * places where things meet: a footpath beside a house, the gate, a tower foot, the wall corner, the camp, the creek, the moat. Looks: noon, dusk, night, winter, fall, rain.
 *   flock /tmp/cb.lock node scripts/collideShots.mjs --out /tmp/claude-0/collide --scenes pnw:7,ozarks:3 [--looks noon,night] [--port 5871]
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
const port = Number(opt('--port', 5871)), outDir = resolve(opt('--out', '/tmp/claude-0/collide'));
const scenes = opt('--scenes', 'pnw:7').split(',').map(s => s.split(':'));
const LOOKS = {
  noon: { tod: 12.5, doy: 200, season: 'summer', mode: 'clear' },
  dusk: { tod: 19.2, doy: 200, season: 'summer', mode: 'clear' },
  night: { tod: 23, doy: 200, season: 'summer', mode: 'clear' },
  winter: { tod: 12, doy: 20, season: 'winter', mode: 'snow' },
  fall: { tod: 15, doy: 290, season: 'fall', mode: 'clear' },
  rain: { tod: 11, doy: 292, season: 'fall', mode: 'rain' },
};
// the weather outputs each mode eases toward (copied from regionSweep.mjs): set them or the winter look shows bare trees on green ground
const TARGET = {
  clear: { cloud: 0, cumulus: 0.12, cirrus: 0.25, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.2, wetness: 0, snowCover: 0 },
  rain: { cloud: 0.88, cumulus: 0.15, cirrus: 0, rain: 0.6, snow: 0, fog: 0.3, storm: 0, wind: 0.45, wetness: 0.8, snowCover: 0 },
  snow: { cloud: 0.85, cumulus: 0.1, cirrus: 0, rain: 0, snow: 0.7, fog: 0.25, storm: 0, wind: 0.3, wetness: 0.3, snowCover: 0.9 },
};
const looks = opt('--looks', 'noon,dusk,night,winter').split(',');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const [region, seed] of scenes) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message.slice(0, 300)));
    await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&seed=${seed}&region=${region}&showcase=mountain&rings=1`);
    await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 1200000 });
    await page.evaluate(() => { const cb = window.__cb; cb.game.getState().setSpeed(0); cb.store.getState().setHudHidden?.(true); });
    await page.waitForFunction(() => { const cb = window.__cb; cb.world.paths.update(cb.game.getState().game, 1e9 * Math.random()); return cb.world.paths.network.trails.length > 3; }, null, { timeout: 600000, polling: 1000 });
    await page.waitForTimeout(2000);
    // the places: a trail midpoint next to a building, the gate, a tower, the camp, the creek, a wall corner
    const spots = await page.evaluate(() => {
      const cb = window.__cb, w = cb.world, g = cb.game.getState().game, out = [];
      const nodes = w.paths.network.nodes, trails = w.paths.network.trails;
      const near = (t, n) => Math.min(...t.pts.map(p => Math.hypot(p[0] - n.ax, p[1] - n.az)));
      const home = nodes.find(n => n.role === 'home');
      if (home) { const t = trails.filter(t => t.surface && t.pts.length > 4).sort((a, b) => near(a, home) - near(b, home))[0]; if (t) { const m = t.pts[Math.floor(t.pts.length / 2)]; out.push({ name: 'path-house', x: m[0], z: m[1], lx: home.x, lz: home.z }); } }
      const gate = nodes.find(n => n.role === 'gate'); if (gate) out.push({ name: 'gate', x: gate.ax, z: gate.az, lx: gate.x, lz: gate.z });
      const tower = nodes.find(n => n.role === 'tower'); if (tower) out.push({ name: 'tower', x: tower.ax, z: tower.az, lx: tower.x, lz: tower.z });
      const run = g.perimeter.find(r => r.kind === 'stone_wall'); if (run) { const p = run.pts[Math.floor(run.pts.length / 3)]; out.push({ name: 'wall', x: p[0], z: p[1], lx: p[0], lz: p[1] }); }
      out.push({ name: 'camp', x: w.camp.x, z: w.camp.z, lx: w.camp.x, lz: w.camp.z });
      const cr = nodes.find(n => n.role === 'creek'); if (cr) out.push({ name: 'creek', x: cr.ax, z: cr.az, lx: cr.x, lz: cr.z });
      const mo = g.perimeter.find(r => r.kind === 'moat'); if (mo) { const p = mo.pts[Math.floor(mo.pts.length / 2)]; out.push({ name: 'moat', x: p[0], z: p[1], lx: p[0], lz: p[1] }); }
      return out;
    });
    console.error(region, seed, 'spots', spots.map(s => s.name).join(','));
    for (const ln of looks) {
      const L = LOOKS[ln];
      await page.evaluate(p => { const cb = window.__cb, s = cb.store.getState(); cb.qa.weather = p.mode !== 'clear'; s.setWeatherMode(p.mode); s.setSeasonMode(p.season); s.setDayOfYear(p.doy); s.setTimeOfDay(p.tod); }, L);
      await page.waitForTimeout(1500);
      await page.evaluate(([m, T]) => { const cb = window.__cb; Object.assign(cb.weather.outputs, T[m === 'rain' ? 'rain' : m === 'snow' ? 'snow' : 'clear']); cb.valley.snap?.(); }, [L.mode, TARGET]);
      await page.waitForTimeout(1200);
      const shot = async nm => { await page.evaluate(() => window.__cb.qa.renderFull('medium')); const f = `${outDir}/${region}${seed}-${ln}-${nm}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 80 }); console.log(f); };
      await page.evaluate(() => { const { world, cam } = window.__cb, c = world.camp; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = 44; cam.pitch = 0.62; cam.yaw = 0.5; window.__cb.qa.pose = null; });
      await shot('aerial');
      const eyes = ln === 'noon' || ln === 'night' ? spots : spots.slice(0, 3);
      for (const s of eyes) {
        // eye level 2.6 u from the spot, a person 1.2 u in front of the lens toward it (scale), looking at the spot
        await page.evaluate(sp => {
          const cb = window.__cb, gr = cb.world.groundAt;
          const dx = sp.lx - sp.x, dz = sp.lz - sp.z, l = Math.hypot(dx, dz) || 1;
          const [ex, ez] = cb.world.openSpotNear(sp.x - dx / l * 2.6 + 0.8, sp.z - dz / l * 2.6 + 0.8, 1.2);
          cb.world.qaFigure?.(sp.x, sp.z);
          cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.34, z: ez, lx: sp.x, ly: gr(sp.x, sp.z) + 0.25, lz: sp.z, fov: 66 };
        }, s);
        await shot(s.name);
      }
    }
    await page.close();
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
