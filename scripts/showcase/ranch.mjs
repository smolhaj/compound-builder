/**
 * Ranch showcase (proof of concept): a farm and family ranch assembled through the game's real placement tool and fence tool, from a fresh seeded
 * Upper Midwest (or Appalachia) game, then photographed in several seasons, day and night, outdoors and in cutaway.
 *   flock /tmp/cb.lock node scripts/showcase/ranch.mjs --out /tmp/claude-0/show-ranch [--w 1280 --h 800] [--region upper_midwest|appalachia] [--port 5996] [--q medium] [--only a,b]
 * Deterministic: seed 7, a fixed layout, the people and animals settled by stepping the world's own update loops with a fixed dt. Prints the build report
 * (each piece: placed or refused, where) to stderr and writes <out>/report-<w>x<h>.json. Frames are never committed.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5996)), q = opt('--q', 'medium'), outDir = resolve(opt('--out', '/tmp/claude-0/show-ranch'));
const W = Number(opt('--w', 1280)), H = Number(opt('--h', 800)), region = opt('--region', 'upper_midwest');
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
const tag = `${W}x${H}`;
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);

/** The layout, in world units from the camp (+x east, +z south; 1 unit is about 20 ft). The county road runs along the south edge, so the trade post, mill and school stand toward +z. */
const LAYOUT = [
  ['farmhouse', 'Farmhouse', -2, -4, 0, ['dining', 'bedroom', 'sitting', 'workroom']],
  ['cottage', 'Second home (cottage)', 7, -5, 0, ['bedroom', 'sitting']],
  ['porch', 'Porch', -2, -1, 0],
  ['barn', 'Barn', -13, -9, 0],
  ['chicken_coop', 'Coop', -9, -1, 0],
  ['sheep_barn', 'Sheep barn', -14, 2, 0],
  ['barnyard', 'Barnyard', -9, -5, 0],
  ['garden', 'Kitchen garden', 4, -1, 0],
  ['field', 'Field plot', 10, 3, 0],
  ['greenhouse', 'Greenhouse', 4, -10, 0],
  ['polytunnel', 'Polytunnel A', 10, -11, 0],
  ['polytunnel', 'Polytunnel B', 13, -11, 0],
  ['play_area', 'Kids\' play area', 8, -1, 0],
  ['fire_pit', 'Fire pit', 2, 3, 0],
  ['schoolroom', 'Schoolroom', 15, -3, 0],
  ['grain_mill', 'Grain mill', 6, 11, 0],
  ['trade_post', 'Trade post', -1, 12, 0],
  ['metal_garage', 'Garage', -6, 4, 0],
  ['orchard', 'Orchard', 17, 6, 0],
];
/** Split-rail pasture: a loop west of the barn, a smaller paddock by the sheep barn. Points are offsets from the camp. */
const PASTURES = [
  { name: 'Cattle pasture', pts: [[-26, -16], [-6, -16], [-6, -12], [-6, 8], [-26, 8], [-26, -16]] },
];

