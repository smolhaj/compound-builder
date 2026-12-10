/**
 * Fortress showcase gallery (proof of concept): a walled fortress compound assembled from a fresh seeded game through the real build actions,
 * then a deterministic gallery. It starts from the mountain showcase preset (src/game/showcase.ts: road, lodge, two stone rings with towers,
 * gate garage, motor court, sally port, razor wire, rock-face drainage, fleet) and adds what the preset leaves out through the same store and
 * placement-tool actions a player has: wall-top electric fence, a floodlight tower, a bunker with its armory (control room and armory), a moat
 * with a covered bridge across it.
 *   flock /tmp/cb.lock node scripts/showcase/fortress.mjs --out /tmp/claude-0/show-fortress [--port 5981] [--w 1280 --h 800] [--only build,frames,raid]
 * Frames are never committed; the build report lands in <out>/build.json.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), outDir = resolve(opt('--out', '/tmp/claude-0/show-fortress')), q = opt('--q', 'medium');
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const only = opt('--only', 'build,frames,raid').split(',');
const tag = `${W}x${H}`;
const SHOTS = opt('--shots', '') ? opt('--shots', '').split(',') : null;   // only frames whose name starts with one of these
mkdirSync(outDir, { recursive: true });
const LOT = 'region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600';
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });

const SIZES = [[1280, 800], [1512, 860]];
/** The gallery: positions come from the built game (gate garage, ring, towers, bunker, moat), every frame at both sizes. */
async function frames(page) {
  const log = [];
  const settle = async () => { for (let i = 0; i < 2; i++) { await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(250); } };
  const shot = async name => { if (SHOTS && !SHOTS.some(p => name.startsWith(p))) return; for (const [w, h] of SIZES) { await page.setViewportSize({ width: w, height: h }); await settle(); await page.screenshot({ path: `${outDir}/${name}-${w}x${h}.png` }); } console.error('shot', name); log.push(name); };
  const L = await page.evaluate(() => {
    const cb = window.__cb, g = cb.game.getState().game, w = cb.world;
    const ring = g.perimeter.filter(r => r.kind === 'stone_wall').sort((a, b) => b.pts.length - a.pts.length)[0];
    const cx = ring.pts.reduce((a, p) => a + p[0], 0) / ring.pts.length, cz = ring.pts.reduce((a, p) => a + p[1], 0) / ring.pts.length;
    const ga = g.structures.find(s => s.kind === 'gate_garage'), ha = g.structures.find(s => s.kind === 'bunker_hatch');
    let ox = ga.x - cx, oz = ga.z - cz; const ol = Math.hypot(ox, oz); ox /= ol; oz /= ol;
    const moat = g.perimeter.find(r => r.kind === 'moat'), br = g.perimeter.find(r => r.kind === 'covered_bridge');
    const towers = g.structures.filter(s => s.kind.startsWith('watchtower')).map(s => ({ kind: s.kind, x: s.x, z: s.z }));
    const court = g.structures.find(s => s.kind === 'motor_court');
    const comms = g.structures.find(s => s.kind === 'bunker_comms');
    const mid = a => a ? [(a.pts[0][0] + a.pts.at(-1)[0]) / 2, (a.pts[0][1] + a.pts.at(-1)[1]) / 2] : null;
    return { center: [cx, cz], garage: [ga.x, ga.z], out: [ox, oz], hatch: ha ? [ha.x, ha.z] : null, comms: comms ? [comms.x, comms.z] : null, moat: mid(moat), bridge: mid(br), towers, court: court ? [court.x, court.z] : null, camp: [w.camp.x, w.camp.z] };
  });
  console.error(JSON.stringify(L));
  const orbit = (r, pitch, yaw, x, z, lift = 0.8) => page.evaluate(([r, pitch, yaw, x, z, lift]) => { const { world, cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(x, world.groundAt(x, z) + lift, z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [r, pitch, yaw, x, z, lift]);
  const set = (o) => page.evaluate(o => { const st = window.__cb.store.getState(); if (o.hour !== undefined) st.setTimeOfDay(o.hour); if (o.bp !== undefined) st.setBlueprint(o.bp); if (o.weak !== undefined) st.setWeakView(o.weak); if (o.sight !== undefined) st.setSightMode(o.sight); if (o.ug !== undefined) st.setUnderground(o.ug); if (o.view) st.setBuildingView(o.view); }, o);
  const person = (x, z, fx, fz) => page.evaluate(([x, z, fx, fz]) => { const a = [...window.__cb.world.family._agents.values()][0]; if (!a) return false; a.x = x; a.z = z; a.rot = Math.atan2(fx - x, fz - z); a.via = []; a.viaFor = null; return true; }, [x, z, fx, fz]);
  const eye = (ex, ez, tx, tz, h) => page.evaluate(([ex, ez, tx, tz, h]) => { window.__cb.cam.placeEye(ex, ez, tx, tz, h); }, [ex, ez, tx, tz, h]);

  // an eye-level camera that is not inside anything: try spots round the thing looked at (nearest the wanted bearing first), keep the first with a clear
  // view (nothing within 0.35 of the eye, not inside a closed mesh, nothing between the eye and the target) and put the camera there; null when none.
  const eyeAt = (look, bearing, radii, eyeH, lookH = 0.25) => page.evaluate(([look, bearing, radii, eyeH, lookH]) => {
    const cb = window.__cb, T = cb.THREE, w = cb.world, scene = cb.ws.scene, rc = new T.Raycaster();
    const cands = [];
    for (const r of radii) for (let k = 0; k < 16; k++) { const a = bearing + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 9); cands.push([look[0] + Math.cos(a) * r, look[1] + Math.sin(a) * r]); }
    const meshes = [];
    scene.traverse(o => { if (o.isMesh && o.visible && o.geometry && o.material && !Array.isArray(o.material) && o.material.opacity !== 0) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 80) meshes.push(o); } });
    const sides = meshes.map(m => m.material.side); meshes.forEach(m => { m.material.side = T.DoubleSide; });
    const solid = h => h.object.material.opacity > 0.5 || h.object.material.opacity === undefined;
    const backFace = (h, dir) => { if (!h.face) return false; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); return n.dot(dir) > 0.02; };
    let picked = null;
    for (const [x, z] of cands) {
      const eye = new T.Vector3(x, w.groundAt(x, z) + eyeH, z), tgt = new T.Vector3(look[0], w.groundAt(look[0], look[1]) + lookH, look[1]);
      const d = tgt.clone().sub(eye), dist = d.length(); d.normalize();
      let ok = true;
      for (const dir of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]]) {
        const v = new T.Vector3(...dir).normalize(); rc.set(eye, v); rc.far = 3;
        const hit = rc.intersectObjects(meshes, false).find(solid);
        if (hit && (hit.distance < 0.3 || backFace(hit, v))) { ok = false; break; }
      }
      if (!ok) continue;
      rc.set(eye, d); rc.far = dist;
      const hits = rc.intersectObjects(meshes, false).filter(solid);
      if (hits.length && hits[0].distance < dist * 0.85) continue;
      picked = [x, z]; break;
    }
    meshes.forEach((m, i) => { m.material.side = sides[i]; });
    if (picked) cb.cam.placeEye(picked[0], picked[1], look[0], look[1], eyeH);
    return picked;
  }, [look, bearing, radii, eyeH, lookH]);
  const [gx, gz] = L.garage, [ox, oz] = L.out, [cx, cz] = L.center, px = -oz, pz = ox;
  const around = L.center;
  // 1-2 aerial, day and night
  await set({ hour: 10, bp: false, weak: false, sight: 'off', ug: false });
  await orbit(46, 0.55, 0.9, cx, cz); await shot('01-aerial-day');
  await orbit(26, 0.95, 0.9, cx, cz); await shot('02-top-day');
  await set({ hour: 22 }); await orbit(46, 0.5, 0.9, cx, cz); await shot('03-aerial-night');
  // gate with a person, eye level, day and night
  await set({ hour: 11 });
  const pAt = L.court ? [L.court[0] + ox * 3.4, L.court[1] + oz * 3.4] : [gx + ox * 5, gz + oz * 5];
  await person(pAt[0], pAt[1], gx, gz);
  const ang = Math.atan2(oz, ox);
  const e1 = await eyeAt(pAt, ang, [4.5, 5.5, 7, 9], 0.4, 0.2); console.error('gate eye', JSON.stringify(e1));
  await shot('04-gate-eye-person-day');
  await set({ hour: 22 }); await shot('05-gate-eye-person-night');
  // the moat and its bridge
  await set({ hour: 11 });
  if (L.bridge) {
    await orbit(15, 0.5, Math.atan2(ox, oz) + 0.6, L.bridge[0], L.bridge[1], 0.3); await shot('06-moat-bridge-day');
    const e = await eyeAt(L.bridge, Math.atan2(oz, ox) + Math.PI / 2, [9, 11, 13, 15], 1.0, 0.25); console.error('moat eye', JSON.stringify(e));
    if (e) await shot('06b-moat-bridge-eye-day');
  }
  // a guard on a tower post (tasks 'watch' put the walkers on posts; the raid frame below shows guards on the wall deck, which the battle stands there)
  const deck = await page.evaluate(() => { const cb = window.__cb, G = cb.game, w = cb.world; const g = structuredClone(G.getState().game); g.personState.forEach(ps => { ps.task = 'watch'; ps.target = null; }); G.setState({ game: g }); for (let i = 0; i < 1500; i++) w.updatePeople(0.1, G.getState().game, 14, 1); return w.family.positions().map(p => ({ id: p.id, x: p.x, z: p.z, y: p.y })); });
  console.error('watch people', JSON.stringify(deck));
  const gd = deck.find(d => L.towers.some(t => Math.hypot(t.x - d.x, t.z - d.z) < 1.5)) ?? deck[0];
  if (gd) { const e = await eyeAt([gd.x, gd.z], 0.8, [3.5, 4.5, 5.5], 0.5, 0.75); console.error('guard eye', JSON.stringify(e)); await shot('07-tower-guard-day'); }
  // towers + floodlights at night
  const fl = L.towers.find(t => t.kind === 'watchtower_flood'); console.error('flood tower', JSON.stringify(fl));
  if (fl) { await set({ hour: 22 }); await orbit(9, 0.3, 0.9, fl.x, fl.z, 0.9); await shot('08-floodlight-tower-night'); await set({ hour: 11 }); await shot('08b-floodlight-tower-day'); }
  // overlays
  await orbit(40, 0.6, 0.9, cx, cz);
  await set({ bp: true }); await page.waitForTimeout(1000); await shot('09-blueprint-aerial');
  await orbit(11, 0.85, Math.atan2(ox, oz), gx, gz); await page.waitForTimeout(500); await shot('10-blueprint-gate-closeup');
  await set({ bp: false });
  // a stretch of the outer wall left to go to brush (the state a neglected wall reaches: brush up against it hides a climber and shades the cameras)
  await page.evaluate(() => { const G = window.__cb.game, g = structuredClone(G.getState().game); const r = g.perimeter.filter(r => r.kind === 'stone_wall').sort((a, b) => b.pts.length - a.pts.length)[0]; r.brush = 1; G.setState({ game: g }); });
  await orbit(40, 0.6, 0.9, cx, cz); await set({ weak: true }); await page.waitForTimeout(800); console.error('weak spots', await page.evaluate(async () => { const m = await import('/src/sim/wallTops.ts'); return m.weakSpots(window.__cb.game.getState().game, []).length; })); await shot('11-weak-spots');
  const ws0 = await page.evaluate(async () => { const m = await import('/src/sim/wallTops.ts'); return m.weakSpots(window.__cb.game.getState().game, []).map(w => ({ kind: w.kind, x: w.x, z: w.z })); });
  console.error('weak spots after brush', JSON.stringify(ws0));
  if (ws0[0]) { await orbit(12, 0.6, 0.9, ws0[0].x, ws0[0].z, 0.5); await shot('11b-weak-spot-closeup'); }
  await set({ weak: false });
  const sightN = async (mode, pt) => { await page.evaluate(([mode, pt]) => { const cb = window.__cb; cb.store.getState().setSightMode(mode); if (pt) { cb.sight.set('viewshed', { x: pt[0], z: pt[1], eye: 1.7 }); cb.store.getState().setSightPicked(true); } for (let i = 0; i < 4; i++) cb.sight.update(6 + i); }, [mode, pt]); await page.waitForTimeout(1500); for (let i = 0; i < 4; i++) await page.evaluate(() => { window.__cb.sight.update(20); return window.__cb.qa.renderNow(); }); };
  await orbit(46, 0.75, 0.9, cx, cz, 0.5);
  await sightN('viewshed', [L.towers[0].x, L.towers[0].z]); await shot('12-sightlines-viewshed-tower');
  await sightN('road'); await shot('12b-sightlines-road');
  await set({ hour: 22 }); await sightN('night'); await shot('13-sightlines-night');
  await set({ sight: 'off', hour: 11 });
  // underground view (U): the bunker, armory room and stores
  const bk = L.comms ?? L.hatch;
  if (bk) { await set({ ug: true }); await orbit(10, 0.9, 0.6, bk[0], bk[1], -0.2); await shot('14-underground-bunker'); await set({ ug: false }); }
  // a live battle on the fortress (the QA demo fight: defenders to the tower, wall and sandbag posts, raiders from one edge); the battle camera frames it
  await set({ hour: 2.3, ug: false, bp: false, sight: 'off' });
  await page.evaluate(() => { window.__cb.demoBattle(); });
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(200); }
  for (let k = 1; k <= 6; k++) {
    for (let i = 0; i < 10; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(400); }
    const bt = await page.evaluate(async () => { const { useBattleStore } = await import('/src/store/battleStore.ts'); return +useBattleStore.getState().t.toFixed(1); });
    console.error('battle t', bt);
    await shot(`15-battle-${k}-t${String(bt).replace('.', '_')}`);
  }
  return log;
}

