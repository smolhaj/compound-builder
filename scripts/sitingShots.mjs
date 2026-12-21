/**
 * Siting gallery: boot a lot, lay the real starter proposal ("Place all", finished look) with the old rule or the scored rule, and shoot an aerial and an eye-level frame.
 *   flock /tmp/cb.lock node scripts/sitingShots.mjs --scenes scenes.json --out /tmp/siting [--port 5733]
 * scenes.json: [{ "name": "mw-gorge-1", "query": "seed=7&region=mountain_west&lot=gorge&lotseed=6&relief=8&acres=40&elev=1800", "modes": ["legacy","scored"] }]
 * Software GL: frames are drawn at Medium through qa.renderFull (the game itself steps down to Low on software GL).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pickEye, hideTreesNear, restoreTrees } from './lotQaEye.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5741)), outDir = resolve(opt('--out', '/tmp/siting'));
const scenes = JSON.parse(readFileSync(opt('--scenes', 'scenes.json'), 'utf8'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--num-raster-threads=1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const info = [];
try {
  for (const sc of scenes) for (const mode of sc.modes ?? ['scored']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message.slice(0, 300)));
    await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&firsthour&${sc.query}`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 1200000 });
    const res = await page.evaluate(async (legacy) => {
      const cb = window.__cb, G = cb.game;
      G.getState().setSpeed(0);
      const { useWorldStore } = await import('/src/store/worldStore.ts');
      const { planStarter } = await import('/src/sim/starterCompound.ts');
      const { roadPlanOf } = await import('/src/sim/roadState.ts');
      G.setState(s => ({ game: { ...s.game, money: Math.max(s.game.money, 600000) } }));
      const w = useWorldStore.getState();
      const plan = planStarter(G.getState().game, { query: w.siteQuery, geo: w.siteGeo, legacy });
      const now = plan.pieces.filter(p => !p.later);
      const n = G.getState().layStarter(now, plan.yard && !plan.yard.later ? plan.yard.plan : null, w.siteGeo);
      G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; st.permit = 'ok'; } for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } g.utilities.lit = ['x']; g.clock.startDoy = 200; return { game: g }; });
      const home = plan.pieces.find(p => p.key === 'home' && !p.later);
      { const L = cb.world.lakes; if (L) { L.setIce(0, 99); L.setIce = () => {}; } }   // (summer frames: the sim's own date can leave a cold region's lake iced over)
      cb.store.getState().setWeatherMode('clear'); cb.store.getState().setTimeOfDay(11); cb.store.getState().setSeasonMode('summer'); cb.store.getState().setDayOfYear?.(200);
      return { n, home: home ? [home.x, home.z, home.rot] : null, later: plan.pieces.filter(p => p.later).map(p => p.key), siting: plan.siting ?? null, pieces: now.map(p => [p.key, p.x, p.z]), camp: [cb.world.camp.x, cb.world.camp.z], cross: (() => { const all = roadPlanOf(G.getState().game).structures.filter(q => q.x < 66), st = all.find(q => ['ford', 'low_water', 'bridge1', 'bridge'].includes(q.kind)) ?? all.find(q => ['culvert', 'arch_culvert'].includes(q.kind)); return st ? [st.x, st.z, st.kind] : null; })() };
    }, mode === 'legacy');
    info.push({ name: sc.name, mode, ...res });
    lap(`${sc.name} ${mode} laid ${res.n}, home ${res.home}`);
    if (!res.home) { await page.close(); continue; }
    const [hx, hz] = res.home;
    const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
    const shot = async name => { await page.evaluate(() => { window.__cb.qa.weather = true; }); await frames(10); await page.evaluate(() => window.__cb.qa.renderFull('medium')); const f = `${outDir}/${sc.name}-${mode}-${name}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 72 }); lap(f); };
    await page.evaluate(() => { window.__cb.store.getState().setHudHidden?.(true); window.__cb.qa.hideHud?.(true); });
    // aerial: orbit round the home, looking north-west so the ground behind is in view
    await page.evaluate(([x, z]) => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(x + 2, cb.world.groundAt(x, z), z); cb.cam.radius = 46; cb.cam.pitch = 0.6; cb.cam.yaw = 0.5; }, [hx, hz]);
    await shot('aerial');
    const eyeAt = async (tx, tz, nm, creek = false) => {
    // eye level: the spot is picked by LINE OF SIGHT (scripts/lotQaEye.mjs pickEye): the ray to the person and to the house clears the terrain (no crest or grass hump in the lens), no trunk on it, the person 3 u in front of the camera
    await page.evaluate(restoreTrees);
    const e = await page.evaluate(pickEye, { tx, tz, creek });
    if (!e) { lap(`${nm}: no eye spot`); return; }
    lap(`${nm}: eye clear person ${e.personClear.toFixed(2)} target ${e.targetClear.toFixed(2)} dist ${e.dist.toFixed(1)} rayblock ${e.blockedPerson}/${e.blockedTarget} under-roof ${e.over}`);
    // the trunks within 1.6 u of the sight line are hidden in this QA pose only (a trunk in the lens of a dense wood)
    const hid = await page.evaluate(hideTreesNear, { ax: e.ex, az: e.ez, bx: e.x, bz: e.z, r: 1.6 });
    await page.evaluate(([e]) => { const cb = window.__cb; cb.world.qaFigure?.(e.fx, e.fz); cb.qa.pose = { x: e.ex, y: e.ey, z: e.ez, lx: e.x, ly: e.gy, lz: e.z, fov: 66 }; }, [e]);
    if (args.includes('--debug')) lap(JSON.stringify(await page.evaluate(([e]) => {
      const cb = window.__cb, T = cb.THREE, rc = new T.Raycaster(); rc.camera = cb.ws.camera;
      rc.set(new T.Vector3(e.fx, e.fy + 6, e.fz), new T.Vector3(0, -1, 0));
      const down = rc.intersectObjects(cb.ws.scene.children, true).filter(h => h.object.type !== 'Sprite' && h.object.type !== 'Points').slice(0, 3).map(h => [h.object.name || h.object.type, +(e.fy + 6 - h.distance).toFixed(2)]);
      return { groundAt: +e.fy.toFixed(2), meshDown: down, eye: [e.ex, e.ey, e.ez], fig: [e.fx, e.fz] };
    }, [e])));
    await shot(nm);
    };
    // wide landform frame (mesa, saddle and ridge crop out of the close aerial): the whole lot from well back
    await page.evaluate(() => { const cb = window.__cb, h = cb.world.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2; cb.qa.pose = null; cb.cam.target.set(cx, cb.world.groundAt(cx, cz), cz); cb.cam.radius = Math.max(h.x1 - h.x0, h.z1 - h.z0) * 1.5 + 40; cb.cam.pitch = 0.5; cb.cam.yaw = 0.6; });
    await shot('wide');
    // --looks '[{"name":"west","x":-20,"z":18,"r":40,"pitch":0.45,"yaw":1.2}]': extra aerial frames at chosen targets (x, z in world units; yaw as the orbit camera uses it)
    for (const lk of JSON.parse(opt('--looks', '[]'))) {
      await page.evaluate(l => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(l.x, cb.world.groundAt(l.x, l.z), l.z); cb.cam.radius = l.r; cb.cam.pitch = l.pitch; cb.cam.yaw = l.yaw; }, lk);
      await shot(lk.name);
    }
    await eyeAt(hx, hz, 'eye');
    if (sc.lookCrossing && res.cross) {
      lap(`crossing ${res.cross}`);
      // from straight above, close in (the crowns of the trees on the banks hide a deck from the usual angle), then from the road a few steps short of it with a person on it
      await page.evaluate(([x, z]) => { const cb = window.__cb; cb.cam.target.set(x, cb.world.groundAt(x, z), z); cb.cam.radius = 9; cb.cam.pitch = 1.3; cb.cam.yaw = 0.3; cb.qa.pose = null; }, res.cross);
      await shot('crossing-aerial');
      await page.evaluate(async ([x, z]) => {
        const cb = window.__cb, { roadPlanOf } = await import('/src/sim/roadState.ts'), plan = roadPlanOf(cb.game.getState().game), st = plan.structures.find(q => Math.hypot(q.x - x, q.z - z) < 0.5);
        const at = d => plan.pts.reduce((b, p) => (Math.abs(p.s - (st.s0 + d)) < Math.abs(b.s - (st.s0 + d)) ? p : b));
        const t = at((st.s1 - st.s0) / 2), trunks = (cb.world.treeSpecs ?? []).map(q => [q.x, q.z, 0.12 + 0.2 * (q.scale ?? 1)]);
        // the camera stands where no trunk is near its line of sight to the deck (the trunks beside the road fill the lens from the usual spot): the clearest of the road points 5-16 units short of the crossing
        const clear = (c) => { let m = 9; const dx = t.x - c.x, dz = t.z - c.z, L = Math.hypot(dx, dz); for (const [x, z, r] of trunks) { const al = ((x - c.x) * dx + (z - c.z) * dz) / L; if (al < 0.2 || al > L + 2) continue; m = Math.min(m, (Math.abs((x - c.x) * dz - (z - c.z) * dx) / L - r) / Math.max(al, 0.3)); } return m; };   // (the tangent of the angle off the line of sight: above 1.1, a trunk or a crown is outside the lens: 66 degrees vertical is about 92 across at 1280x800)
        let c = at(-10), best = -9, cd = -10;
        for (let d = -15; d <= -6; d++) { const q = at(d), sc = Math.min(clear(q), 1.3) - 0.03 * Math.abs(d + 9); if (sc > best) { best = sc; c = q; cd = d; } }
        const pf = at(cd + 3.2);   // the person stands on the road 3 u ahead of the camera (it was 4 u short of the deck: out of view behind the camera's line)
        cb.world.qaFigure?.(pf.x, pf.z);
        cb.qa.pose = { x: c.x, y: c.y + 0.34, z: c.z, lx: t.x, ly: t.y + 0.3, lz: t.z, fov: 66 };
        return { ax: c.x, az: c.z, bx: t.x, bz: t.z, r: 1.6 };
      }, res.cross).then(seg => page.evaluate(hideTreesNear, seg));
      await shot(`crossing-eye-${res.cross[2]}`);   // (named by the crossing's kind: a culvert or a ford has no deck to show)
    }
    await page.close();
  }
} catch (e) { console.error('ERR', e.message); }
import('node:fs').then(fs => fs.writeFileSync(`${outDir}/info.json`, JSON.stringify(info)));
await browser.close(); vite.kill(); process.exit(0);