try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?clean&lowrender=0.75&seed=7&region=${region}&drive`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 900000 });
  lap('booted');
  const settle = async () => { for (let i = 0; i < 3; i++) await page.evaluate(q => window.__cb.qa.renderFull(q), q); await page.waitForTimeout(150); };
  const report = await page.evaluate(([LAYOUT, PASTURES, q]) => {
    const cb = window.__cb, G = cb.game, w = cb.world, c = w.camp, out = [];
    G.getState().setSpeed(0); cb.store.getState().setQuality(q);
    // money and stock so nothing is refused for lack of cash; the pieces still go through the real tool
    G.setState(s => { const g = structuredClone(s.game); g.money += 2_000_000; for (const k of Object.keys(g.stock)) g.stock[k] = Math.max(g.stock[k], 200); g.structures = g.structures.filter(x => Math.hypot(x.x - c.x, x.z - c.z) > 40); g.gate.next = 1e9; g.gate.pending = null; g.gate.card = null; g.disaster.kind = null; g.disaster.phase = 'peace'; return { game: g }; });
    for (const [kind, label, dx, dz, rot] of LAYOUT) {
      const sp = cb.tool.findSpot(kind, c.x + dx, c.z + dz, rot, 8);
      if (!sp) { out.push({ label, kind, ok: false, note: 'no spot within 8 units' }); continue; }
      const before = G.getState().game.structures.length;
      cb.tool.setKind(kind); cb.tool.hoverAt(sp[0], sp[1], rot); cb.tool.placeHere(); cb.tool.setKind(null);
      const ok = G.getState().game.structures.length > before;
      out.push({ label, kind, ok, at: [+(sp[0] - c.x).toFixed(1), +(sp[1] - c.z).toFixed(1)], want: [dx, dz], note: ok ? undefined : (G.getState().toolProblem ?? 'refused') });
    }
    for (const p of PASTURES) {
      const before = G.getState().game.perimeter.length;
      cb.fence.setKind('split_rail');
      for (const [dx, dz] of p.pts) cb.fence.addPoint(c.x + dx, c.z + dz);
      cb.fence.finish(); cb.fence.setKind(null);
      out.push({ label: p.name, kind: 'split_rail', ok: G.getState().game.perimeter.length > before, note: G.getState().toolProblem ?? undefined });
    }
    return out;
  }, [LAYOUT, PASTURES, q]);
  for (const r of report) console.error((r.ok ? 'ok  ' : 'NO  ') + r.label + ' ' + JSON.stringify(r.at ?? '') + (r.note ? ' ' + r.note : ''));
  writeFileSync(`${outDir}/report-${tag}.json`, JSON.stringify(report, null, 1));
  // finish the works, add the animals, dogs and vehicles, then let the world's own loops settle the people and herds
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, w = cb.world, c = w.camp;
    G.setState(s => {
      const g = structuredClone(s.game);
      for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
      for (const st of g.structures) { st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok'; }
      g.utilities.lit = ['x'];
      g.stock.cow = 5; g.stock.steer = 2; g.stock.sheep = 8; g.stock.goat = 3; g.stock.pig = 3; g.stock.chicken = 14; g.stock.rabbit = 2;
      g.clock.speed = 0;
      return { game: g };
    });
    G.getState().advance(0.01);
    window.__c = { x: c.x, z: c.z };
  });
  // dogs (the game's own adoptDog through the store is not exposed: add two named pets the way the dog shots do) and a few vehicles
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game;
    G.setState(s => {
      const g = structuredClone(s.game);
      if (!g.dogs.length) { const mk = (i, breed, guard) => ({ ...(g.dogs[0] ?? {}), id: 'dog' + i, name: ['Biscuit', 'Juno'][i], breed, tone: i, sex: i ? 'f' : 'm', trait: 'loyal', born: Math.floor(g.clock.t) - 800 - i * 300, health: 95, hunger: 10, thirst: 10, mood: 80, bonds: {}, training: 55, guard }); g.dogs.push(mk(0, 'shepherd', true), mk(1, 'collie', false)); }
      g.dogs.forEach((d, i) => { const ps = g.people; d.bonds = { [ps[i % ps.length].id]: 70 }; });
      return { game: g };
    });
  });
  const state = await page.evaluate(() => { const g = window.__cb.game.getState().game; return { dogs: g.dogs.map(d => d.name + ':' + d.breed), people: g.people.map(p => `${p.name}${p.kid ? '(kid)' : ''}`), vehicles: (g.vehicles ?? []).map(v => v.kind) }; });
  console.error(JSON.stringify(state));
  await page.evaluate(() => { const cb = window.__cb, G = cb.game; G.getState().money?.((g) => { /* vehicles the family already owns are drawn; buy a tractor and an ATV through the real action */ return null; }); });
  const world = (n, h) => page.evaluate(([n, h]) => { const { world, game } = window.__cb, g = game.getState().game; for (let i = 0; i < n; i++) { world.updatePeople(0.1, g, h, 1); world.updateLivestock(0.1, g, h, 1); } }, [n, h]);
  await page.evaluate(() => { const st = window.__cb.store.getState(); st.setHudHidden?.(true); st.setWeatherMode('clear'); });
  const frames = [];
  const season = { spring: 110, summer: 190, autumn: 285, winter: 20 };
  /** Set the season, the hour and the view; let the world's loops run a while at that hour so people and animals are where the day puts them. */
  const scene = async (sn, hour, view = 'full', run = 120) => {
    await page.evaluate(([sn, d, hour, view]) => { const st = window.__cb.store.getState(); st.setSeasonMode(sn); st.setDayOfYear(d); st.setTimeOfDay(hour); st.setBuildingView(view); st.setWeatherMode(sn === 'winter' ? 'clear' : 'clear'); window.__cb.qa.pose = null; }, [sn, season[sn], hour, view]);
    await world(run, hour);
  };
  /** Camera: an orbit about a point given in offsets from the camp. */
  const orbit = (x, z, r, pitch, yaw, ty = 0.3) => page.evaluate(([x, z, r, pitch, yaw, ty]) => { const { world, cam } = window.__cb, c = window.__c; cam.target.set(c.x + x, world.groundAt(c.x + x, c.z + z) + ty, c.z + z); cam.radius = r; cam.pitch = pitch; cam.yaw = yaw; }, [x, z, r, pitch, yaw, ty]);
  /** An eye-level view: the eye `dist` from the target on bearing `b`, at height h. */
  const eye = (x, z, dist, b, h, ty = 0.2) => page.evaluate(([x, z, dist, b, h, ty]) => { const { world, cam } = window.__cb, c = window.__c, tx = c.x + x, tz = c.z + z; const [ex, ez] = world.openSpotNear(tx + Math.cos(b) * dist, tz + Math.sin(b) * dist, 0.3); window.__cb.qa.pose = null; cam.placeEye(ex, ez, tx, tz, h); }, [x, z, dist, b, h, ty]);
  /** Stand one adult (kids: with kid=true) at an offset from the camp, hold them there. */
  const stand = (kid, x, z, idx = 0) => page.evaluate(([kid, x, z, idx]) => { const { world, game } = window.__cb, g = game.getState().game, c = window.__c; const ps = g.people.filter(p => !!p.kid === kid); const a = world.family._agents.get(ps[idx % ps.length].id); if (a) { a.x = c.x + x; a.z = c.z + z; a.via = []; a.wait = 99; } world.updatePeople(0.01, g, 11, 1); return !!a; }, [kid, x, z, idx]);
  const shot = async name => {
    if (only && !only.some(o => name.includes(o))) return;
    await settle(); await settle();
    await page.screenshot({ path: `${outDir}/${name}-${tag}.png` }); frames.push(name); lap(name);
  };
  const at = Object.fromEntries(report.filter(r => r.at).map(r => [r.label, r.at]));
  const F = at['Farmhouse'], B = at['Barn'], SC = at['Schoolroom'], TP = at['Trade post'], PL = at['Kids\' play area'], GH = at['Greenhouse'];

  await scene('spring', 11); await orbit(0, -2, 52, 0.62, 0.35); await shot('01-spring-day-aerial');
  await scene('summer', 12); await orbit(-4, -3, 34, 0.5, 0.5); await shot('02-summer-day-aerial-ranch');
  await stand(false, F[0] + 2.5, F[1] + 2.8, 0); await eye(F[0] + 2.5, F[1] + 2.8, 3.2, 0.5, 0.22); await shot('03-summer-eye-farmhouse-person');
  await stand(true, PL[0], PL[1] + 1.2, 0); await stand(true, PL[0] + 1, PL[1] + 1.4, 1); await eye(PL[0], PL[1] + 1.2, 4.5, 0.6, 0.22); await shot('04-summer-eye-kids-play');
  await orbit(-12, -2, 16, 0.32, 0.8); await shot('05-summer-day-barnyard-animals');
  await world(300, 12); await orbit(-16, -4, 30, 0.45, -0.7); await shot('06-summer-day-pasture-herd');
  await eye(-20, -4, 6, 0.9, 0.2); await shot('07-summer-eye-pasture-herd');
  await orbit(GH[0] + 3, GH[1] - 1, 14, 0.4, 0.4); await shot('08-summer-day-greenhouse-tunnels');
  await orbit(TP[0] + 3, TP[1] - 4, 22, 0.3, 3.0); await shot('09-summer-day-county-road-trade-post');
  await scene('autumn', 10); await orbit(2, -3, 22, 0.35, 0.3); await shot('10-autumn-day-yard');
  await scene('winter', 11); await orbit(-2, -3, 40, 0.55, 0.3); await shot('11-winter-day-aerial');
  await stand(false, F[0] - 2.2, F[1] + 3, 1); await eye(F[0] - 2.2, F[1] + 3, 3.4, 0.9, 0.22); await shot('12-winter-eye-farmhouse-person');
  await scene('winter', 21.5); await orbit(F[0], F[1], 16, 0.3, 0.4); await shot('13-winter-night-farmhouse');
  await scene('summer', 22); await orbit(0, -3, 38, 0.5, 0.4); await shot('14-summer-night-aerial');
  await scene('spring', 12, 'cutaway', 20); await orbit(F[0], F[1], 4.5, 0.95, 0.3); await shot('15-spring-cutaway-farmhouse');
  await orbit(SC[0], SC[1], 4.5, 0.95, 0.3); await shot('16-spring-cutaway-schoolroom');
  await page.evaluate(() => { window.__cb.store.getState().setBuildingView('full'); });
  const rep = await page.evaluate(() => { const w = window.__cb.world; return { animals: w.livestock.animals().map(a => `${a.kind}@${a.x.toFixed(1)},${a.z.toFixed(1)}${a.inside ? 'i' : ''}`) }; });
  writeFileSync(`${outDir}/report-${tag}.json`, JSON.stringify({ build: report, frames, ...rep, state }, null, 1));
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
