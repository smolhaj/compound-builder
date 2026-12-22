/**
 * Fortress frames 108 (derived from overlapSweep102.mjs): the same grown compound, then the fortress ring the sweep's `layDefenses` lays (stone wall, 4 towers, gate garage, motor court, second ring with a sally port), finished, and frames of the whole ring, the gate, a tower and the eye-level view at the gate.
 *   flock /tmp/cb.lock node scripts/fortSweep108.mjs --regions appalachia --lot alpine_bowl --relief 7 --seeds 48 --out /tmp/claude-0/fort108/f --views over,tower,peye --looks day:11:summer:clear,night:23:summer:clear
 * (overlap sweep 102 (Place 106 adds `--age 5|10|15`): per region and seed, a grown compound (the late kinds staked through the real placement tool, then finished) and aerial / eye frames
 * hunting roads, water, buildings, fences, fields and props that overlap. Also dumps pure-number probes (drive vs creek, camp vs water) as JSON lines.
 *   flock /tmp/cb.lock node scripts/fortSweep108.mjs --regions pnw,plains --seeds 7,21 --out /tmp/claude-0/overlap102/f --port 5841 [--views over,camp,gate,creek,eye] [--grown 1] [--quality medium]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5841)), outDir = resolve(opt('--out', '/tmp/claude-0/overlap102/f'));
const regions = opt('--regions', 'pnw').split(','), seeds = opt('--seeds', '7').split(',');
const views = opt('--views', 'over,camp,gate,creek,eye').split(',');
const looks = opt('--looks', 'day:11:summer:clear').split(',').map(l => { const [n, h, se, w] = l.split(':'); return { n, h: Number(h), se, w }; });
const only = opt('--only', '').split(',').filter(Boolean);
const grown = opt('--grown', '1') === '1', quality = opt('--quality', 'medium');
const [W, H] = opt('--size', '1280x800').split('x').map(Number);
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(600000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const EXTRA = [['boat_dock', 26, 0], ['marina', 30, 6], ['polytunnel', -24, 6], ['high_tunnel', -24, -14], ['orchard_terraced', 20, -22], ['pond', 8, 24], ['solar_array', -30, 0], ['helipad', 30, -14], ['vehicle_yard', 26, 22], ['sawmill', -30, 20], ['aquaponics', 4, 30], ['cabin_village', -34, -24], ['dome_geodesic', -40, 30]];
const KINDS0 = [['stone_house', -14, 6], ['guest_house', -12, -10], ['workshop', 10, 12], ['metal_garage', 18, 4], ['greenhouse', -4, 14], ['sheep_barn', -18, -2], ['root_cellar', 6, -12], ['water_tower', -22, 12], ['barn', 14, -8], ['chicken_coop', -7, 4], ['cottage', -26, -12], ['equipment_yard', 22, 14], ['apiary', 12, -16], ['field', 24, -4], ['garden', -2, -20]];
const SKIP = opt('--skip', '').split(',').filter(Boolean);
// --age 5 | 10 | 15 (Place 106): a young place (the first sheds, barn and beds), the late kit, or the late kit plus the whole EXTRA mix; --extra 1 is the same as --age 15
const AGE = Number(opt('--age', '0'));
const KINDS = (AGE === 5 ? KINDS0.slice(5) : AGE === 15 || opt('--extra', '0') === '1' ? [...KINDS0, ...EXTRA] : AGE === 10 ? [...KINDS0, ...EXTRA.slice(0, 4)] : KINDS0).filter(k => !SKIP.includes(k[0]));
const POSE = {
  over: () => { const { world, cam } = window.__cb, c = world.camp; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = window.__overR ?? 70; cam.pitch = 1.15; cam.yaw = 0.4; return 'ok'; },
  camp: () => { const { world, cam } = window.__cb, c = world.camp; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = 46; cam.pitch = 0.95; cam.yaw = 0.9; return 'ok'; },
  camp2: () => { const { world, cam } = window.__cb, c = world.camp; cam.target.set(c.x, world.groundAt(c.x, c.z), c.z); cam.radius = 46; cam.pitch = 0.95; cam.yaw = 3.9; return 'ok'; },
  gate: () => { const { world, cam } = window.__cb; const a = world.access, g = a.gate; cam.target.set(g.x, world.groundAt(g.x, g.z), g.z); cam.radius = 40; cam.pitch = 0.8; cam.yaw = 0.2; return 'ok'; },
  creek: () => { const { world, cam } = window.__cb, c = world.camp, cr = world.parcel.creek; if (!world.parcel.hasStream) return 'none'; const x = c.x + 6, z = cr.zAt(x); cam.target.set(x, world.groundAt(x, z), z); cam.radius = 50; cam.pitch = 0.9; cam.yaw = 0.6; return 'ok'; },
  bridge: () => { const { world, cam } = window.__cb, g = world.countyGaps?.[0]; if (!g) return 'none'; const z = (g.z0 + g.z1) / 2, x = world.county.x(z); cam.target.set(x, world.groundAt(x, z), z); cam.radius = 26; cam.pitch = 0.7; cam.yaw = 1.2; return 'ok'; },
  steep: () => { const { world, cam } = window.__cb; let best = 0, bz = 20; for (let z = -5; z < 70; z += 0.5) { const g = Math.abs(world.groundAt(world.county.x(z + 0.5), z + 0.5) - world.groundAt(world.county.x(z), z)) / 0.5; if (g > best) { best = g; bz = z; } } const x = world.county.x(bz); cam.target.set(x, world.groundAt(x, bz), bz); cam.radius = 26; cam.pitch = 0.75; cam.yaw = 1.0; return 'ok'; },   // (Place 106: the county road's steepest stretch)
  pad: () => { const { world, cam, game } = window.__cb; const st = game.getState().game.structures.find(q => q.kind === 'equipment_yard') ?? game.getState().game.structures.find(q => q.kind === 'field'); const x = st ? st.x : world.camp.x, z = st ? st.z : world.camp.z; cam.target.set(x, world.groundAt(x, z), z); cam.radius = 36; cam.pitch = 1.0; cam.yaw = 0.5; return 'ok'; },
  yard: () => { const { world, cam } = window.__cb, y = world.access.yard; cam.target.set(y.x, world.groundAt(y.x, y.z), y.z); cam.radius = 30; cam.pitch = 1.0; cam.yaw = 0.5; return 'ok'; },
  farm0: () => window.__farmPose(0), farm1: () => window.__farmPose(1), farm2: () => window.__farmPose(2),
  kind: () => { const { world, cam, game } = window.__cb; const k = window.__wantKind; const st = game.getState().game.structures.find(q => q.kind === k); if (!st) return 'none'; cam.target.set(st.x, world.groundAt(st.x, st.z), st.z); cam.radius = k.startsWith('dome') ? 70 : (window.__kr ?? 34); cam.pitch = 0.9; cam.yaw = 0.7; return 'ok'; },
  tower: () => { const { world, cam, game } = window.__cb; const st = game.getState().game.structures.find(q => q.kind === 'watchtower_wood'); if (!st) return 'none'; cam.target.set(st.x, world.groundAt(st.x, st.z), st.z); cam.radius = 16; cam.pitch = 0.75; cam.yaw = 0.7; return 'ok'; },
  gar: () => { const { world, cam, game } = window.__cb; const g = game.getState().game.structures.find(q => q.kind === 'gate_garage'); if (!g) return 'none'; cam.target.set(g.x, world.groundAt(g.x, g.z), g.z); cam.radius = 24; cam.pitch = 0.7; cam.yaw = 2.2; return 'ok'; },
  peye: () => { const { world, cam, game } = window.__cb, c = world.camp; const p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const ts = game.getState().game.structures.filter(q => q.kind === 'gate_garage' || /^watchtower/.test(q.kind)).sort((a, b) => (b.kind === 'gate_garage') - (a.kind === 'gate_garage')).slice(0, 1).concat([]).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); const t = ts[0]; if (!t) return 'none'; const dx = t.x - p.x, dz = t.z - p.z, l = Math.hypot(dx, dz) || 1; const [ex, ez] = world.openSpotNear(p.x - dx / l * 3, p.z - dz / l * 3, 0.8); cam.placeEye(ex, ez, t.x, t.z, 0.45); return 'ok'; },
  eye: () => { const { world, cam } = window.__cb, c = world.camp; const p = world.family.positions()[0] ?? { x: c.x, z: c.z }; const [ex, ez] = world.openSpotNear(p.x - 4, p.z + 3, 0.8); cam.placeEye(ex, ez, p.x + 4, p.z - 2, 0.45); return 'ok'; },
};
try {
  for (const region of regions) for (const seed of seeds) {
    await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=${seed}&region=${region}${opt('--lot', '') ? `&lot=${opt('--lot', '')}&relief=${opt('--relief', 8)}` : ''}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 600000 });
    await page.evaluate(q => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality(q); window.__cb.qa.hideHud?.(true); const s = store.getState(); s.setWeatherMode('clear'); }, quality);
    await page.evaluate(() => { window.__farmPose = i => { const { world, cam } = window.__cb, f = world.farms[i]; if (!f) return 'none'; cam.target.set(f.x, world.groundAt(f.x, f.z), f.z); cam.radius = 48; cam.pitch = 1.0; cam.yaw = 0.5; return 'ok'; }; });
    await page.evaluate(r => { window.__overR = r; }, Number(opt('--over-r', 70)));
    const tag = `${region}-s${seed}${opt('--lot', '') ? '-' + opt('--lot', '') : ''}`;
    if (grown) {
      const res = await page.evaluate(async list => {
        const cb = window.__cb, c = cb.world.camp, G = cb.game, out = [];
        G.setState({ game: { ...G.getState().game, money: 1e8 } });
        for (const [k, dx, dz] of list) {
          const sp = cb.tool.findSpot(k, c.x + dx, c.z + dz, 0, 40);
          if (!sp) { out.push(k + ' NOSPOT'); continue; }
          const before = G.getState().game.structures.length;
          cb.tool.setKind(k); cb.tool.hoverAt(sp[0], sp[1], 0); cb.tool.placeHere(); cb.tool.setKind(null);
          out.push(k + (G.getState().game.structures.length > before ? '' : ' REFUSED'));
        }
        const { blueprintOf } = await import('/src/sim/construction.ts');
        const g = structuredClone(G.getState().game);
        for (const st of g.structures) { st.stage = blueprintOf(st).stages.length; st.supplied = true; st.finishedAt = 0; st.done = 0; }
        G.setState({ game: g });
        return out;
      }, KINDS);
      console.log(tag, 'staked', res.join(','));
      await page.waitForTimeout(1500);
    }
    {
      const res = await page.evaluate(async () => {
        const cb = window.__cb, G = cb.game, geo = cb.store.getState().siteGeo;
        const { blueprintOf } = await import('/src/sim/construction.ts');
        const { planFortress } = await import('/src/sim/fortress.ts');
        window.__fortNotes = planFortress(G.getState().game, geo ?? {}, { scope: 'core', towers: 4, towerKind: 'watchtower_wood', passage: false, rings: 2, ringWall: 'stone_wall', ringSally: true, motorCourt: true, wall: 'stone_wall' }).notes;
        const r = G.getState().fortifyRing(geo ?? {}, { scope: 'core', towers: 4, towerKind: 'watchtower_wood', passage: false, rings: 2, ringWall: 'stone_wall', ringSally: true, motorCourt: true, wall: 'stone_wall' });
        const g = structuredClone(G.getState().game);
        for (const st of g.structures) { st.stage = blueprintOf(st).stages.length; st.supplied = true; st.finishedAt = 0; st.done = 0; }
        for (const run of g.perimeter) { run.done = run.hours; run.supplied = true; run.finishedAt = 0; }
        G.setState({ game: g });
        return { ...r, notes: window.__fortNotes, garage: g.structures.filter(s => s.kind === 'gate_garage').length, court: g.structures.filter(s => s.kind === 'motor_court').length, towers: g.structures.filter(s => /^watchtower/.test(s.kind)).length };
      });
      console.log(region + '-s' + seed, 'fortified', JSON.stringify(res));
      await page.waitForTimeout(1500);
    }
    // numbers: drive and county road vs water
    console.log(tag, 'probe', JSON.stringify(await page.evaluate(() => {
      const { world } = window.__cb, a = world.access, P = world.parcel, wet = [];
      const lines = { drive: a.drive };
      for (const [n, pts] of Object.entries(lines)) { let k = 0; for (const [x, z] of pts ?? []) if (P.isCreek(x, z)) k++; wet.push(n + ':' + k + '/' + (pts?.length ?? 0)); }
      return { wet, camp: [world.camp.x, world.camp.z], campWet: P.isCreek(world.camp.x, world.camp.z) };
    })));
    for (const v of views) {
      const kk = v.startsWith('k_') ? v.slice(2) : null;
      if (kk) await page.evaluate(([k, r]) => { window.__wantKind = k; window.__kr = r; }, [kk, Number(opt('--kr', 34))]);
      const r = await page.evaluate(`(${POSE[kk ? 'kind' : v].toString()})()`);
      if (r === 'none') { console.log(`${tag}-${v} SKIP`); continue; }
      for (const L of looks) {
        await page.evaluate(L => { const s = window.__cb.store.getState(); s.setSeasonMode(L.se); s.setTimeOfDay(L.h); s.setWeatherMode(L.w); }, L);
        await page.waitForTimeout(300);
        // the drawn season, the lake's ice and the grass ease over real seconds and ?lowrender draws only on request: run frames for --settle ms so a forced season is the season shown (Place 106: the "near-white lake" was the January ice of the clock easing out)
        const settle = Number(opt('--settle', 0));
        if (settle > 0) await page.evaluate(async ms => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await window.__cb.qa.renderNow(); await new Promise(r => setTimeout(r, 120)); } }, settle);
        // (the lake's ice eases by the frame's real dt, which ?lowrender keeps near zero: put it where the shown season has it, or a summer frame draws the clock's January ice)
        await page.evaluate(se => { const lk = window.__cb.world.lakes; if (lk?.setIce) lk.setIce(se === 'winter' ? 1 : 0, 100); }, L.se);
        await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
        await page.waitForTimeout(200);
        const f = `${outDir}/${tag}-${v}-${L.n}.png`;
        await page.screenshot({ path: f }); console.log(f);
        if (opt('--pick', '')) {
          const [px, py] = opt('--pick', '').split(',').map(Number);
          console.log('PICK', JSON.stringify(await page.evaluate(([px, py, W, H]) => {
            const cb = window.__cb, T = cb.THREE, cam = cb.ws.camera, rc = new T.Raycaster();
            rc.setFromCamera(new T.Vector2(px / W * 2 - 1, -(py / H) * 2 + 1), cam);
            const hits = rc.intersectObjects(cb.ws.scene.children, true).slice(0, 8);
            const chain = o => { const a = []; for (let q = o; q && a.length < 6; q = q.parent) a.push(q.name || q.type); return a.join('<'); };
            return hits.map(h => ({ d: +h.distance.toFixed(2), p: [h.point.x, h.point.y, h.point.z].map(v => +v.toFixed(2)), chain: chain(h.object), mat: h.object.material?.name || h.object.material?.type, det: (m => m ? { col: m.color?.getHexString?.(), em: m.emissive?.getHexString?.(), map: !!m.map, rough: m.roughness, defs: Object.keys(m.defines ?? {}).join(), obc: !!m.onBeforeCompile && m.onBeforeCompile.toString().length, rs: h.object.receiveShadow, cs: h.object.castShadow, ro: h.object.renderOrder, y: h.object.position.y, vis: h.object.visible } : null)(h.object.material) }));
          }, [px, py, W, H])));
        }
      }
    }
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
