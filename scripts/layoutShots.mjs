/**
 * Layout frames (docs/layout/variety.md): real starts laid out different ways, each with a grown homestead, from the camera the game opens with (north up and to the right).
 *   flock /tmp/cb.lock node scripts/layoutShots.mjs --set aerial|eye|eye139|old|week --out /tmp/claude-0/layout134/frames --port 5834 [--only name,name] [--quality high] [--places 139] [--wide 60]
 * `aerial`: straight-ish down with north at the top, the whole lot; `old`: the same starts with the layout taken off (the map every frame used to show).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { setSeasonDay } from './seasonQa.mjs';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5834)), out = resolve(opt('--out', '/tmp/claude-0/layout134/frames')), set = opt('--set', 'aerial'), only = opt('--only', '').split(',').filter(Boolean), quality = opt('--quality', 'high');
mkdirSync(out, { recursive: true });
/** name, query, day of year, hour */
const PLACES = [
  ['01-plains-N-corner', 'region=plains&nocreek&seed=11&lay=facing:N,road:cornerR,woods:belt,camp:left', 196, 11],
  ['02-newengland-S-front-creek', 'region=new_england&seed=5&lay=facing:S,creek:front,woods:left', 285, 13],
  ['03-pnw-W-diagonal', 'region=pnw&seed=8&lay=facing:W,creek:diagL,road:bendR,woods:front', 196, 13],
  ['04-northwoods-N-back-creek', 'region=north_woods&seed=4&lay=facing:N,creek:back,camp:back', 160, 12],
  ['05-desert-W-dry', 'region=desert&nocreek&seed=6&lay=facing:W,road:bendL,camp:front', 120, 10],
  ['06-uppermidwest-E-dry-meadow', 'region=upper_midwest&nocreek&seed=9&lay=facing:E,road:cornerL,woods:meadow,camp:back', 196, 12],
  ['07-appalachia-S-front-creek', 'region=appalachia&seed=3&lay=facing:S,creek:front', 290, 13],
  ['08-hillcountry-W-diag', 'region=hill_country&seed=12&lay=facing:W,creek:diagR,woods:right', 110, 12],
  ['09-ozarks-N-dry-ridge', 'region=ozarks&nocreek&seed=7&lay=facing:N,road:bendL,woods:back,camp:front', 196, 14],
  ['10-rustbelt-E-back-creek', 'region=rust_belt&seed=10&lay=facing:E,creek:back,road:bendL,woods:front', 270, 12],
  ['11-mountain-S-plateau', 'lot=plateau&region=mountain_west&lotseed=14&seed=2&lay=facing:S', 196, 12],
  ['12-mountain-N-island', 'lot=island&region=mountain_west&lotseed=6&seed=2&lay=facing:N', 196, 12],
  ['13-mountain-W-riverbend', 'lot=river_bend&region=mountain_west&lotseed=4&seed=3&lay=facing:W', 196, 12],
  ['14-pnw-S-clearing', 'lot=forest_clearing&region=pnw&lotseed=5&seed=4&lay=facing:S', 196, 12],
  ['15-plains-S-20ac-front-creek', 'region=plains&seed=13&acres=20&lay=facing:S,creek:front,woods:belt', 196, 12],
  ['16-mountain-S-creek-behind', 'region=mountain_west&seed=16&lay=facing:S,creek:back,woods:right', 160, 12],
];
/** `--places 139`: regions, farm ponds, orchards, dead ends and T junctions (docs/layout/regions139.md). */
const PLACES139 = [
  ['01-plains-E-across-belt', 'region=plains&nocreek&seed=11&lay=facing:E,road:across,woods:belt', 180, 11],
  ['02-plains-N-tee-pond', 'region=plains&nocreek&seed=23&lay=facing:N,road:teeL,pond:yes,camp:back', 196, 11],
  ['03-newengland-S-orchard-pond', 'region=new_england&nocreek&seed=5&lay=facing:S,woods:orchard,pond:yes,road:across', 130, 13],
  ['04-uppermidwest-W-dead', 'region=upper_midwest&nocreek&seed=9&lay=facing:W,road:deadL,woods:back', 205, 12],
  ['05-ozarks-N-pond-dead', 'region=ozarks&nocreek&seed=7&lay=facing:N,road:deadR,woods:back,pond:yes', 196, 14],
  ['06-hillcountry-W-pond', 'region=hill_country&nocreek&seed=12&lay=facing:W,road:across,pond:yes', 110, 12],
  ['07-rustbelt-S-tee-orchard', 'region=rust_belt&nocreek&seed=10&lay=facing:S,road:teeR,woods:orchard', 270, 12],
  ['08-mountain-E-creek', 'region=mountain_west&seed=16&lay=facing:E,creek:diagL,road:deadL', 190, 12],
  ['09-pnw-S-orchard', 'region=pnw&nocreek&seed=8&lay=facing:S,road:cornerL,woods:orchard,pond:yes', 196, 13],
  ['10-appalachia-W-dead', 'region=appalachia&seed=3&lay=facing:W,road:deadR', 290, 13],
  ['11-northwoods-E-tee', 'region=north_woods&nocreek&seed=4&lay=facing:E,road:teeL,camp:front', 160, 12],
  ['12-desert-S-across', 'region=desert&nocreek&seed=6&lay=facing:S,road:across', 120, 10],
  ['13-mountain-W-riverbend', 'lot=river_bend&region=mountain_west&lotseed=4&seed=3&lay=facing:W', 196, 12],
  ['14-plains-W-20ac', 'region=plains&nocreek&seed=31&acres=20&lay=facing:W,road:cornerL,woods:belt', 262, 11],
];
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(400000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const POSE = {
  // north at the top of the picture: the camera stands south of the lot
  aerial: () => { const { world, cam } = window.__cb, h = world.home, x0 = Math.max(h.x0, 0), cx = (x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2; const q = { E: 0, S: 1, W: 2, N: 3 }[window.__cb.game.getState().game.site.layout?.facing ?? 'E']; const tx = cx + 7; cam.target.set(tx, world.groundAt(tx, cz), cz); cam.radius = Math.max(h.x1 - x0, h.z1 - h.z0) * 1.12 + Number(new URLSearchParams(location.search).get('wide') ?? 26); cam.pitch = 0.95; cam.yaw = q * Math.PI / 2; return { camp: world.camp, facing: q, drive: world.access.drive[0] }; },
  open: () => { const { world, cam } = window.__cb, c = world.camp; const q = { E: 0, S: 1, W: 2, N: 3 }[window.__cb.game.getState().game.site.layout?.facing ?? 'E']; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = 46; cam.pitch = 0.5; cam.yaw = Math.PI / 4 + q * Math.PI / 2; return 'ok'; },
  // eye level on the county road short of the entrance, a person on the shoulder for scale: the lot lies on the camp side of the road
  road: () => { const { world, cam } = window.__cb, gz = world.access.drive[0][1], X = z => world.county.x(z); world.qaCountyFigure(gz - 2.6, -0.8); cam.placeEye(X(gz - 6) + 0.25, gz - 6, X(gz) - 1.4, gz + 0.5, 0.42); return 'ok'; },
  // the pond's edge from 5 u back, a person on the bank
  pond: () => { const { world, cam } = window.__cb, p = world.parcel.pond; if (!p) return 'none'; const c = world.camp, a = Math.atan2(c.z - p.z, c.x - p.x), at = (d, da) => [p.x + Math.cos(a + da) * (p.r + d), p.z + Math.sin(a + da) * (p.r + d)]; const [fx, fz] = world.openSpotNear(...at(0.8, 1.35), 0.2), [ex, ez] = world.openSpotNear(...at(3.4, 0), 0.6); world.qaFigure(fx, fz); cam.placeEye(ex, ez, p.x + (fx - p.x) * 1.1, p.z + (fz - p.z) * 1.1, 0.5); return { p, eye: [ex, ez, world.groundAt(ex, ez), world.parcel.pondOff(ex, ez)], fig: [fx, fz] }; },
  // down the first alley of the orchard
  orchard: () => { const { world, cam } = window.__cb, o = world.parcel.orchard; if (!o) return 'none'; const z = (o.z0 + o.z1) / 2; const M = -26, C = 1.7, zz = M + Math.round((z - M) / C) * C; world.qaFigure(o.x1 - 7.5, zz + 0.1); cam.placeEye(o.x1 + 0.4, zz, o.x0, zz, 0.42); return 'ok'; },
  // where the road ends or another leaves it, a person on the shoulder
  junction: () => { const { world, cam } = window.__cb, k = world.county, e = k.end, s = k.side; if (!e && !s) return 'none'; const z = e ? e.z : s.z(s.x0 > 0 ? s.x0 : s.x1), d = e ? e.dir : 1, X = q => k.x(q), out = !e && s.x0 > 0; world.qaCountyFigure(z - d * 1.5, out ? 0.95 : -0.95); if (out) cam.placeEye(X(z) - 2.4, z - 2.6, X(z) + 4, z + 0.8, 0.6); else cam.placeEye(X(z - d * 5) - 0.2, z - d * 5, X(z), z + d * 0.6, 0.6); return 'ok'; },
  // and from the yard back down the drive
  creek: () => { const { world, cam } = window.__cb, c = world.camp, ck = world.parcel.creek; if (!world.parcel.hasStream) return 'none'; const f = ck.frame ?? { px: 0, pz: 0, c: 1, s: 0 }; const u = f.px + (c.x - f.px) * f.c + (c.z - f.pz) * f.s, at = (uu, off) => { const v = ck.zAt(uu) + off; return [f.px + (uu - f.px) * f.c - (v - f.pz) * f.s, f.pz + (uu - f.px) * f.s + (v - f.pz) * f.c]; }; const v0 = f.pz - (c.x - f.px) * f.s + (c.z - f.pz) * f.c, sd = Math.sign(v0 - ck.zAt(u)) || 1; const [fx, fz] = world.openSpotNear(...at(u + 6, sd * 2.0), 0.4), [ex, ez] = world.openSpotNear(...at(u - 1, sd * 2.2), 0.6), [lx, lz] = at(u + 9, sd * 0.6); world.qaFigure(fx, fz); cam.placeEye(ex, ez, lx, lz, 0.38); return 'ok'; },
};
const shot = async (name) => { await page.evaluate(q => window.__cb.qa.renderFull(q), quality); await page.waitForTimeout(200); await page.screenshot({ path: `${out}/${name}.png` }); console.log(`${out}/${name}.png`); };
try {
  for (const [name, query0, doy, tod] of (opt('--places', '134') === '139' ? PLACES139 : PLACES)) {
    if (only.length && !only.some(o => name.startsWith(o))) continue;
    const query = set === 'old' ? query0.replace(/&lay=[^&]*/, '') : query0;
    try {
      await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&drive&grown=45&wide=${opt('--wide', '26')}&${query}`);
      await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 400000 });
      await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality(q); window.__cb.qa.hideHud?.(true); }, quality);
      await page.waitForFunction(() => window.__grown, null, { timeout: 200000 });
      await page.evaluate(() => { const s = window.__cb.store.getState(); s.setSeasonMode('auto'); s.setWeatherMode('clear'); });
      await setSeasonDay(page, doy, { tod });
      await page.waitForTimeout(500);
      const views = set === 'eye' ? ['road', 'creek'] : set === 'eye139' ? ['pond', 'orchard', 'junction', 'road'] : set === 'open' ? ['open'] : ['aerial'];
      for (const v of views) { const r = await page.evaluate(`(${POSE[v].toString()})()`); if (r === 'none') continue; console.log(name, v, JSON.stringify(r)); await shot(`${set}-${name}${views.length > 1 ? '-' + v : ''}`); }
    } catch (e) { console.error('ERR', name, e.message.slice(0, 300)); }
  }
} finally { await browser.close(); vite.kill(); }
process.exit(0);