/** One frame set from a raid cutscene on this fortress: the built game is carried into a normal (not lowrender) page, a night crew is staged, and the cutscene is pumped by hand (as raidMovie.mjs does). */
async function raidFrames(browser, gameJson) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror(raid):', e.message));
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.__manual = false; window.__q = []; window.__fakeNow = 0;
    window.requestAnimationFrame = cb => { if (!window.__manual) return real(cb); window.__q.push(cb); return window.__q.length; };
    window.__pump = ms => { window.__fakeNow += ms; const q = window.__q; window.__q = []; for (const cb of q) cb(window.__fakeNow); };
  });
  await page.goto(`http://localhost:${port}/?seed=7&${LOT}`);
  await page.waitForFunction(() => window.__cb, null, { timeout: 600000 });
  await page.evaluate(q => window.__cb.store.getState().setQuality(q), q);
  const frames0 = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  const hour0 = 2.25;
  const info = await page.evaluate(async ([gj, hour0]) => {
    const cb = window.__cb, G = cb.game;
    const { planSiege } = await import('/src/sim/siege.ts');
    const g = JSON.parse(gj), SUB = 0.25 / 24;
    const day = Math.floor(g.disaster.hitAt + 20);
    g.clock.t = Math.round((day - 0.25 + hour0 / 24) / SUB) * SUB; g.clock.ticks = Math.round(g.clock.t / SUB); g.clock.speed = 0;
    g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
    g.stock.canned = 20; g.stock.meds = 3; g.stock.sandbags = 3; g.stock.dog = 1; g.armory.ammo['556'] = 2000;
    for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
    let ed = 0;
    for (let d = 1; d < 3000 && !ed; d++) { const p = planSiege({ kind: 'gang', size: 10, temper: 'hard', hour: hour0, seed: g.seed * 131 + d * 7 + 1, fought: true, fightSeconds: 90 }); if (p.scenes.length >= 4 && p.scenes.some(sc => sc.kind === 'fires')) ed = d; }
    g.gate.pending = { id: 'e9', kind: 'gang', day: ed, title: 'An armed crew', dossier: ["10 of them, organized, rifles.", 'They know what they want, and they think you have it.'], size: 10, armed: true, strength: 120, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'parley', 'defend', 'trade'], temper: 'hard' };
    G.getState().load(g);
    return { day: ed, structures: g.structures.length };
  }, [gameJson, hour0]);
  console.error('raid staged', JSON.stringify(info));
  await frames0(10); await page.waitForTimeout(3500);
  await page.getByRole('button', { name: /^Defend/ }).click();
  await page.getByRole('button', { name: 'Watch', exact: true }).click();
  await frames0(3);
  const q0 = await page.evaluate(() => window.__cb.store.getState().quality);
  await page.evaluate(() => { window.__manual = true; });
  await page.waitForFunction(() => window.__q.length > 0, null, { polling: 100 });
  await page.evaluate(() => { window.__fakeNow = performance.now(); window.__pump(16); window.__pump(16); });
  const FPS = 12; let n = 0, taken = 0, offerHold = 0;
  for (; n < 4000 && taken < 12; n++) {
    const ph = await page.evaluate(([q0, FPS]) => { const cb = window.__cb; window.__pump(1000 / FPS); const w = cb.store.getState(); if (w.quality !== q0) w.setQuality(q0); w.setPerfNotice(null); return cb.game.getState().cutscene?.phase; }, [q0, FPS]);
    if (n % 12 === 0) { const off = await page.evaluate(() => window.__cb.game.getState().cutscene?.offer ?? null); if (off != null) { offerHold++; if (offerHold >= 3) { await page.evaluate(() => window.__cb.game.getState().midStance(null)); offerHold = 0; } } else offerHold = 0; }
    if (ph === 'aftermath' || (ph !== 'playing' && ph !== 'prompt')) break;
    if (n % 100 === 30) {
      await page.evaluate(() => new Promise(r => setTimeout(r, 40)));
      const label = await page.evaluate(async () => { const { useCutsceneView } = await import('/src/store/cutsceneStore.ts'); return useCutsceneView.getState().view?.sceneLabel ?? ''; });
      await page.screenshot({ path: `${outDir}/15-raid-night-${String(++taken).padStart(2, '0')}-1280x800.png` });
      console.error('raid frame', taken, 'n', n, label);
    }
  }
  await page.setViewportSize({ width: 1512, height: 860 });
  await page.evaluate(() => { window.__pump(16); window.__pump(16); });
  await page.evaluate(() => new Promise(r => setTimeout(r, 200)));
  await page.screenshot({ path: `${outDir}/15-raid-night-last-1512x860.png` });
  await page.close();
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.75&clean&seed=7&${LOT}&showcase=mountain&rings=2&wall=stone&layout=shelf`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow && window.__showcase, null, { timeout: 900000 });
  const report = await page.evaluate(() => window.__showcase);
  if (report.error) { console.error(report.error); process.exit(2); }
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('low'); store.getState().setTimeOfDay(10); store.getState().setWeatherMode('clear'); store.getState().setSeasonMode('summer'); });
  for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }

  // ── what the preset leaves out, through the same actions ──
  const extra = await page.evaluate(async () => {
    const cb = window.__cb, G = cb.game, tool = cb.tool, fence = cb.fence, out = [];
    const gs = () => G.getState().game;
    const finish = () => G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; } g.utilities.lit = ['x']; g.money += 500000; for (const k of Object.keys(g.stock)) g.stock[k] = Math.max(g.stock[k], 400); return { game: g }; });
    const ok = (step, good, note) => out.push({ step, ok: good, note });
    const stake = (kind, x, z, rot) => { const n = gs().structures.length; tool.setKind(kind); tool.hoverAt(x, z, rot); tool.placeHere(); tool.setKind(null); cb.store.getState().setUnderground(false); return gs().structures.length > n; };
    const near = (kind, x, z, rots = [0, 1, 2, 3], r = 8) => { for (const rot of rots) for (let d = 0; d <= r; d += 1.5) for (let a = 0; a < (d ? 8 : 1); a++) { const px = x + Math.cos(a * Math.PI / 4) * d, pz = z + Math.sin(a * Math.PI / 4) * d; const sp = tool.findSpot(kind, px, pz, rot, 0.6); if (sp && stake(kind, sp[0], sp[1], rot)) return sp; } return null; };
    const g0 = gs();
    const ring = g0.perimeter.filter(r => r.kind === 'stone_wall').sort((a, b) => b.pts.length - a.pts.length)[0];
    const garage = g0.structures.find(s => s.kind === 'gate_garage'), hatch = g0.structures.find(s => s.kind === 'bunker_hatch');
    const inner = g0.perimeter.filter(r => r.kind === 'stone_wall' && r.id !== ring?.id && !r.razor)[0];
    if (inner) { const e = G.getState().addElectric(inner.id, false); ok('Electric fence on the inner ring wall top', !e, e ?? undefined); }
    if (garage) { const sp = near('watchtower_flood', garage.x - 4, garage.z + 4, [0], 10); ok('Floodlight tower at the gate', !!sp, sp ? undefined : 'no spot'); }
    if (hatch) for (const [k, label] of [['bunker_comms', 'Control room and armory'], ['bunker_dorm', 'Bunkroom'], ['bunker_stores', 'Storeroom']]) { const sp = near(k, hatch.x, hatch.z, [0, 1, 2, 3], 6); ok(label, !!sp, sp ? undefined : 'no spot'); }
    finish();
    // a moat: an arc round the gate side of the outer wall (ends run into the wall), the access road crossing it once, on a covered bridge (the fence tool, like a player draws it)
    if (garage && ring) {
      const draw = (kind, pts) => { try { return draw0(kind, pts); } catch (e) { return 'ERR ' + e.stack.split('\n').slice(0, 4).join(' | '); } };
      const draw0 = (kind, pts) => { const n = gs().perimeter.length; fence.setKind(kind); for (const p of pts) fence.addPoint(p[0], p[1]); fence.finish(); fence.setKind(null); return gs().perimeter.length > n ? gs().perimeter.at(-1).id : (G.getState().toolProblem ?? 'nothing laid'); };
      const isId = v => /^[a-z]+\d+$/.test(v);
      const drive = cb.world.access.drive, G0 = [garage.x, garage.z];
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const nearOnRing = pt => { let best = null; const P = ring.pts; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz || 1; const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * vx + (pt[1] - a[1]) * vz) / l2)); const q = [a[0] + vx * t, a[1] + vz * t], d = dist(q, pt); if (!best || d < best.d) { const l = Math.sqrt(l2); let nx = vz / l, nz = -vx / l; const mx = P.reduce((u, p2) => u + p2[0], 0) / P.length, mz = P.reduce((u, p2) => u + p2[1], 0) / P.length; if (nx * (q[0] - mx) + nz * (q[1] - mz) < 0) { nx = -nx; nz = -nz; } best = { q, d, n: [nx, nz] }; } } return best; };
      let done = false;
      // the moat follows the wall: the outer ring's outline pushed out by D, over the gate side only, swinging in to the wall's outer face at both ends (so it meets the wall
      // and stops short of the yard), smoothed; the drive crosses it once and the covered bridge goes there (no vertex at the crossing)
      const P0 = ring.pts.slice(0, ring.pts.length > 2 && dist(ring.pts[0], ring.pts.at(-1)) < 1e-6 ? -1 : undefined), n0 = P0.length;
      const area = P0.reduce((a, p, i) => { const q = P0[(i + 1) % n0]; return a + (p[0] * q[1] - q[0] * p[1]); }, 0);
      const ccx = P0.reduce((a, p) => a + p[0], 0) / n0, ccz = P0.reduce((a, p) => a + p[1], 0) / n0;
      const normalAt = i => { const a = P0[(i + n0 - 1) % n0], b = P0[(i + 1) % n0]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const nm = [tz, -tx]; return nm[0] * (P0[i][0] - ccx) + nm[1] * (P0[i][1] - ccz) >= 0 ? nm : [-nm[0], -nm[1]]; };
      let gi = 0; P0.forEach((p, i) => { if (dist(p, G0) < dist(P0[gi], G0)) gi = i; });
      const chaikin = (pts, n) => { for (let k = 0; k < n; k++) { const o = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(pts.at(-1)); pts = o; } return pts; };
      for (const [D, L] of [[7.4, 4.6], [8.0, 4.6], [6.8, 4.2], [8.6, 5.0]]) {
        // a rounded U in front of the gate: both legs run straight into the wall's outer face either side of the motor court, the base runs along the wall D out
        const nm = normalAt(gi), tg = [-nm[1], nm[0]], q = nearOnRing(G0).q;
        const wa = nearOnRing([q[0] - tg[0] * L, q[1] - tg[1] * L]).q, wb = nearOnRing([q[0] + tg[0] * L, q[1] + tg[1] * L]).q;
        const na = nearOnRing(wa).n, nb = nearOnRing(wb).n;   // each leg runs along the wall's own outward normal where it meets it
        const raw = [[wa[0] + na[0] * 1.3, wa[1] + na[1] * 1.3], [wa[0] + na[0] * D, wa[1] + na[1] * D], [wb[0] + nb[0] * D, wb[1] + nb[1] * D], [wb[0] + nb[0] * 1.3, wb[1] + nb[1] * 1.3]];
        const line = chaikin(raw, 3);
        // the drive's crossing of the line
        let cross = null;
        for (let i = 1; i < drive.length && !cross; i++) for (let j = 1; j < line.length && !cross; j++) { const a = drive[i - 1], b = drive[i], c2 = line[j - 1], d2 = line[j]; const r1x = b[0] - a[0], r1z = b[1] - a[1], r2x = d2[0] - c2[0], r2z = d2[1] - c2[1], den = r1x * r2z - r1z * r2x; if (Math.abs(den) < 1e-9) continue; const t = ((c2[0] - a[0]) * r2z - (c2[1] - a[1]) * r2x) / den, u = ((c2[0] - a[0]) * r1z - (c2[1] - a[1]) * r1x) / den; if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) { const l = Math.hypot(r1x, r1z) || 1; cross = { c: [a[0] + r1x * t, a[1] + r1z * t], t: [r1x / l, r1z / l] }; } }
        out.push({ step: `moat try D=${D} half-span=${L}`, ok: !!cross, note: JSON.stringify({ pts: line.length, cross }) });
        if (!cross) continue;
        const mid = draw('moat', line);
        if (!isId(mid)) { out.push({ step: `Moat D=${D}`, ok: false, note: String(mid) }); continue; }
        ok(`Moat: follows the outer wall on the gate side (${D} units out), ends at the wall`, true);
        const br = draw('covered_bridge', [[cross.c[0] - cross.t[0] * 2.6, cross.c[1] - cross.t[1] * 2.6], [cross.c[0] + cross.t[0] * 2.6, cross.c[1] + cross.t[1] * 2.6]]);
        ok('Covered bridge over the moat on the road', isId(br), String(br));
        const nearWater = drive.filter(p => line.some(q => dist(p, q) < 0.9) && dist(p, cross.c) > 3.5).length;
        out.push({ step: 'drive points within a moat width of the water, away from the bridge', ok: nearWater === 0, note: String(nearWater) });
        done = true; break;
      }
      if (!done) ok('Moat', false, 'every try refused');
    }
    finish();
    return { out, garage, hatch, ringPts: ring?.pts, camp: [cb.world.camp.x, cb.world.camp.z], structs: gs().structures.map(s => `${s.kind}@${s.x.toFixed(1)},${s.z.toFixed(1)}r${s.rot}`), runs: gs().perimeter.map(r => `${r.id}:${r.kind}:${r.pts.length}`) };
  });
  console.error(JSON.stringify(extra, null, 1));
  writeFileSync(`${outDir}/build.json`, JSON.stringify({ report, extra }, null, 1));
  console.error(JSON.stringify(extra.out));
  for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }
  if (only.includes('frames')) await frames(page);
  if (only.includes('raid')) { const gj = await page.evaluate(() => JSON.stringify(window.__cb.game.getState().game)); await raidFrames(browser, gj); }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
