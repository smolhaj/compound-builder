/**
 * Disaster visuals QA (gfx-disaster-1): a built place (cabin, barn, palisade) with a burning building, the flood, the wildfire front, a thunderstorm
 * flash, each at eye level (the camera put where a player would stand, facing the thing) and from above, day / dusk / night.
 *   flock /tmp/cb.lock node scripts/disasterGfxShots.mjs --scenes bfire-night,flood-day --out /tmp/claude-0/gfx/dis/after [--q high] [--w 1280 --h 800]
 * wildfire day by day: wildfire-warn-day wildfire-warn-night (2 days before the hit), wildfire-passed-day wildfire-passed-night (a day after the front ran over the place), wildfire-out-day (7 days after: nothing burns)
 * scenes: bfire-day bfire-dusk bfire-night ruin-day ruin-night flood-day flood-dusk wildfire-day wildfire-dusk wildfire-night storm-night
 * Frames are drawn on request (?lowrender, renderFull at --q), so the tier is the one you name, not the software-GL step-down.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5481)), outDir = resolve(opt('--out', '/tmp/claude-0/gfx/dis/after')), qual = opt('--q', 'high');
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const scenes = opt('--scenes', 'bfire-night').split(',');
// --variants "name=js;name=js": after a wildfire's first eye frame, run each js in the page (it gets `o`, the collapse-look object about to be set, to bend) and take an extra eye frame (for bisecting a look)
const variants = opt('--variants', '').split('@@').filter(Boolean).map(v => { const i = v.indexOf('='); return [v.slice(0, i), v.slice(i + 1)]; });
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
// --pick "scene-shot:x,y": name what is drawn at that pixel of the frame
const picks = opt('--pick', '').split(';').filter(Boolean).map(p => p.split(/[:,]/));
// scene: [kind, weather, doy, hour]
const SC = {
  'bfire-day': ['bfire', 'clear', 226, 14], 'bfire-dusk': ['bfire', 'clear', 226, 19.6], 'bfire-night': ['bfire', 'clear', 226, 22],
  'ruin-night': ['ruin', 'clear', 226, 22], 'ruin-day': ['ruin', 'clear', 226, 14],
  'plain-dusk': ['plain', 'clear', 226, 19.6], 'plain-night': ['plain', 'clear', 226, 22], 'plain-night-storm': ['plain', 'storm', 160, 22],
  'flood-day': ['flood', 'rain', 100, 13], 'flood-dusk': ['flood', 'rain', 100, 19.4],
  'wildfire-day': ['wildfire', 'clear', 226, 15], 'wildfire-dusk': ['wildfire', 'clear', 226, 19.6], 'wildfire-night': ['wildfire', 'clear', 226, 22.5],
  // (the fifth is days after the hit, the sixth the day the front passed over; the front has not passed in the plain wildfire scenes)
  'wildfire-warn-day': ['wildfire', 'clear', 226, 15, null, -2], 'wildfire-warn-night': ['wildfire', 'clear', 226, 22.5, null, -2],
  'wildfire-passed-day': ['wildfire', 'clear', 226, 15, null, 5, 4], 'wildfire-passed-night': ['wildfire', 'clear', 226, 22.5, null, 5, 4], 'wildfire-out-day': ['wildfire', 'clear', 226, 15, null, 8, 1],
  'storm-night': ['storm', 'storm', 160, 22],
  // other collapse nights (the shared night grade, sky glow and lift also act here): a flood at night, an ash winter, a grid-down night
  'flood-night': ['flood', 'rain', 100, 23], 'ashwinter-night': ['dis', 'clear', 226, 23, 'ash_winter'], 'ashwinter-day': ['dis', 'clear', 226, 13, 'ash_winter'], 'iceage-day': ['dis', 'clear', 20, 13, 'ice_age'], 'asteroid-day': ['dis', 'clear', 226, 13, 'asteroid'], 'griddown-night': ['dis', 'clear', 226, 23, 'grid_down'],
};
try {
  for (const name of scenes) {
    const [kind, mode, doy, hour, dis, after, passed] = SC[name];
    await page.goto(`http://localhost:${port}/?lowrender&clean&seed=7&region=plains`);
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
    await page.evaluate(async ([name, kind, mode, doy, hour, dis, after, passed]) => {
      const cb = window.__cb, G = cb.game, s = cb.store.getState();
      cb.qa.weather = true;
      s.setWeatherMode(mode); s.setSeasonMode(doy > 330 || doy < 80 ? 'winter' : doy < 270 ? 'summer' : 'fall'); s.setDayOfYear(doy); s.setTimeOfDay(hour);
      for (let i = 0; i < 16; i++) cb.weather.sim.update(5, doy < 270 ? 'summer' : 'fall', hour, mode); cb.valley?.snap?.();
      if (kind === 'bfire' || kind === 'ruin') {
        const { startFires } = await import('/src/sim/raidFire.ts');
        G.setState(st => {
          const g = structuredClone(st.game);
          if (kind === 'bfire') { startFires(g, g.structures.filter(x => /barn|cabin/.test(x.kind)).map(x => ({ structure: x.id, x: x.x, z: x.z }))); for (const f of g.raidFires ?? []) f.intensity = f.structure === g.structures[0].id ? 0.9 : 0.6; }
          else { // (whole RaidDamage records: the goals watcher reads `bill` and `supplied`; a bare {kind, x, z} threw in sim/materials shortfall)
            // the cabin and the barn are gone (the sim removes a structure that burned down) and a burn scar marks each; the wreck is drawn, the smoke rises
            const day = Math.floor(g.clock.t), scar = (id, c, what) => ({ id, kind: 'burn', x: c[0], z: c[1], day, done: 0, hours: 10, supplied: true, bill: {}, what });
            g.raidDamage = [scar('qa-burn-1', window.__home.cabin, 'the cabin'), scar('qa-burn-2', window.__home.barn, 'the barn')];
            g.structures = g.structures.filter(x => !/barn|cabin/.test(x.kind)); }
          return { game: g };
        });
      } else if (kind === 'flood' || kind === 'wildfire' || kind === 'dis') {
        const { triggerDisaster, tracksAt } = await import('/src/sim/disaster.ts');
        const dk = dis ?? (kind === 'flood' ? 'dam_flood' : 'wildfire');
        G.setState(st => {
          const g = structuredClone(st.game);
          g.gate.pending = null; g.gate.incoming = null; g.clock.speed = 0;
          g.disaster.mode = 'sandbox'; g.disaster.phase = 'peace'; triggerDisaster(g.disaster, 0, dk, g.seed, 14); g.disaster.hitAt = 20; g.disaster.warnAt = 6; g.disaster.fate = 'full';
          g.clock.t = 20 + (after ?? (kind === 'wildfire' ? 5 : 1)) + 0.25 + (hour - 12) / 24;   // (a wildfire five days after the hit: the ash has settled on the ground, as it does in play)
          g.disaster.phase = (after ?? 0) < 0 ? 'warning' : 'impact'; if (passed != null) { (g.disaster.done ??= []).push('fire_front'); (g.disaster.fx ??= {}).aftermath = { day0: 20 + passed, src: 'wildfire', lost: [], homeLost: false, covered: false, records: 'kept', claim: 'none' }; } g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
          return { game: g, resumeTo: null, dayCard: null };
        });
        cb.feltSync?.(true);
      }
    }, [name, kind, mode, doy, hour, dis, after, passed]);
    await page.waitForTimeout(1200);
    // The tier is set once for the page (so the per-frame logic, the fire's light included, runs at that tier too: renderFull alone lifts only the
    // draw, and the fire light is decided in the frame update, which would stay at the lowrender tier and leave the yard dark).
    const shot = async n => {
      await page.evaluate(async q => { const cb = window.__cb; if (cb.ws.quality !== q) { cb.ws.setGraphicsQuality(q); cb.world.setQuality(q); cb.weather.setQuality(q); } for (let i = 0; i < 4; i++) await cb.qa.renderNow(); }, qual);
      const f = `${outDir}/${name}-${n}.png`; await page.screenshot({ path: f }); console.log(f);
      for (const [w, px, py] of picks) if (w === `${name}-${n}`) console.log('PICK', px, py, JSON.stringify(await page.evaluate(([u, v]) => { const { THREE, ws } = window.__cb, r = new THREE.Raycaster(); r.camera = ws.camera; r.setFromCamera(new THREE.Vector2(u, v), ws.camera); return r.intersectObject(ws.scene, true).slice(0, 6).map(h => { const p = []; for (let o = h.object; o; o = o.parent) p.push(o.name || o.userData?.type || o.type); return { d: +h.distance.toFixed(1), at: h.point.toArray().map(q => +q.toFixed(1)), path: p.join('<') }; }); }, [px / W * 2 - 1, 1 - py / H * 2])));
    };
    const setPose = js => page.evaluate(new Function('return (async () => {' + js + '})()'));
    const settle = async (n = 20) => { await page.waitForTimeout(n * 100); };
    await page.evaluate(() => { window.__cb.store.setState({ hudHidden: true }); });
    if (kind === 'bfire' || kind === 'ruin' || kind === 'plain') {
      await setPose(`const { world, cam } = window.__cb, h = window.__home.cabin; cam.target.set(h[0] + 3, world.groundAt(h[0], h[1]), h[1]); cam.radius = 26; cam.pitch = 0.7; cam.yaw = 0.5;`);
      await settle(25); await shot('aerial');
      await setPose(`const cb = window.__cb, h = window.__home.cabin, gr = cb.world.groundAt; const x = h[0] + 3, z = h[1] + 8; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: h[0] + 3.5, ly: gr(h[0], h[1]) + 1.0, lz: h[1], fov: 62 };`);
      await settle(10); await shot('eye');
      await setPose(`const cb = window.__cb, h = window.__home.cabin, gr = cb.world.groundAt; const x = h[0] + 1.5, z = h[1] + 5.2; cb.world.qaFigure?.(h[0] + 3, h[1] + 4.2); cb.qa.pose = { x, y: gr(x, z) + 0.3, z, lx: h[0] + 4, ly: gr(h[0], h[1]) + 0.8, lz: h[1], fov: 66 };`);
      await settle(10); await shot('close');
      console.log('FIRELIGHT', JSON.stringify(await page.evaluate(() => { const l = window.__cb.ws?.scene?.getObjectByName('fire_light'); return l ? { vis: l.visible, I: l.intensity, d: l.distance, pos: l.position.toArray().map(v => +v.toFixed(1)) } : null; })));
      await setPose(`const cb = window.__cb; cb.qa.pose = null; const { world, cam } = cb, h = window.__home.cabin; cam.target.set(h[0] + 3, world.groundAt(h[0], h[1]) + 3, h[1]); cam.radius = 70; cam.pitch = 0.2; cam.yaw = 0.5;`);
      await settle(10); await shot('far');
    } else if (kind === 'flood') {
      // the water's edge nearest the camp: a dry sample beside a wet one, the camera on the dry side facing across the water
      await setPose(`const cb = window.__cb, gr = cb.world.groundAt, Hh = cb.world.feltHost(), lvl = cb.feltWorld.flood.level, h = window.__home.cabin; let best = null;
        const wet = (x, z) => gr(x, z) - Hh.creekWaterY(x) < lvl - 0.05;
        for (let x = 2; x < Hh.size - 2; x += 1.5) for (let z = 2; z < Hh.size - 2; z += 1.5) { if (wet(x, z) || !wet(x, z - 4)) continue; const d = Math.hypot(x - h[0], z - h[1]); if (d < 17) continue; if (!best || d < best.d) best = { x, z, d }; }
        window.__edge = best; window.__lvl = lvl; if (best) { const x = best.x, z = best.z + 1.2; cb.qa.pose = { x, y: gr(x, z) + 0.4, z, lx: x + 5, ly: Hh.creekWaterY(x) + lvl, lz: z - 14, fov: 66 }; }`);
      await settle(30); await shot('edge-eye');
      // the person stands on the bank, a stride from the water; the camera a little behind on the same bank, looking over the water
      await setPose(`const cb = window.__cb, gr = cb.world.groundAt, Hh = cb.world.feltHost(), e = window.__edge; if (e) { const dry = x => { let z = e.z - 7; for (let k = 0; k < 60 && gr(x, z) - Hh.creekWaterY(x, z) < window.__lvl + 0.03; k++) z += 0.25; return z; };
        const px = e.x - 0.9, x = e.x + 0.4, z = Math.max(dry(x), dry(px)) + 1.7; cb.world.qaFigure?.(px, dry(px) + 0.2); cb.qa.pose = { x, y: gr(x, z) + 0.36, z, lx: px - 1.2, ly: gr(x, z) + 0.05, lz: z - 6, fov: 62 }; }`);
      await settle(10); await shot('edge-person');
      await setPose(`const cb = window.__cb, gr = cb.world.groundAt, Hh = cb.world.feltHost(); const h = window.__home.cabin; const x = h[0] - 2, z = h[1] + 9; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: h[0] + 6, ly: gr(h[0], h[1]) + 0.3, lz: Hh.creekPt(h[0])[1], fov: 70 };`);
      await settle(10); await shot('camp-eye');
      await setPose(`const cb = window.__cb; cb.qa.pose = null; const { world, cam } = cb, Hh = world.feltHost(), [x, z] = Hh.creekPt(Hh.size * 0.5); cam.target.set(x, world.groundAt(x, z), z); cam.radius = 30; cam.pitch = 0.6; cam.yaw = 0.6;`);
      await settle(10); await shot('aerial');
    } else if (kind === 'wildfire') {
      await setPose(`const cb = window.__cb, { collapseLook } = await import('/src/sim/collapseLook.ts'); const az = collapseLook(cb.game.getState().game).az.fire, gr = cb.world.groundAt, h = window.__home.cabin; const x = h[0] + 3, z = h[1] + 8; const dx = Math.sin(az), dz = Math.cos(az); cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: x + dx * 30, ly: gr(x, z) + 1.6, lz: z + dz * 30, fov: 70 }; window.__az = az;`);
      await settle(30); await shot('eye');
      for (const [vn, js] of variants) { await page.evaluate(([js]) => { const ws = window.__cb.ws; if (!ws.__orig) ws.__orig = ws.setCollapseLook.bind(ws); ws.setCollapseLook = l => { const o = { ...l }; new Function('o', js)(o); return ws.__orig(o); }; }, [js]); await settle(5); await shot('eye-' + vn); }
      console.log('WX', JSON.stringify(await page.evaluate(async () => (await import('/src/engine/world/weather/WeatherRenderer.ts')).wxDebug())));
      console.log('SKY', JSON.stringify(await page.evaluate(() => { const w = window.__cb.ws, c = w._collapse; return { night: w._phase?.night, tod: window.__cb.store.getState().timeOfDay, amt: c.amt, dim: c.dim, isNight: c.night, fire: c.fireGlow, nightLift: c.nightLift, cast: c.cast.toArray(), lift: w._aerialLift }; })));
      await setPose(`const cb = window.__cb, az = window.__az, gr = cb.world.groundAt, h = window.__home.cabin; const x = h[0] + 3 - Math.sin(az) * 8, z = h[1] + 4 - Math.cos(az) * 8; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: h[0] + 3 + Math.sin(az) * 30, ly: gr(x, z) + 1.2, lz: h[1] + 4 + Math.cos(az) * 30, fov: 64 };`);
      await settle(10); await shot('eye-home');
      await setPose(`const cb = window.__cb, az = window.__az; cb.qa.pose = null; const { world, cam } = cb, h = window.__home.cabin; cam.target.set(h[0] + Math.sin(az) * 10, world.groundAt(h[0], h[1]) + 1, h[1] + Math.cos(az) * 10); cam.radius = 45; cam.pitch = 0.4; cam.yaw = az + Math.PI;`);
      await settle(10); await shot('aerial');
      if (args.includes('--more')) {
        // the line from high above, along its length, and from a stone's throw with a person for scale (`ahead` = how far on this side of the line)
        await setPose(`const cb = window.__cb, az = window.__az, m = (await import('/src/engine/world/season/fireMask.ts')).FIRE_UNIFORMS.uFireA.value, c = cb.world.camp, d = m.w ? m.z - c.x * m.x - c.z * m.y : 44; window.__d = d - 0.8 * cb.world.groundAt(c.x, c.z); const { world, cam } = cb; cam.target.set(c.x + Math.sin(az) * window.__d * 0.8, world.groundAt(c.x, c.z), c.z + Math.cos(az) * window.__d * 0.8); cam.radius = 60; cam.pitch = 0.85; cam.yaw = az + Math.PI;`);
        await settle(10); await shot('high');
        await setPose(`const cb = window.__cb, { cam } = cb; cam.pitch = 0.32; cam.radius = 42; cam.yaw = window.__az + Math.PI * 0.6;`);
        await settle(10); await shot('along');
        await setPose(`const cb = window.__cb, az = window.__az, gr = cb.world.groundAt, dx = Math.sin(az), dz = Math.cos(az), c = cb.world.camp, k = Math.sign(window.__d) || 1, at = (q, s) => [c.x + dx * q - dz * s, c.z + dz * q + dx * s]; const f = await import('/src/engine/world/season/fireMask.ts'), A = f.FIRE_UNIFORMS.uFireA.value; let q = window.__d - 30; if (A.w) for (let i = 0; i < 400; i++, q += 0.1) { const [x, z] = at(q, 0), B = f.FIRE_UNIFORMS.uFireB.value; if (f.fireS({ dx: A.x, dz: A.y, c: A.z, u0: B.x, ph: B.y }, x, gr(x, z), z) > 0) break; }
          const [ex, ez] = at(q - 7, 0), [px, pz] = at(q - 4.6, 0.7), [lx, lz] = at(q + 4, 0.4); cb.world.qaFigure?.(px, pz); cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.34, z: ez, lx, ly: gr(lx, lz) + 0.7, lz, fov: 62 };`);
        await settle(10); await shot('near');
      }
    } else if (kind === 'dis') {
      await setPose(`const cb = window.__cb, gr = cb.world.groundAt, h = window.__home.cabin; const x = h[0] + 3, z = h[1] + 8; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: h[0] + 3.5, ly: gr(h[0], h[1]) + 1.6, lz: h[1] - 6, fov: 70 };`);
      await settle(15); await shot('eye');
      await setPose(`const cb = window.__cb; cb.qa.pose = null; const { world, cam } = cb, h = window.__home.cabin; cam.target.set(h[0] + 3, world.groundAt(h[0], h[1]), h[1]); cam.radius = 26; cam.pitch = 0.6; cam.yaw = 0.5;`);
      await settle(10); await shot('aerial');
    } else if (kind === 'storm') {
      await setPose(`const cb = window.__cb, gr = cb.world.groundAt, h = window.__home.cabin; const x = h[0] + 3, z = h[1] + 8; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: h[0] + 3.5, ly: gr(h[0], h[1]) + 1.6, lz: h[1] - 4, fov: 70 };`);
      await settle(15); await shot('calm');
      // the strike is held (qaHoldFlash) so the frame catches it, and the camera is turned toward the storm's azimuth, where the bolt falls
      await setPose(`const cb = window.__cb, gr = cb.world.groundAt, h = window.__home.cabin, az = cb.weather.sim.stormAz; const x = h[0] + 3, z = h[1] + 8, dx = Math.cos(az), dz = Math.sin(az); cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: x + dx * 30, ly: gr(x, z) + 3.5, lz: z + dz * 30, fov: 74 }; cb.weather.qaStrike(az, 0.9);`);   // (the sky's azimuth is (cos, sin), not the bearing's (sin, cos))
      await shot('flash');
      await page.evaluate(() => { window.__cb.weather.qaHoldFlash = 0.45; });
      await shot('flash-half');
      await page.evaluate(() => { window.__cb.weather.qaHoldFlash = 0; });
      await settle(8); await shot('after');
      await page.evaluate(() => { window.__cb.weather.qaStrike?.(undefined, 0.9); });
      await setPose(`const cb = window.__cb; cb.qa.pose = null; const { world, cam } = cb, h = window.__home.cabin; cam.target.set(h[0] + 3, world.groundAt(h[0], h[1]), h[1]); cam.radius = 26; cam.pitch = 0.6; cam.yaw = 0.5;`);
      await shot('flash-aerial');
      await page.evaluate(() => { window.__cb.weather.qaHoldFlash = 0; });
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
