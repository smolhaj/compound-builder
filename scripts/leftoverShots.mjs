/**
 * Leftover-visuals shots (fog sheets, ridges, creek end, night windows by household). One scene per run, full-quality frames, run under the render lock:
 *   nohup flock /tmp/cb.lock node scripts/leftoverShots.mjs --region mountain_west --stage late --port 5921 --out /tmp/g3/x \
 *     --shots name:season:weather:hour:view,... > /tmp/g3/x.log 2>&1 &
 * views: aerial far top creek (the creek east of the county road) eye; weather: clear rain storm fog snow (its outputs are SET to the kind's own target,
 * so a frame never shows the eased-in leftovers of the one before); `--homes` seats the household in three homes (one awake each at night, the last asleep).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const region = opt('--region', 'mountain_west'), stage = opt('--stage', 'home'), port = Number(opt('--port', 5921));
const outDir = resolve(opt('--out', '/tmp/g3/x')), tier = opt('--tier', 'high');
const shots = opt('--shots', 'a:summer:clear:noon:aerial').split(',').map(s => s.split(':'));
const HOURS = { dawn: 6.4, noon: 12.5, dusk: 18.6, night: 23, eve: 21 };
const TARGET = {
  clear: { cloud: 0, cumulus: 0.12, cirrus: 0.25, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.2, wetness: 0, snowCover: 0 },
  fog50: { cloud: 0.45, cumulus: 0, cirrus: 0, rain: 0, snow: 0, fog: 0.5, storm: 0, wind: 0.05, wetness: 0.2, snowCover: 0 },
  fog75: { cloud: 0.45, cumulus: 0, cirrus: 0, rain: 0, snow: 0, fog: 0.75, storm: 0, wind: 0.05, wetness: 0.2, snowCover: 0 },
  rain: { cloud: 0.88, cumulus: 0.15, cirrus: 0, rain: 0.6, snow: 0, fog: 0.3, storm: 0, wind: 0.45, wetness: 0.8, snowCover: 0 },
  storm: { cloud: 1, cumulus: 0.3, cirrus: 0, rain: 1, snow: 0, fog: 0.4, storm: 1, wind: 1, wetness: 1, snowCover: 0 },
  fog: { cloud: 0.45, cumulus: 0, cirrus: 0, rain: 0, snow: 0, fog: 1, storm: 0, wind: 0.05, wetness: 0.2, snowCover: 0 },
};
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(1200000);
  page.on('pageerror', e => console.log('pageerror:', e.message.slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?seed=7&clean&lowrender&looktier=${tier}&region=${region}&acres=40&lotseed=8`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 900000 });
  await page.evaluate(() => { window.__cb.qa.weather = true; });
  const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  const info = await page.evaluate(async ([stage]) => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    G.getState().setSpeed(0);
    G.setState(s => ({ game: { ...s.game, money: 900_000_000 } }));
    cb.store.getState().setHudHidden?.(true);
    const put = (k, x, z, rot = 0, r = 8) => { const sp = cb.tool.findSpot(k, x, z, rot, r); if (!sp) return null; G.getState().plan(k, sp[0], sp[1], rot); return { x: sp[0], z: sp[1] }; };
    const placed = {};
    placed.home = put('timber_cabin', c.x, c.z, 0, 8);
    put('barn', c.x + 14, c.z - 8, 0, 6); put('chicken_coop', c.x - 7, c.z + 4, 0, 4); put('garden', c.x + 5, c.z + 9, 0, 5);
    if (stage === 'late') {
      const kinds = [['stone_house', -14, 6], ['guest_house', -12, -10], ['workshop', 10, 12], ['greenhouse', -4, 14], ['cottage', -26, -12], ['lodge', 28, -2], ['water_tower', -22, 12]];
      for (const [k, dx, dz] of kinds) { try { placed[k] = put(k, c.x + dx, c.z + dz, 0, 10); } catch (e) { placed[k] = 'err ' + e.message.slice(0, 60); } }
    }
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; st.permit = 'ok'; } g.utilities.lit = g.structures.map(s => s.id); g.clock.t += 0.07; return { game: g }; });
    placed.camp = [c.x, c.z]; placed.n = G.getState().game.structures.length;
    return placed;
  }, [stage]);
  console.log('staged', JSON.stringify(info));
  await frames(10);
  await page.evaluate(() => { const w = window.__cb.world, c = w.camp; const [fx, fz] = w.openSpotNear(c.x + 3.2, c.z + 4.6, 0.3); w.qaFigure(fx, fz); window.__fig = [fx, fz]; });
  if (args.includes('--homes')) console.log('homes', JSON.stringify(await page.evaluate(() => {
    const G = window.__cb.game, g = G.getState().game, KIT_SLEEPS = id => g.structures.find(s => s.id === id)?.kind;
    const homes = ['stone_house', 'guest_house', 'cottage'].map(k => g.structures.find(s => s.kind === k && !s.unplaced)).filter(Boolean);
    G.setState(s => { const g2 = structuredClone(s.game); g2.people.forEach((p, i) => { p.home = homes[Math.min(i, homes.length - 1)]?.id; }); g2.people.forEach((p, i) => { const st = g2.personState.find(x => x.id === p.id) ?? g2.personState[i]; if (st) st.task = i >= 2 ? 'sleep' : 'leisure'; }); return { game: g2 }; });
    return { homes: homes.map(h => [h.kind, h.id]), people: G.getState().game.people.map(p => [p.id, p.home]), tasks: G.getState().game.personState.map(s => s.task) };
  })));
  const view = mode => page.evaluate(m => {
    m = m.replace(/n(\d)/g, '-$1');
    const cb = window.__cb, gr = cb.world.groundAt, c = cb.world.camp, f = window.__fig;
    cb.world.setEyeView?.(null);
    if (m === 'eye') { const x = f[0] + 2.4, z = f[1] + 3.2; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: f[0] - 1, ly: gr(f[0], f[1]) + 0.35, lz: f[1] - 2, fov: 64 }; }
    else if (m === 'far') { cb.qa.pose = null; cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 150; cb.cam.pitch = 0.42; cb.cam.yaw = 0.9; }
    else if (m === 'top') { cb.qa.pose = null; cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 95; cb.cam.pitch = 1.35; cb.cam.yaw = 0.2; }
    else if (m === 'houses') { const x = c.x + 12, z = c.z - 6; cb.qa.pose = { x, y: gr(x, z) + 0.9, z, lx: c.x - 20, ly: gr(c.x - 20, c.z) + 0.5, lz: c.z + 2, fov: 78 }; }
    else if (m === 'housesair') { cb.qa.pose = null; cb.cam.target.set(c.x - 10, 0, c.z - 2); cb.cam.radius = 42; cb.cam.pitch = 0.75; cb.cam.yaw = 1.3; }
    else if (m === 'housesclose') { cb.qa.pose = null; cb.cam.target.set(c.x - 17, 0, c.z - 2); cb.cam.radius = 24; cb.cam.pitch = 0.5; cb.cam.yaw = 1.2; }
    else if (m === 'housesblow') { const x = c.x - 3, z = c.z + 2; cb.qa.pose = { x, y: gr(x, z) + 0.6, z, lx: c.x - 20, ly: gr(c.x - 20, c.z - 2) + 0.7, lz: c.z - 2, fov: 62 }; }
    else if (m.startsWith('orb_')) { const [dx, dz, r, pi, ya] = m.slice(4).split('_').map(Number); const x = c.x + dx, z = c.z + dz; cb.qa.pose = null; cb.cam.target.set(x, gr(x, z), z); cb.cam.radius = r; cb.cam.pitch = pi; cb.cam.yaw = ya; }   // orbit at an offset from the camp: orb_dx_dz_radius_pitch_yaw (negatives as n12)
    else if (m.startsWith('eyeat_')) { const [dx, dz, h, lx, lz] = m.slice(6).split('_').map(Number); const x = c.x + dx, z = c.z + dz; cb.qa.pose = { x, y: gr(x, z) + h, z, lx: c.x + lx, ly: gr(c.x + lx, c.z + lz) + h * 0.8, lz: c.z + lz, fov: 64 }; }   // eye pose: eyeat_dx_dz_height_lookdx_lookdz
    else if (m === 'creek') { const x = cb.world.center.x + 78, z = cb.world.parcel.creek.zAt(x); cb.qa.pose = null; cb.cam.target.set(x, gr(x, z), z); cb.cam.radius = 70; cb.cam.pitch = 0.5; cb.cam.yaw = 2.2; }
    else if (m === 'creekeast') { const x = cb.world.center.x + 110, z = cb.world.parcel.creek.zAt(x); cb.qa.pose = null; cb.cam.target.set(x, gr(x, z), z); cb.cam.radius = 90; cb.cam.pitch = 0.9; cb.cam.yaw = 0.3; }
    else { cb.qa.pose = null; cb.cam.target.set(c.x, 0, c.z); cb.cam.radius = 48; cb.cam.pitch = 0.62; cb.cam.yaw = 0.8; }
  }, mode);
  for (const [name, season, weather, hn, v] of shots) {
    const hour = HOURS[hn] ?? Number(hn);
    await page.evaluate(([season, weather, hour]) => { const st = window.__cb.store.getState(); st.setSeasonMode(season); st.setWeatherMode(weather.replace(/\d+$/, '')); st.setTimeOfDay(hour); }, [season, weather, hour]);
    await view(v);
    await frames(6);
    await page.evaluate(([w, T]) => { const o = window.__cb.weather.outputs; Object.assign(o, T[w] ?? T.clear); window.__cb.valley.snap(); }, [weather, TARGET]);
    await frames(3);
    await page.evaluate(() => window.__cb.valley.snap());   // (the sim's fog for this hour at once, not eased in from the load)
    await page.evaluate(q => window.__cb.qa.renderFull(q), tier);
    const f = `${outDir}/${name}.png`;
    await page.screenshot({ path: f, timeout: 600000 });
    lap(f);
    if (opt('--probe', null)) for (const pr of opt('--probe').split(';')) {   // --probe px,py;px,py : what the camera sees at these pixels (first hits, nearest first)
      const [px, py] = pr.split(',').map(Number);
      console.log('probe', name, pr, JSON.stringify(await page.evaluate(async ([px, py]) => {
        const T = await import('/node_modules/three/build/three.module.js'), cb = window.__cb, cam = cb.ws.camera, rc = new T.Raycaster();
        rc.setFromCamera(new T.Vector2(px / 1280 * 2 - 1, -(py / 720 * 2 - 1)), cam);
        return rc.intersectObjects(cb.ws.scene.children, true).slice(0, 3).map(h => { const chain = []; for (let o = h.object; o && chain.length < 4; o = o.parent) chain.push(o.name || o.type); return { d: +h.distance.toFixed(2), at: h.point.toArray().map(v => +v.toFixed(2)), mat: h.object.material?.name || h.object.material?.type, chain }; });
      }, [px, py])));
    }
    if (args.includes('--homes')) console.log('lit', JSON.stringify(await page.evaluate(() => {
      const w = window.__cb.world, out = [];
      for (const [id, b] of w._built) { let n = 0, on = 0; b.group.traverse(o => { if (o.isMesh && /^kit_glow/.test(o.material?.name ?? '')) { n++; if (/_(oil|electric)/.test(o.material.name)) on++; } }); if (n) out.push([b.placed.kind, id, on + '/' + n]); }
      return out;
    })));
  }
  await page.close();
} catch (e) { console.log('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
