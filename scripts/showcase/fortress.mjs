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
const RAID_FRAMES = Number(opt('--raidFrames', 12));   // frames taken from the raid cutscene (one every 100 steps at 12 fps), then one at 1512x860
const tag = `${W}x${H}`;
const HUD = args.includes('--hud');   // keep the HUD (the page runs without ?clean): the weak-spot key and the sightline legend are HUD chips
const SHOTS = opt('--shots', '') ? opt('--shots', '').split(',') : null;   // only frames whose name starts with one of these
mkdirSync(outDir, { recursive: true });
const LOT = 'region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600';
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });

const SIZES = opt('--sizes', '1280x800,1512x860').split(',').map(z => z.split('x').map(Number));   // e.g. --sizes 1280x800 for a quick pass
/** The gallery: positions come from the built game (gate garage, ring, towers, bunker, moat), every frame at both sizes. */
async function frames(page) {
  const log = [];
  const settle = async () => { for (let i = 0; i < 2; i++) { await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(250); } };
  // --hud keeps only the on-map chips (the weak-spot key, the sightline key, the terrain key): every other fixed-position HUD element (bars, drawers, cards) is hidden so the frame is the map
  const KEEP = ['weak-hint', 'weak-legend', 'sight-chip', 'terrain-legend', 'sight-legend', 'blueprint-labels'];
  const hideHud = () => HUD ? page.evaluate(keep => { for (const el of document.querySelectorAll('body *')) { if (el.tagName === 'CANVAS' || el.closest('canvas') || keep.some(k => el.closest(`[data-testid="${k}"]`) || el.querySelector(`[data-testid="${k}"]`))) continue; if (getComputedStyle(el).position === 'fixed') el.style.setProperty('display', 'none', 'important'); } }, KEEP) : null;
  const shot = async name => { if (SHOTS && !SHOTS.some(p => name.startsWith(p))) return; await hideHud(); for (const [w, h] of SIZES) { await page.setViewportSize({ width: w, height: h }); await settle(); await page.screenshot({ path: `${outDir}/${name}-${w}x${h}.png` }); } console.error('shot', name); log.push(name); };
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
  console.error('beacons', JSON.stringify(await page.evaluate(() => { const w = window.__cb.world; const b = w._beacons, m = b.points.material; return { lift: w._ws.farLift, on: w._ws.aerialLiftOn, n: b.count, cam: w._ws.camera.position.y, vis: b.points.visible, parent: !!b.points.parent, op: m.opacity, size: m.size, map: !!m.map, pos: Array.from(b.points.geometry.attributes.position.array.slice(0, 9)).map(v => +v.toFixed(1)), col: Array.from(b.points.geometry.attributes.color.array.slice(0, 9)), range: b.points.geometry.drawRange, tower: window.__cb.game.getState().game.structures.filter(t => t.kind.startsWith('watchtower_flood')).map(t => [t.x, t.z]) }; })));
  await set({ hour: 2 }); await orbit(46, 0.5, 0.9, cx, cz); await shot('03b-aerial-2am'); await orbit(30, 0.75, 0.9, cx, cz); await shot('03c-aerial-close-2am');
  await page.evaluate(() => { window.__cb.world.atmos.qa.lamp = 'electric'; }); await orbit(46, 0.5, 0.9, cx, cz); await shot('03d-aerial-2am-lit'); await set({ hour: 22 }); await orbit(30, 0.75, 0.9, cx, cz); await shot('03e-aerial-close-22-lit'); await page.evaluate(() => { window.__cb.world.atmos.qa.lamp = undefined; });
  // gate with a person, eye level, day and night
  await set({ hour: 11 });
  const pAt = L.court ? [L.court[0] + ox * 3.4, L.court[1] + oz * 3.4] : [gx + ox * 5, gz + oz * 5];
  await person(pAt[0], pAt[1], gx, gz);
  const ang = Math.atan2(oz, ox);
  const e1 = await eyeAt(pAt, ang, [2.6, 3.2, 4.0, 5.0, 6.5], 0.95, 0.15); console.error('gate eye', JSON.stringify(e1));
  await shot('04-gate-eye-person-day');
  await set({ hour: 22 }); await shot('05-gate-eye-person-night');
  // the moat and its bridge
  await set({ hour: 11 });
  if (L.bridge) {
    await orbit(15, 0.5, Math.atan2(ox, oz) + 0.6, L.bridge[0], L.bridge[1], 0.3); await shot('06-moat-bridge-day');
    const e = await eyeAt(L.bridge, Math.atan2(oz, ox) + Math.PI / 2, [9, 11, 13, 15], 1.0, 0.25); console.error('moat eye', JSON.stringify(e));
    if (e) await shot('06b-moat-bridge-eye-day');
    // the bed under the covered bridge: from straight above and low along the water (the dig eases out inside the gap; the bed must read as one surface with the wet bed)
    console.error('BEDPROBE', JSON.stringify(await page.evaluate(() => { const cb = window.__cb, W = cb.world, T = cb.THREE, G = cb.game.getState().game, br = G.perimeter.find(r => r.kind === 'covered_bridge'), mo = G.perimeter.find(r => r.kind === 'moat'); const a = br.pts[0], b = br.pts.at(-1), l = Math.hypot(b[0] - a[0], b[1] - a[1]), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; const rc = new T.Raycaster(); rc.camera = W._ws.camera; const out = []; for (let d = -3; d <= 3; d += 0.5) { const x = cx + nx * d, z = cz + nz * d; rc.set(new T.Vector3(x, 80, z), new T.Vector3(0, -1, 0)); out.push(d + ': ' + rc.intersectObjects([W._root, W.terrain._mesh], true).slice(0, 3).map(h => (h.object.name || h.object.userData.type || h.object.parent?.userData?.type || '?') + '/' + (h.object.material?.name || h.object.material?.type) + '@' + h.point.y.toFixed(2)).join(' | ')); } return { gates: mo.gates, bridge: [a, b], out }; })));
    await orbit(4.2, 1.25, Math.atan2(ox, oz), L.bridge[0], L.bridge[1], 0.1); await shot('06f1-bridge-bed-top-day');
    await orbit(3.0, 0.3, Math.atan2(ox, oz) + 1.57, L.bridge[0], L.bridge[1], 0.1); await shot('06f2-bridge-bed-low-day');
    await orbit(3.4, 0.25, Math.atan2(ox, oz) - 1.57, L.bridge[0], L.bridge[1], 0.1); await shot('06f3-bridge-bed-low-other-day');
    await orbit(6, 0.35, Math.atan2(ox, oz) + 1.2, L.bridge[0], L.bridge[1], 0.1); await shot('06f4-bridge-wide-low-day');
    { const mps = await page.evaluate(() => { const r = window.__cb.game.getState().game.perimeter.find(r => r.kind === 'moat'); return r ? [0.2, 0.55, 0.8].map(f => r.pts[Math.floor(r.pts.length * f)]) : []; });
      let k = 0; for (const mp of mps) { k++; await orbit(9, 0.45, 0.9 + k, mp[0], mp[1], 0.2); await shot(`06c${k}-moat-bank-aerial-day`); await orbit(5, 0.2, 0.9 + k, mp[0], mp[1], 0.2); await shot(`06d${k}-moat-bank-low-day`);
        // a person (0.28 tall) on the bank beside the water, for scale, and the same bank from a low aerial
        const pb = await page.evaluate(([x, z]) => { const r = window.__cb.game.getState().game.perimeter.find(r => r.kind === 'moat'); let best = 1e9, nx = 0, nz = 1, tx = 1, tz = 0; for (let i = 1; i < r.pts.length; i++) { const dx = r.pts[i][0] - r.pts[i - 1][0], dz = r.pts[i][1] - r.pts[i - 1][1], l = Math.hypot(dx, dz) || 1, d = Math.hypot(r.pts[i][0] - x, r.pts[i][1] - z); if (d < best) { best = d; nx = -dz / l; nz = dx / l; tx = dx / l; tz = dz / l; } } return { p: [x + nx * 1.5, z + nz * 1.5], t: [tx, tz], w: [-nx, -nz] }; }, mp);
        await person(pb.p[0], pb.p[1], mp[0], mp[1]);
        // the eye stands on the same bank 2.6 u back along the line, 0.35 u up, looking at the person with the water beside them
        await page.evaluate(([p, t, w]) => { const { cam } = window.__cb; window.__cb.qa.pose = null; cam.placeEye(p[0] - t[0] * 2.6 - w[0] * 0.2, p[1] - t[1] * 2.6 - w[1] * 0.2, p[0], p[1], 0.35); }, [pb.p, pb.t, pb.w]);
        console.error('person', k, JSON.stringify(await page.evaluate(() => { const a = [...window.__cb.world.family._agents.values()][0]; return [a.x, a.z]; })), JSON.stringify(pb.p)); await shot(`06e${k}-moat-bank-person-day`); } }
  }
  if (args.includes('--stopAfterMoat')) { await browser.close(); vite.kill(); process.exit(0); }   // (quick pass: only the moat and bridge frames)
  // a guard on a tower post (tasks 'watch' put the walkers on posts; the raid frame below shows guards on the wall deck, which the battle stands there)
  const deck = await page.evaluate(() => { const cb = window.__cb, G = cb.game, w = cb.world; const g = structuredClone(G.getState().game); g.personState.forEach(ps => { ps.task = 'watch'; ps.target = null; }); G.setState({ game: g }); for (let i = 0; i < 1500; i++) w.updatePeople(0.1, G.getState().game, 14, 1); return w.family.positions().map(p => ({ id: p.id, x: p.x, z: p.z, y: p.y })); });
  console.error('watch people', JSON.stringify(deck));
  const gd = deck.find(d => L.towers.some(t => Math.hypot(t.x - d.x, t.z - d.z) < 1.5)) ?? deck[0];
  if (gd) { const e = await eyeAt([gd.x, gd.z], 0.8, [3.5, 4.5, 5.5], 0.5, 0.75); console.error('guard eye', JSON.stringify(e)); await shot('07-tower-guard-day'); }
  // the wall-top patrol (peace time): a sentry on the deck, from above, from the yard at a person's eye height, close, and at night. The sentry's clock is frozen so a frame can aim at it.
  // 'patrol-off' frames are the same views with the patrol disabled (the state before game/people/wallPatrol.ts: an empty deck).
  if (!SHOTS || SHOTS.some(p => '16'.startsWith(p) || p === '16')) {
    const pf = await page.evaluate(async () => {
      const cb = window.__cb, w = cb.world, G = cb.game, { patrolAt } = await import('/src/game/people/wallPatrol.ts');
      // the household is indoors for this frame (the tower-guard step above put everyone on watch; a household guard on the deck suppresses the sentry)
      { const g = structuredClone(G.getState().game); g.personState.forEach(ps => { ps.task = 'sleep'; ps.target = null; }); G.setState({ game: g }); for (let i = 0; i < 5; i++) w.updatePeople(0.1, G.getState().game, 11, 1); }
      const P = w._patrol;
      if (!P.routes.length) return null;
      const T = 20; w.__pt = T; w.__routes = P.routes;
      w.family.setExtras(() => w._patrolFigures(w.__pt)); w.updatePeople(0.016, cb.game.getState().game, 11, 1);
      const f = patrolAt(P.routes[0], T, 0, P.armed);
      return { x: f.x, z: f.z, y: f.y, gy: w.groundAt(f.x, f.z), n: P.routes.length, walkers: P.walkers, hostile: P.hostile, figs: w._patrolFigures(T).length, len: P.routes.map(r => r.length) };
    });
    console.error('patrol', JSON.stringify(pf));
    if (pf) {
      const toCamp = Math.atan2(L.camp[1] - pf.z, L.camp[0] - pf.x);
      const hDeck = pf.y - pf.gy;
      // an explicit camera (qa.pose) looking at the sentry's chest from (ex, ez) at eye height eh above the ground there
      const look = (ex, ez, eh, fov = 56) => page.evaluate(([ex, ez, eh, fov, pf]) => { const cb = window.__cb; cb.qa.pose = { x: ex, y: cb.world.groundAt(ex, ez) + eh, z: ez, lx: pf.x, ly: pf.y + 0.14, lz: pf.z, fov }; }, [ex, ez, eh, fov, pf]);
      const at = (d, a = toCamp) => [pf.x + Math.cos(a) * d, pf.z + Math.sin(a) * d];
      await set({ hour: 11 });
      let e = await eyeAt([pf.x, pf.z], toCamp, [2.2, 3, 4, 5, 6.5], 0.4, hDeck + 0.12); console.error('patrol eye', JSON.stringify(e));
      const [ax, az] = at(7);
      await look(ax, az, hDeck + 2.2, 50); await shot('16-patrol-aerial-day');
      if (e) { await look(e[0], e[1], 0.35); await shot('16c-patrol-eye-yard-day'); }
      const [bx, bz] = at(3.4); await look(bx, bz, 0.5, 48); await shot('16b-patrol-closeup-day');
      await set({ hour: 22 }); if (e) { await look(e[0], e[1], 0.35); await shot('16d-patrol-eye-yard-night'); }
      await look(ax, az, hDeck + 2.2, 50); await shot('16e-patrol-aerial-night');
      await set({ hour: 11 });
      // before: the same views with no patrol
      await page.evaluate(() => { const w = window.__cb.world; w.family.setExtras(() => []); w.updatePeople(0.016, window.__cb.game.getState().game, 11, 1); });
      await look(ax, az, hDeck + 2.2, 50); await shot('16x-patrol-off-aerial-day');
      if (e) { await look(e[0], e[1], 0.35); await shot('16y-patrol-off-eye-yard-day'); }
      await page.evaluate(() => { const w = window.__cb.world; w.family.setExtras(() => w._patrolFigures(w.__pt)); w.updatePeople(0.016, window.__cb.game.getState().game, 11, 1); window.__cb.qa.pose = null; });
    }
  }
  // towers + floodlights at night
  const fl = L.towers.find(t => t.kind === 'watchtower_flood'); console.error('flood tower', JSON.stringify(fl));
  if (fl) { await set({ hour: 22 }); await orbit(9, 0.3, 0.9, fl.x, fl.z, 0.9); await shot('08-floodlight-tower-night'); await set({ hour: 11 }); await shot('08b-floodlight-tower-day');
    // eye level at the tower's foot from the road side, night: the lens glow and the lit gate
    await set({ hour: 22 }); const ef = await eyeAt([fl.x, fl.z], Math.atan2(oz, ox), [6, 8, 10, 12], 1.3, 2.2); console.error('flood eye', JSON.stringify(ef)); if (ef) await shot('08c-floodlight-tower-eye-night');
    // the faint ground pool under the lenses: low and close on the yard side (the pool is a decal, no real light), then 2 AM
    const pp = await page.evaluate(() => { const w = window.__cb.world, id = window.__cb.game.getState().game.structures.find(t => t.kind === 'watchtower_flood')?.id, bl = w._built.get(id), g = bl?.group.getObjectByName('floodpool'); if (!g) return null; const v = new window.__cb.THREE.Vector3(); g.children[0].getWorldPosition(v); return { x: v.x, y: v.y, z: v.z, vis: g.visible, op: g.children[0].material.opacity, padY: bl.padY }; });
    console.error('pool probe', JSON.stringify(pp));
    if (pp) for (const [br, nm] of [[0.4, 'a'], [1.9, 'b'], [3.5, 'c'], [5.1, 'd']]) { await page.evaluate(([pp, br]) => { const cb = window.__cb, x = pp.x + Math.cos(br) * 3.2, z = pp.z + Math.sin(br) * 3.2, y = Math.max(pp.y, cb.world.groundAt(x, z)) + 0.3; cb.qa.pose = { x, y, z, lx: pp.x, ly: pp.y + 0.05, lz: pp.z, fov: 62 }; }, [pp, br]);
      await person(pp.x + Math.cos(br + 0.6) * 2.0, pp.z + Math.sin(br + 0.6) * 2.0, pp.x, pp.z); await shot(`08d${nm}-floodlight-pool-eye-night`); }
    await page.evaluate(() => { window.__cb.qa.pose = null; });
    await orbit(10, 0.5, 2.4, fl.x, fl.z, 0.1); await shot('08e-floodlight-pool-aerial-night');
    // nightfill70: the tower LIT (power on, threat or mode), framed close at the lens with bloom (use --q high): 08f from below at 3 u, 08g level with the lenses at 2 u, 08h wide from the yard
    await set({ hour: 2 });
    const lens = await page.evaluate(() => { const cb = window.__cb, w = cb.world, id = cb.game.getState().game.structures.find(t => t.kind === 'watchtower_flood')?.id; w.litTowers = new Set([id]); const bl = w._built.get(id), b = bl?.group.getObjectByName('bldg_interior_bulb'); if (!b) return null; b.updateWorldMatrix(true, false); const pos = b.geometry.attributes.position; let top = 0, ty = -1e9; for (let i = 0; i < pos.count; i++) if (pos.getY(i) > ty) { ty = pos.getY(i); top = i; } const v = new cb.THREE.Vector3().fromBufferAttribute(pos, top).applyMatrix4(b.matrixWorld); return { x: v.x, y: v.y, z: v.z }; });
    console.error('lens', JSON.stringify(lens));
    if (lens) {
      for (const [r, pitch, yaw, nm] of [[3.2, -0.15, 0.9, 'f'], [1.3, 0.05, 2.4, 'g'], [1.3, 0.3, 4.0, 'h'], [1.0, -0.2, 5.4, 'i']]) {
        await page.evaluate(([lens, r, pitch, yaw]) => { const { world, cam } = window.__cb; window.__cb.qa.pose = null; cam.target.set(lens.x, lens.y, lens.z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; world.litTowers = new Set([window.__cb.game.getState().game.structures.find(t => t.kind === 'watchtower_flood')?.id]); }, [lens, r, pitch, yaw]);
        await shot(`08${nm}-floodlight-lit-close-night`);
      }
    }
    await set({ hour: 11 }); }
  await orbit(40, 0.6, 0.9, cx, cz);
  await set({ bp: true }); await page.waitForTimeout(1000); await shot('09-blueprint-aerial');
  await orbit(11, 0.85, Math.atan2(ox, oz), gx, gz); await page.waitForTimeout(500); await shot('10-blueprint-gate-closeup');
  await set({ bp: false });
  // the cleared ring: nothing to mark, and the frame must say so
  await orbit(40, 0.6, 0.9, cx, cz); await set({ weak: true }); await page.waitForTimeout(800); await shot('11a-weak-spots-none'); await set({ weak: false });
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
  // console hygiene on the loaded fortress page: every error / warning with the JS stack of the call (scripts/consoleAudit.mjs does the same per region)
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.error(`console.${m.type()}(raid):`, m.text().replace(/\s+/g, ' ').slice(0, 1800)); });
  await page.addInitScript(() => {
    for (const k of ['warn', 'error']) { const r0 = console[k].bind(console); console[k] = (...a) => { try { r0('[stack] ' + String(a[0]).slice(0, 120) + ' @@ ' + (new Error().stack ?? '').split('\n').slice(3, 12).map(x => x.trim().replace(/\(?https?:\/\/[^/]+/, '(')).join(' <- ')); } catch { /* ignore */ } r0(...a); }; }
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
  for (; n < 4000 && taken < RAID_FRAMES; n++) {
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

/** The night aerial through the normal (not lowrender) renderer, where the warm NightBeacons halos are drawn: the built game is carried into a fresh page, as raidFrames does. */
async function beaconFrames(browser, gameJson) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror(beacon):', e.message));
  await page.goto(`http://localhost:${port}/?clean&seed=7&${LOT}`);
  await page.waitForFunction(() => window.__cb, null, { timeout: 600000 });
  await page.evaluate(q => window.__cb.store.getState().setQuality(q), q);
  await page.evaluate(gj => { const g = JSON.parse(gj); g.clock.speed = 0; window.__cb.game.getState().load(g); }, gameJson);
  const frames0 = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  await frames0(10);
  const c = await page.evaluate(() => { const g = window.__cb.game.getState().game; const ring = g.perimeter.filter(r => r.kind === 'stone_wall').sort((a, b) => b.pts.length - a.pts.length)[0]; return [ring.pts.reduce((a, p) => a + p[0], 0) / ring.pts.length, ring.pts.reduce((a, p) => a + p[1], 0) / ring.pts.length]; });
  for (const [name, hour, r, pitch] of [['03g-beacon-aerial-night', 22, 46, 0.5], ['03h-beacon-aerial-close-night', 22, 24, 0.7]]) {
    await page.evaluate(([hour, r, pitch, cx, cz]) => { const { world, cam, store } = window.__cb; store.getState().setTimeOfDay(hour); cam.target.set(cx, world.groundAt(cx, cz) + 0.8, cz); cam.radius = r; cam.pitch = pitch; cam.yaw = 0.9; }, [hour, r, pitch, c[0], c[1]]);
    await frames0(30); await page.waitForTimeout(500);
    console.error('beacon', name, JSON.stringify(await page.evaluate(() => { const b = window.__cb.world._beacons; return { n: b.count, vis: b.points.visible, op: b.points.material.opacity }; })));
    await page.screenshot({ path: `${outDir}/${name}-1280x800.png` });
  }
  await page.close();
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?lowrender=0.75${HUD ? '' : '&clean'}&seed=7&${LOT}&showcase=mountain&rings=2&wall=stone&layout=shelf`);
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
    // the wall-top patrol deck on the outer ring (stairs at each gate and every 84 m); peace-time sentries walk it (game/people/wallPatrol.ts)
    if (ring) { const w = G.getState().addWalkway(ring.id); ok('Patrol walkway on the outer ring wall', !w, w ?? undefined); }
    if (garage) { const sp = near('watchtower_flood', garage.x - 4, garage.z + 4, [0], 10); ok('Floodlight tower at the gate', !!sp, sp ? undefined : 'no spot'); }
    if (hatch) for (const [k, label] of [['bunker_comms', 'Control room and armory'], ['bunker_dorm', 'Bunkroom'], ['bunker_stores', 'Storeroom']]) { const sp = near(k, hatch.x, hatch.z, [0, 1, 2, 3], 6); ok(label, !!sp, sp ? undefined : 'no spot'); }
    finish();
    // a moat: a closed ring round the outer wall (water never touches the wall), swinging out to clear the motor court at the gate; the drive crosses it once, at a
    // gate of the moat's own with a covered bridge on the drive's axis. Checked with the clip audit (game/audit/worldAudit.ts waterClips) before the frames.
    if (garage && ring) {
      const isId = v => /^[a-z]+\d+$/.test(v);
      const drive = cb.world.access.drive, G0 = [garage.x, garage.z];
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const chaikinClosed = (pts, n) => { for (let k = 0; k < n; k++) { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } pts = o; } return pts; };
      const closedPts = ring.pts.slice(0, dist(ring.pts[0], ring.pts.at(-1)) < 1e-6 ? -1 : undefined);
      // the wall's convex hull pushed out by Db with round corners: always at least Db off the wall, no dents to fold into; at the gate the line swings out by (Dg - Db) to clear the motor court
      const hull = (() => { const P = closedPts.map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = []; for (const p of P) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); } for (const p of [...P].reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); } return [...lo.slice(0, -1), ...up.slice(0, -1)]; })();   // counter-clockwise
      const roundHull = Db => { const out2 = [], m = hull.length; for (let i = 0; i < m; i++) { const v = hull[i], a = hull[(i + m - 1) % m], b = hull[(i + 1) % m]; const ang = (p, q) => Math.atan2(-(q[0] - p[0]), q[1] - p[1]); /* outward normal of a ccw edge p->q is (dz, -dx) */ const n1 = Math.atan2(-(v[0] - a[0]), v[1] - a[1]) , n2 = Math.atan2(-(b[0] - v[0]), b[1] - v[1]); let a1 = n1, a2 = n2; while (a2 < a1) a2 += Math.PI * 2; for (let t = a1; t <= a2 + 1e-9; t += Math.PI / 12) out2.push([v[0] + Math.cos(t) * Db, v[1] + Math.sin(t) * Db]); } return out2; };
      const R0 = [], n0 = 0;
      const ccx = closedPts.reduce((a, p) => a + p[0], 0) / closedPts.length, ccz = closedPts.reduce((a, p) => a + p[1], 0) / closedPts.length;
      const lineFor = (Db, Dg, W) => {
        const RP = roundHull(Db), n = RP.length;
        const cum = [0]; for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + dist(RP[i - 1], RP[i % n])); const total = cum[n];
        let gi = 0; RP.forEach((p, i) => { if (dist(p, G0) < dist(RP[gi], G0)) gi = i; });
        const normalAt = i => { const a = RP[(i + n - 1) % n], b = RP[(i + 1) % n]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const nm = [tz, -tx]; return nm[0] * (RP[i][0] - ccx) + nm[1] * (RP[i][1] - ccz) >= 0 ? nm : [-nm[0], -nm[1]]; };
        return RP.map((p, i) => { const d0 = Math.abs(cum[i] - cum[gi]), s = Math.min(d0, total - d0), u = Math.max(0, 1 - s / W), bump = u * u * (3 - 2 * u), nm = normalAt(i); return [p[0] + nm[0] * (Dg - Db) * bump, p[1] + nm[1] * (Dg - Db) * bump]; });
      };
      const lineOk = line => { // every vertex a plausible distance from the (unsmoothed) wall, never across it
        const P = closedPts; let worst = 1e9; for (const q of line) { let d = 1e9; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vz) / l2)); d = Math.min(d, Math.hypot(q[0] - a[0] - vx * t, q[1] - a[1] - vz * t)); } worst = Math.min(worst, d); } return worst; };
      const W_AUD = await import('/src/game/audit/worldAudit.ts');
      let done = false;
      // the corner towers stand outside the wall: the water keeps clear of them (their footprint plus 1.3 and half the moat's width)
      const wallDist = q => { let d = 1e9; const P = closedPts; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vz) / l2)); d = Math.min(d, Math.hypot(q[0] - a[0] - vx * t, q[1] - a[1] - vz * t)); } return d; };
      const towerOut = Math.max(0, ...gs().structures.filter(t => /^watchtower|^tower|^rise_/.test(t.kind)).map(t => wallDist([t.x, t.z])));
      const Dt = Math.max(3.6, towerOut + 2.6);
      out.push({ step: 'tower reach outside the wall', ok: true, note: String(towerOut.toFixed(2)) });
      for (const [Db, Dg, W] of [[Dt, Dt + 4.2, 7], [Dt + 0.6, Dt + 4.8, 8], [Dt + 1.2, Dt + 5.4, 8]]) {
        const base = lineFor(Db, Dg, W), minD = lineOk(base);
        // the drive's crossing of the ring line, and where along the line it falls
        let cross = null; const line = [...base, base[0]];
        let arc = 0;
        for (let j = 1; j < line.length && !cross; j++) { const c2 = line[j - 1], d2 = line[j], seg = dist(c2, d2); for (let i = 1; i < drive.length && !cross; i++) { const a = drive[i - 1], b = drive[i]; const r1x = b[0] - a[0], r1z = b[1] - a[1], r2x = d2[0] - c2[0], r2z = d2[1] - c2[1], den = r1x * r2z - r1z * r2x; if (Math.abs(den) < 1e-9) continue; const t = ((c2[0] - a[0]) * r2z - (c2[1] - a[1]) * r2x) / den, u = ((c2[0] - a[0]) * r1z - (c2[1] - a[1]) * r1x) / den; if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) { const l = Math.hypot(r1x, r1z) || 1; cross = { c: [a[0] + r1x * t, a[1] + r1z * t], t: [r1x / l, r1z / l], at: arc + seg * u }; } } arc += seg; }
        if (cross) { // the drive's axis over the crossing: the chord from 3 units before to 3 units after, along the drive (it bends here)
          const along = (pt, back) => { let acc = 0; const k0 = drive.findIndex((q, i) => i > 0 && (() => { const a = drive[i - 1], b = q, v = [b[0] - a[0], b[1] - a[1]], w = [pt[0] - a[0], pt[1] - a[1]], l2 = v[0] * v[0] + v[1] * v[1] || 1, t = (w[0] * v[0] + w[1] * v[1]) / l2; return t >= 0 && t <= 1 && Math.hypot(w[0] - v[0] * t, w[1] - v[1] * t) < 0.05; })()); if (k0 < 1) return pt; let cur = pt, i = k0; let rem = 3; const dir = back ? -1 : 1; let from = pt; let idx = back ? k0 - 1 : k0; while (rem > 0 && idx >= 0 && idx < drive.length) { const to = drive[idx], d = dist(from, to); if (d >= rem) { return [from[0] + (to[0] - from[0]) * rem / d, from[1] + (to[1] - from[1]) * rem / d]; } rem -= d; from = to; idx += dir; } return from; };
          const p0 = along(cross.c, true), p1 = along(cross.c, false); let ax = p1[0] - p0[0], az = p1[1] - p0[1]; const al = Math.hypot(ax, az) || 1; cross.t = [ax / al, az / al];
        }
        out.push({ step: `moat try ring ${Db}/${Dg}/${W}`, ok: !!cross && minD > Db - 1.2, note: JSON.stringify({ minWallDist: +minD.toFixed(2), pts: line.length, cross }) });
        if (!cross || minD < Db - 1.2) continue;
        const clash = (await import('/src/game/perimeter/moatClash.ts')).moatClashProblem(gs().structures, line);   // the moat tool refuses a line through a standing structure
        if (clash) { out.push({ step: `moat try ring ${Db}/${Dg}/${W} refused`, ok: false, note: clash }); continue; }
        const before = gs().perimeter.length;
        G.getState().planRun('moat', line, [{ at: cross.at, w: 3.0 }]);
        const id = gs().perimeter.length > before ? gs().perimeter.at(-1).id : null;
        if (!id) { out.push({ step: `Moat ring ${Db}/${Dg}`, ok: false, note: String(G.getState().toolProblem ?? 'planRun laid nothing') }); continue; }
        ok(`Moat: closed ring ${Db} units off the wall, ${Dg} at the gate`, true);
        const L2 = 3.0;
        const bridgeId = (() => { const n = gs().perimeter.length; fence.setKind('covered_bridge'); fence.addPoint(cross.c[0] - cross.t[0] * L2, cross.c[1] - cross.t[1] * L2); fence.addPoint(cross.c[0] + cross.t[0] * L2, cross.c[1] + cross.t[1] * L2); fence.finish(); fence.setKind(null); return gs().perimeter.length > n ? gs().perimeter.at(-1).id : (G.getState().toolProblem ?? 'nothing laid'); })();
        ok('Covered bridge over the moat, on the drive\'s axis', isId(String(bridgeId)), String(bridgeId));
        finish();
        cb.world.syncPerimeter(gs().perimeter, gs().clock.t);
        const clips = W_AUD.waterClips(cb.world, gs());
        out.push({ step: 'waterClips audit on the showcase world', ok: clips.length === 0, note: JSON.stringify(clips) });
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
  if (only.includes('beacon')) { const gj = await page.evaluate(() => JSON.stringify(window.__cb.game.getState().game)); await beaconFrames(browser, gj); }
  if (only.includes('raid')) { const gj = await page.evaluate(() => JSON.stringify(window.__cb.game.getState().game)); await raidFrames(browser, gj); }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
