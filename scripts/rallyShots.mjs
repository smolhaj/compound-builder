// Family rally marker + Family plan card shots (docs/comms/family_plan.md).
//   flock /tmp/cb.lock node scripts/rallyShots.mjs <outDir> [port=5971]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5971), only = null, age = 'year1', season = 'summer', full = false;
const quality = process.env.Q || 'medium';
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender);
  await page.evaluate(q => window.__cb.store.getState().setQuality(q), quality);
  const frames = async () => page.evaluate(async () => { await window.__cb.qa.renderNow(); await window.__cb.qa.renderNow(); });
  await frames(); lap('loaded');
  const info = await page.evaluate(async ([age, season, hour, env]) => {
    const cb = window.__cb, G = cb.game, st = cb.store.getState();
    G.getState().setSpeed(0);
    const c = cb.world.camp;
    const g = structuredClone(G.getState().game);
    g.structures = [];
    const B = [
      ['farmhouse', -3, -4, 0], ['cottage', 4.5, -4.5, 0], ['workshop', 7, 4.5, 3], ['barn', -8.5, -7.5, 0], ['chicken_coop', -8, -1.5, 1], ['garden', -3.5, -9, 0],
      ['greenhouse', 1.5, -9, 0], ['outhouse', 8, -2, 3], ['well_hand', 0.5, 4.5, 0], ['generator_shed', 3.5, 5.5, 0], ['solar_array', -2, 8, 0], ['orchard', 5, -10.5, 0], ['field', -9, 3, 0],
    ];
    // EXTRA=1: the self-sufficient interior, the family's houses and the fleet, inside a wider ring
    if (env.extra) B.push(['greenhouse_heated', 13.5, -8, 0], ['orchard_grove', -13, -12, 0], ['solar_farm', 13, 8, 0], ['battery_bank', 14.8, 8.6, 0], ['pond', -13, 9, 0], ['reservoir', -4, 13, 0],
      ['sheep_barn', -14, -2.5, 0], ...(env.noyard ? [] : [['equipment_yard', 12.5, 0.5, 3]]), ['guest_house', 10.5, -3.5, 0], ['moms_house', 1, 12.5, 2]);
    // NOYARD=1: no equipment yard, workshop or barn, so the fleet stands in the open yard beside the camp
    for (const [kind, dx, dz, rot] of B.filter(b => !(env.noyard && ['workshop', 'barn', 'sheep_barn'].includes(b[0])))) g.structures.push({ id: 'cb' + kind + dx, kind, x: c.x + dx, z: c.z + dz + 5, rot, stage: 99, done: 0, supplied: true, finishedAt: 0 });
    const P = await import('/src/sim/perimeter.ts');
    const R = env.extra ? 17 : 11.3, zc = c.z + 4.2;
    const run = P.planRun(g, 'container_wall', [[c.x - R, zc - R], [c.x + R, zc - R], [c.x + R, zc + R], [c.x - R, zc + R], [c.x - R, zc - R]], [{ at: 60, w: 0.6 }]);
    run.done = run.hours; run.supplied = true; run.finishedAt = 0;
    g.clock.t = ({ day1: 2, year1: 365 + 120, year3: 3 * 365 + 120, spring3: 3 * 365 + 8 })[age] + 0.4;
    g.clock.ticks = Math.round(g.clock.t / (0.25 / 24));
    g.stock.goat = 3; g.stock.hay = 20;
    if (env.kids === '0') g.people = g.people.filter(p => !p.kid), g.personState = g.personState.slice(0, g.people.length);
    if (env.dogs !== '0') { const pets = await import('/src/sim/pets.ts'); pets.adoptDog(g); pets.adoptDog(g); }
    if (env.extra) { const V = await import('/src/sim/vehicles.ts'); g.vehicles = V.startingVehicles(); }
    G.setState({ game: g });
    cb.world.lived.qaTier = ({ low: 0, medium: 1, high: 2 })[env.q];
    st.setSeasonMode(season); st.setWeatherMode(env.snow === '1' ? 'snow' : 'clear'); st.setTimeOfDay(11);
    if (env.mud === '1') { /* mud season shows in spring */ }
    window.__scene = { c, zc };
    return { c, people: g.people.length };
  }, [age, season, 11, { snow: process.env.SNOW, mud: process.env.MUD, kids: process.env.KIDS, dogs: process.env.DOGS, extra: process.env.EXTRA, noyard: process.env.NOYARD, q: quality }]);
  lap('built ' + JSON.stringify(info));
  await frames(); await frames(); await frames();
  // the fleet draws and registers its open-yard cars when the world updates it (the sim is paused here)
  if (process.env.EXTRA) { await page.evaluate(() => { const w = window.__cb.world; for (let i = 0; i < 3; i++) w.updateFleet(0.05, window.__cb.game.getState().game, 1); }); await frames(); await frames(); await frames(); lap('cars ' + JSON.stringify(await page.evaluate(() => { const w = window.__cb.world; return { boxes: w._cars, kids: w.fleet.group.children.map(c => [c.visible, +c.position.x.toFixed(1), +c.position.z.toFixed(1)]), camp: w.camp, v: window.__cb.game.getState().game.vehicles?.map(v => [v.kind, v.away]) }; }))); }

  const setNear = async near => { await page.evaluate(async near => {
    const cb = window.__cb, G = cb.game, g = structuredClone(G.getState().game);
    const C = await import('/src/sim/commsPlan.ts'); g.commsPlan = C.defaultPlan(g); g.commsPlan.near = near; G.setState({ game: g }); cb.world.lived._last = 0; cb.world.lived._key = '';
  }, near); await frames(); await frames(); await frames(); };
  const VIEWS = [];
  const NOMAP = !!process.env.NOMAP;
  for (const near of (process.env.NEARS || 'gate,house,road').split(',')) for (const [tag, hour] of [['day', 11], ['night', 22]]) {
    VIEWS.push({ near, hour, name: `rally-${near}-${tag}-eye`, mode: 'eye', dist: 2.2, lat: -0.3, look: 0.2, person: 0.5, plat: 0.7 });
    VIEWS.push({ near, hour, name: `rally-${near}-${tag}-close`, mode: 'eye', dist: 1.1, lat: -0.15, look: 0.22, person: 0.45, plat: 0.6 });
    VIEWS.push({ near, hour, name: `rally-${near}-${tag}-above`, mode: 'orbit', radius: 2.2, pitch: 0.8, yawOff: 0.5 });
  }
  let n = 0, cur = '';
  for (const v of NOMAP ? [] : VIEWS) {
    if (cur !== v.near) { await setNear(v.near); cur = v.near; }
    const ok = await page.evaluate(async v => {
      const cb = window.__cb, gr = cb.world.groundAt;
      cb.store.getState().setTimeOfDay(v.hour);
      const r = cb.world.lived.plan.props.find(p => p.kind === 'rally'); if (!r) return false;
      const old = window.__fig; if (old) { cb.ws.scene.remove(old); window.__fig = null; }
      const fd = [Math.sin(r.rot), Math.cos(r.rot)], tgt = { x: r.x, z: r.z };
      if (v.mode === 'orbit') { cb.qa.pose = null; cb.cam.target.set(tgt.x, gr(tgt.x, tgt.z) + 0.15, tgt.z); cb.cam.radius = v.radius; cb.cam.pitch = v.pitch; cb.cam.yaw = Math.atan2(fd[0], fd[1]) + v.yawOff; }
      else {
        const px = -fd[1], pz = fd[0];
        const ex = tgt.x + fd[0] * v.dist + px * v.lat, ez = tgt.z + fd[1] * v.dist + pz * v.lat;
        cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.27, z: ez, lx: tgt.x, ly: gr(tgt.x, tgt.z) + v.look, lz: tgt.z, fov: 60 };
        const m = await import('/src/game/HomesteadWorld.ts');
        const fx = tgt.x + fd[0] * v.person + px * v.plat, fz = tgt.z + fd[1] * v.person + pz * v.plat;
        const f = m.scaleFigure(fx, fz, gr(fx, fz)); cb.ws.scene.add(f); window.__fig = f;
      }
      return { x: +r.x.toFixed(2), z: +r.z.toFixed(2) };
    }, v);
    if (!ok) { lap('skip ' + v.name); continue; }
    await frames();
    await page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${v.name}.png` });
    lap(v.name + ' ' + JSON.stringify(ok));
  }
  if (process.env.NOHUD) { await browser.close(); vite.kill(); process.exit(0); }
  // the Family tab card at two desktop sizes (a second page with the HUD on)
  const hp = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  hp.setDefaultTimeout(240000);
  hp.on('pageerror', e => console.error('pageerror:', e.message));
  await hp.goto(`http://localhost:${port}/?lowrender=0.6&seed=7`);
  await hp.waitForFunction(() => window.__cb?.qa?.lowrender);
  await hp.evaluate(() => { window.__cb.store.getState().setQuality('low'); window.__cb.game.getState().setSpeed(0); });
  const hframes = async k => { const f0 = await hp.evaluate(() => window.__cb.qa.frames); await hp.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  await hp.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.radio = { warnedUntil: -1, bonus: 0, truths: 0, rumors: 0, scout: { pid: g.people.find(p => !p.kid).id, rumor: 'x', back: Math.floor(g.clock.t) + 1 } }; G.setState({ game: g }); });
  await hframes(3);
  for (const [w, h] of [[1280, 800], [1512, 860]]) {
    await hp.setViewportSize({ width: w, height: h }); await hframes(2);
    const hud = async name => { await hframes(2); await hp.screenshot({ path: `${out}/hud-${w}-${name}.png` }); lap(`hud-${w}-${name}`); };
    await hp.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); delete g.commsPlan; G.setState({ game: g }); });
    if (!(await hp.getByText('Family plan').first().isVisible().catch(() => false))) await hp.getByRole('button', { name: /^Family/ }).first().click();
    await hp.getByText('Family plan').first().scrollIntoViewIfNeeded();
    await hud('1-noplan-open');
    await hp.getByRole('button', { name: /Agree on a plan/ }).click();
    await hud('2-agreed-open');
    await hp.getByText('Family plan').first().click();
    await hud('3-agreed-folded');
    await hp.getByText('Family plan').first().click();
    await hp.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.disaster.tracks.phone = 0; G.setState({ game: g }); });
    await hud('4-phones-down-open');
    await hp.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); g.disaster.tracks.phone = 1; G.setState({ game: g }); });
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
