/**
 * The mouth of the drive at the county road (docs/DECISIONS.md, "Roads meet at the mouth"): from the drive looking out, along the road, and from above, with a person for scale.
 *   flock /tmp/cb.lock node scripts/roadMouthShots.mjs --out DIR --port 5911 --places 'app=region=appalachia&lay=facing:N,road:bendL;oz=seed=4&listing=ozarks.2' [--tod 15] [--doy 200] [--quality medium] [--root OTHER_CHECKOUT] [--w 1280 --h 800] [--truck]
 * `--root` serves another checkout, for the before frames.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5911)), out = resolve(opt('--out', 'shots/road-mouth')), quality = opt('--quality', 'medium');
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { cwd: opt('--root', process.cwd()), stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const place of opt('--places', '').split(';').filter(Boolean)) {
    const at = place.indexOf('='), name = place.slice(0, at), q = place.slice(at + 1), page = await browser.newPage({ viewport: { width: Number(opt('--w', 1280)), height: Number(opt('--h', 800)) } });
    page.setDefaultTimeout(400000);
    page.on('pageerror', e => console.error('PAGEERROR', e.message));
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&drive${/seed=/.test(q) ? '' : '&seed=7'}&${q}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 400000 });
    await page.evaluate(([q, tod, doy]) => { const { game, store } = window.__cb, s = store.getState(); game.getState().setSpeed(0); s.setQuality(q); s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(doy); s.setTimeOfDay(tod); }, [quality, Number(opt('--tod', 15)), Number(opt('--doy', 200))]);
    await page.waitForTimeout(2500);
    const m = await page.evaluate(truck => {
      const { world: w, game } = window.__cb, [x, z] = w.access.drive[0], g = w.countyGaps.map(g => [+g.z0.toFixed(1), +g.z1.toFixed(1), g.wet]);
      w.qaFigure(x - 1.3, z + 0.75); w.qaCountyFigure(z - 1.9, -0.75);
      if (truck) { w.truck.enqueue([{ material: 'lumber', qty: 2 }]); for (let i = 0; i < 4000 && !(w.truck.at && Math.hypot(w.truck.at[0] - x, w.truck.at[1] - z) < 0.9); i++) w.truck.update(0.1, 1); }
      return { x, z, road: w.countyY(w.county.x(z), z), ground: w.groundAt(x, z), plan: w.plan.pts[0].y, gaps: g.filter(q => q[1] > -30 && q[0] < 97), site: game.getState().game.site.name, truck: w.truck.at };
    }, args.includes('--truck'));
    console.log(name, JSON.stringify(m));
    // [eye x, eye z, look x, look z, eye height over the ground] | from above
    const eyes = { out: [-7.5, 2.2, 1, -0.6, 0.4], left: [-3.2, 6.5, 0.6, -1.5, 0.32], right: [-3.2, -6.5, 0.6, 1.5, 0.32], road: [0.55, 7, 0.4, -3, 0.32] };
    for (const [v, [ex, ez, lx, lz, h]] of Object.entries(eyes)) {
      await page.evaluate(([ex, ez, lx, lz, h, road]) => { const { world: w, cam } = window.__cb, [x, z] = w.access.drive[0], X = road ? w.county.x(z + ez) : x + ex; const [a, b] = road ? [X, z + ez] : w.openSpotNear(X, z + ez, 0.5); cam.placeEye(a, b, x + lx, z + lz, h + (road ? Math.max(0, w.countyY(a, b) - w.groundAt(a, b)) : 0)); }, [ex, ez, lx, lz, h, v === 'road']);
      await page.evaluate(q => window.__cb.qa.renderFull(q), quality); await page.waitForTimeout(250);
      await page.screenshot({ path: `${out}/${name}-${v}.jpg`, type: 'jpeg', quality: 85 });
    }
    for (const [v, r, p, yaw] of [['above', 16, 0.75, -0.9], ['high', 60, 0.9, -0.5]]) {
      await page.evaluate(([r, p, yaw]) => { const { world: w, cam } = window.__cb, [x, z] = w.access.drive[0]; cam.target.set(x, w.groundAt(x, z), z); cam.radius = r; cam.pitch = p; cam.yaw = yaw; }, [r, p, yaw]);
      await page.evaluate(q => window.__cb.qa.renderFull(q), quality); await page.waitForTimeout(250);
      await page.screenshot({ path: `${out}/${name}-${v}.jpg`, type: 'jpeg', quality: 85 });
    }
    await page.close();
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
