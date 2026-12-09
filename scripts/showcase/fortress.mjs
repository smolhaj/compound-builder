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
const only = opt('--only', 'build,frames').split(',');
const tag = `${W}x${H}`;
mkdirSync(outDir, { recursive: true });
const LOT = 'region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600';
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });

const SIZES = [[1280, 800], [1512, 860]];
/** The gallery: positions come from the built game (gate garage, ring, towers, bunker, moat), every frame at both sizes. */
async function frames(page) {
  const log = [];
  const settle = async () => { for (let i = 0; i < 2; i++) { await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(250); } };
  const shot = async name => { for (const [w, h] of SIZES) { await page.setViewportSize({ width: w, height: h }); await settle(); await page.screenshot({ path: `${outDir}/${name}-${w}x${h}.png` }); } console.error('shot', name); log.push(name); };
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
  const [gx, gz] = L.garage, [ox, oz] = L.out, [cx, cz] = L.center, px = -oz, pz = ox;
  const around = L.center;
  // 1-2 aerial, day and night
  await set({ hour: 10, bp: false, weak: false, sight: 'off', ug: false });
  await orbit(46, 0.55, 0.9, cx, cz); await shot('01-aerial-day');
  await orbit(26, 0.95, 0.9, cx, cz); await shot('02-top-day');
  await set({ hour: 22 }); await orbit(46, 0.5, 0.9, cx, cz); await shot('03-aerial-night');
  // gate with a person, eye level, day and night
  await set({ hour: 11 });
  await person(gx + ox * 3.2, gz + oz * 3.2, gx, gz);
  await eye(gx + ox * 5.4 + px * 1.2, gz + oz * 5.4 + pz * 1.2, gx, gz, 0.3); await shot('04-gate-eye-person-day');
  await set({ hour: 22 }); await shot('05-gate-eye-person-night');
  // the moat and its bridge
  await set({ hour: 11 });
  if (L.moat) { await orbit(14, 0.35, Math.atan2(ox, oz) + 0.5, L.moat[0], L.moat[1], 0.3); await shot('06-moat-bridge-day'); }
  // a person on the wall top: tasks 'watch' put the walkers on the decks
  const deck = await page.evaluate(() => { const cb = window.__cb, G = cb.game, w = cb.world; const g = structuredClone(G.getState().game); g.personState.forEach(ps => { ps.task = 'watch'; ps.target = null; }); G.setState({ game: g }); for (let i = 0; i < 1500; i++) w.updatePeople(0.1, G.getState().game, 14, 1); const ps = w.family.positions().filter(p => p.y !== null && p.y !== undefined); return ps.length ? ps.map(p => ({ id: p.id, x: p.x, z: p.z, y: p.y })) : w.family.positions().map(p => ({ id: p.id, x: p.x, z: p.z, y: p.y })); });
  console.error('deck people', JSON.stringify(deck));
  if (deck.length) { const d = deck[0]; await orbit(4.2, 0.18, 0.7, d.x, d.z, (d.y ?? 0.6) + 0.1); await page.evaluate(([x, z]) => { const { cam, world } = window.__cb; cam.target.set(x, 0, z); }, [d.x, d.z]); await orbit(4.2, 0.18, 0.7, d.x, d.z, 0.0); await page.evaluate(([x, z, y]) => { const { cam } = window.__cb; cam.target.set(x, y + 0.15, z); }, [d.x, d.z, d.y ?? 0]); await shot('07-wall-top-person-day'); }
  // towers + floodlights at night
  const fl = L.towers.find(t => t.kind === 'watchtower_flood') ?? L.towers[0];
  if (fl) { await set({ hour: 22 }); await orbit(10, 0.25, 0.6, fl.x, fl.z, 0.9); await shot('08-floodlight-tower-night'); await set({ hour: 11 }); await orbit(10, 0.25, 0.6, fl.x, fl.z, 0.9); await shot('08b-tower-day'); }
  // overlays
  await orbit(40, 0.6, 0.9, cx, cz);
  await set({ bp: true }); await page.waitForTimeout(1000); await shot('09-blueprint-aerial');
  await orbit(11, 0.85, Math.atan2(ox, oz), gx, gz); await page.waitForTimeout(500); await shot('10-blueprint-gate-closeup');
  await set({ bp: false });
  await orbit(40, 0.6, 0.9, cx, cz); await set({ weak: true }); await page.waitForTimeout(800); await shot('11-weak-spots');
  await set({ weak: false });
  await set({ sight: 'road' }); await page.waitForTimeout(1000); await shot('12-sightlines-road');
  await set({ sight: 'night', hour: 22 }); await page.waitForTimeout(1000); await shot('13-sightlines-night');
  await set({ sight: 'off', hour: 11 });
  // underground view (U): the bunker, armory room and stores
  const bk = L.comms ?? L.hatch;
  if (bk) { await set({ ug: true }); await orbit(10, 0.9, 0.6, bk[0], bk[1], -0.2); await shot('14-underground-bunker'); await set({ ug: false }); }
  return log;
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
    // a moat across the road in front of the motor court, a covered bridge over it on the gate's axis (the fence tool, like a player draws it)
    if (garage && ring) {
      const cx = ring.pts.reduce((a, p) => a + p[0], 0) / ring.pts.length, cz = ring.pts.reduce((a, p) => a + p[1], 0) / ring.pts.length;
      let ox = garage.x - cx, oz = garage.z - cz; const ol = Math.hypot(ox, oz); ox /= ol; oz /= ol;
      const px = -oz, pz = ox;
      const draw = (kind, pts) => { try { return draw0(kind, pts); } catch (e) { return 'ERR ' + e.stack.split('\n').slice(0, 4).join(' | '); } };
      const draw0 = (kind, pts) => { const n = gs().perimeter.length; fence.setKind(kind); for (const p of pts) fence.addPoint(p[0], p[1]); fence.finish(); fence.setKind(null); return gs().perimeter.length > n ? gs().perimeter.at(-1).id : (G.getState().toolProblem ?? 'nothing laid'); };
      let done = false;
      for (const d of [8, 9.5, 11, 12.5, 7]) {
        const mc = [garage.x + ox * d, garage.z + oz * d];
        const mid = draw('moat', [[mc[0] + px * 9, mc[1] + pz * 9], [mc[0] - px * 9, mc[1] - pz * 9]]);
        if (!/^[a-z]+\d+$/.test(mid)) { out.push({ step: `Moat at ${d}`, ok: false, note: String(mid) }); continue; }
        ok(`Moat ${d} units out from the gate`, true);
        const br = draw('covered_bridge', [[mc[0] - ox * 2.2, mc[1] - oz * 2.2], [mc[0] + ox * 2.2, mc[1] + oz * 2.2]]);
        ok('Covered bridge over the moat', /^[a-z]+\d+$/.test(br), String(br));
        done = true; break;
      }
      if (!done) ok('Moat', false, 'every try refused');
      out.push({ step: 'axis', ok: true, note: JSON.stringify({ ox, oz, cx, cz }) });
    }
    finish();
    return { out, garage, hatch, ringPts: ring?.pts, camp: [cb.world.camp.x, cb.world.camp.z], structs: gs().structures.map(s => `${s.kind}@${s.x.toFixed(1)},${s.z.toFixed(1)}r${s.rot}`), runs: gs().perimeter.map(r => `${r.id}:${r.kind}:${r.pts.length}`) };
  });
  console.error(JSON.stringify(extra, null, 1));
  writeFileSync(`${outDir}/build.json`, JSON.stringify({ report, extra }, null, 1));
  console.error(JSON.stringify(extra.out));
  if (!only.includes('frames')) process.exit(0);
  for (let i = 0; i < 14; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(120); }
  await frames(page);
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
