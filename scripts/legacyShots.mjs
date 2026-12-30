/**
 * The legacy works (sim/legacyWorks.ts): each building at each stage, finished by day, dusk and night, from above and at eye level with a person, its inside, its burned
 * state, its age, and the Years > Works page.
 *   flock /tmp/cb.lock node scripts/legacyShots.mjs --out /tmp/qa/legacy [--only stone_chapel,county_library,observatory] [--set stages,finished,inside,look,burned,hud] [--w 1280 --h 800]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5369)), outDir = resolve(opt('--out', 'shots/legacy')), W = Number(opt('--w', 1280)), H = Number(opt('--h', 800));
const kinds = opt('--only', 'stone_chapel,county_library,observatory').split(','), sets = opt('--set', 'stages,finished,inside,look,burned,hud').split(','), views = opt('--views', '').split(',').filter(Boolean);
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(300000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(150); } };
const shot = async name => { const f = `${outDir}/${W}-${name}.png`; await page.screenshot({ path: f }); console.error('shot', f); };
/** Put one work on the place at a stage. */
const setup = (kind, o = {}) => page.evaluate(([kind, o]) => {
  const cb = window.__cb, G = cb.game, c = cb.world.camp;
  if (!window.__spot || window.__spot.kind !== kind) {
    const g = structuredClone(G.getState().game); g.structures = []; G.setState({ game: g });
    let best = null;
    for (const r of [0, 1, 2, 3]) { const sp = cb.tool.findSpot(kind, c.x, c.z, r, 40); if (sp) { best = { sp, r }; break; } }
    if (!best) return false;
    window.__spot = { kind, ...best };
  }
  const s = window.__spot, g = structuredClone(G.getState().game), day = Math.floor((15 * 365 + 150) / 7) * 7 + (o.used ? { stone_chapel: 6, county_library: 1, observatory: 4 }[kind] : 0);   // (a Monday: an ordinary night; `used`: an evening the work is lit, sim/legacyWorks.ts legacyEvening)
  g.clock.t = day + 0.45; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24));
  const fin = o.stage === undefined, hours = o.hours ?? 0;
  const st = { id: 'q1', kind, x: s.sp[0], z: s.sp[1], rot: s.r, stage: fin ? 5 : o.stage, done: hours, supplied: true, finishedAt: fin ? day - (o.years ?? 0) * 365 : null, permit: 'ok', finish: { wall: o.stone ?? 'stone' } };
  if (o.burned) { st.roofLost = true; st.roofLostAt = day - 3; st.lost = true; st.supplied = hours > 0; }
  g.structures = [st]; g.utilities.lit = ['q1'];
  g.lineage.established = { day: 4400, year: 12 };
  G.setState({ game: g });
  return true;
}, [kind, o]);
const light = async h => { await page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), h); await frame(3); };
const setView = v => page.evaluate(v => window.__cb.store.getState().setBuildingView(v), v);
/** [name, radius, pitch, yaw (from the front), target height, person?] */
const look = async (R, pitch, yaw, ty, person = true, off = [0, 0]) => {
  await page.evaluate(([R, pitch, yaw, ty, person, off]) => {
    const cb = window.__cb, w = cb.world, st = cb.game.getState().game.structures[0], a = yaw + st.rot * Math.PI / 2;
    const gy = w.groundAt(st.x, st.z), sx = Math.sin(a), cz = Math.cos(a), k = window.__kit[st.kind], fr = st.rot * Math.PI / 2, d = k.cellsZ * 0.25 + 0.45;
    if (person) w.qaFigure(st.x + Math.sin(fr) * d + Math.cos(fr) * 0.35, st.z + Math.cos(fr) * d - Math.sin(fr) * 0.35);
    cb.cam.target.set(st.x + off[0], gy + ty, st.z + off[1]); cb.cam.radius = R; cb.cam.yaw = a; cb.cam.pitch = pitch;
  }, [R, pitch, yaw, ty, person, off]);
  await frame(2);
};
const VIEWS = { eye: [4.7, 0.045, 0.5, 0.78], above: [4.6, 0.75, 0.6, 0.35], side: [4.6, 0.08, 1.9, 0.72], far: [11, 0.55, 0.8, 0.3] };
const DOOR = [2.1, 0.05, 0.12, 0.38];
try {
  await page.goto(`http://localhost:${port}/?lowrender&looktier=high&clean&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('high'); store.getState().setWeatherMode('clear'); });
  await page.evaluate(async () => { window.__kit = (await import('/src/game/buildkit/kit.ts')).KIT; window.__bp = (await import('/src/sim/blueprints.ts')).BLUEPRINTS; });
  await page.waitForTimeout(1000);
  for (const kind of kinds) {
    if (sets.includes('stages')) {
      for (const [n, stage, f] of [['0-site', 0, 0.5], ['1-footing', 1, 0.9], ['2-first-lift', 2, 0.33], ['2-walls', 2, 0.8], ['3-trusses', 3, 0.3], ['3-roof', 3, 0.8], ['4-fitting', 4, 0.8]]) {
        if (!await setup(kind, { stage, hours: await page.evaluate(([k, s, f]) => window.__bp[k].stages[s].hours * f, [kind, stage, f]) })) { console.error('NOSPOT', kind); break; }
        await light(14); await look(...VIEWS.above.with(1, 0.45)); await shot(`${kind}-stage${n}`);
      }
    }
    if (sets.includes('finished')) {
      if (!await setup(kind)) { console.error('NOSPOT', kind); continue; }
      for (const [tag, h, used] of [['day', 14, 0], ['dusk', 19.9, 1], ['night-lit', 21.5, 1], ['night-ordinary', 21.5, 0]]) {
        await setup(kind, { used }); await light(h);
        if (tag === 'night-lit' && (!views.length || views.includes('door'))) { await look(...DOOR, false); await shot(`${kind}-door-${tag}`); }
        for (const [v, a] of Object.entries(VIEWS)) if (!views.length || views.includes(v)) { await look(...a); await shot(`${kind}-${v}-${tag}`); }
      }
    }
    if (sets.includes('inside')) {
      await setup(kind); await light(14); await setView('cutaway'); await look(3.4, 0.95, 0.5, 0.1, false); await shot(`${kind}-inside-above`);
      await look(2.6, 0.55, 0.15, 0.15, false); await shot(`${kind}-inside-low`); await look(2.6, 0.6, 2.7, 0.15, false); await shot(`${kind}-inside-back`); await setView('full');
    }
    if (sets.includes('look')) {
      await light(14);
      for (const [n, o] of [['cut-stone-new', { stone: 'cut_stone' }], ['cut-stone-10y', { stone: 'cut_stone', years: 10 }], ['fieldstone-30y', { years: 30 }], ]) { await setup(kind, o); await light(14); await look(...VIEWS.eye.with(1, 0.2)); await shot(`${kind}-${n}`); }
    }
    if (sets.includes('burned')) {
      // the burned shell before anyone touches it, and the first days of the repair
      for (const [n, o] of [['burned', { stage: 3, burned: true }], ['burned-repair-begun', { stage: 3, hours: 6, burned: true }]]) { await setup(kind, o); await light(14); await look(...VIEWS.eye.with(1, 0.2)); await shot(`${kind}-${n}`); await look(...VIEWS.above); await shot(`${kind}-${n}-above`); await look(...VIEWS.side); await shot(`${kind}-${n}-side`); }
    }
  }
  if (sets.includes('hud')) {
    // the Years > Works page, the What-to-do row and the Build drawer's Legacy group, with the full HUD, at both desktop sizes
    const page2 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page2.setDefaultTimeout(300000); page2.on('pageerror', e => console.error('PAGEERROR', e.message));
    await page2.goto(`http://localhost:${port}/?lowrender&looktier=medium&seed=7`);
    await page2.waitForFunction(() => window.__cb?.game && window.__cb?.qa, null, { timeout: 300000 });
    await page2.evaluate(async () => {
      window.__cb.game.getState().setSpeed(0);
      window.__L = await import('/src/sim/legacyWorks.ts'); window.__C = await import('/src/sim/construction.ts'); window.__D = (await import('/src/store/drawerStore.ts')).useDrawerStore;
      window.__cb.game.getState().money(d => {
        d.money = 1_450_000; d.disaster.mode = 'scenario'; d.disaster.phase = 'peace'; d.disaster.hitAt = 99999; d.disaster.warnAt = 99999; d.clock.t = 13 * 365 + 40.5; d.clock.ticks = Math.round(d.clock.t / (0.25 / 24)); d.stock.staples = 4000; d.lineage.selfFedDays = 400;
        const h = d.site.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
        for (const [k, dx, dz] of [['log_house', 0, 0], ['well_drilled', 4, 2], ['field', -5, 4], ['garden', -3, -4], ['cistern', 6, -3]]) { const st = window.__C.planStructure(d, k, cx + dx, cz + dz, 0); st.stage = 5; st.finishedAt = 100; st.supplied = true; st.permit = 'ok'; }
        return null;
      });
    });
    const shoot = async name => { for (const [w, h] of [[1280, 800], [1512, 860]]) { await page2.setViewportSize({ width: w, height: h }); await page2.waitForTimeout(500); const f = `${outDir}/hud-${w}-${name}.png`; await page2.screenshot({ path: f }); console.error('shot', f); } };
    const works = () => page2.evaluate(() => window.__D.getState().showPage('chronicle', 'works'));
    const edit = fn => page2.evaluate(src => { window.__cb.game.getState().money(d => { (0, eval)(`(${src})`)(d, window.__L, window.__C); return null; }); }, fn.toString());
    await works(); await page2.waitForTimeout(2500); await works(); await page2.waitForTimeout(800); await shoot('works-not-yet');
    await edit(d => { d.lineage.established = { day: 4400, year: 12 }; }); await shoot('works-open');
    await page2.evaluate(() => window.__D.getState().showPage('chronicle', 'family')); await page2.keyboard.press('Escape'); await page2.waitForTimeout(600); await shoot('card-row');
    await page2.keyboard.press('b'); await page2.waitForTimeout(900); const chip = page2.getByRole('button', { name: 'Legacy', exact: true }).first(); if (await chip.count()) await chip.click(); await page2.waitForTimeout(500); await shoot('build-legacy'); await page2.keyboard.press('Escape');
    await edit((d, L, C) => { const h = d.site.home; const st = C.planStructure(d, 'stone_chapel', h.x0 + 20, h.z0 + 20, 0); st.permit = 'ok'; void L; }); await works(); await shoot('works-stone');
    await edit((d, L) => { const w = d.legacy.works[0], st = d.structures.find(x => x.id === w.id); L.answerWork(d, w.id, { q: 'stone', a: 'local' }); st.stage = 2; st.done = 120; st.supplied = true; w.paid = 3; w.stage = 2; w.days = 150; w.spent = 142000; }); await shoot('works-under-way');
    await edit((d, L) => { const w = d.legacy.works[0], st = d.structures.find(x => x.id === w.id); st.stage = 4; st.done = 0; w.paid = 4; w.stage = 4; w.days = 0; w.spent = 202000; L.answerWork(d, w.id, { q: 'names', a: 'lost' }); }); await shoot('works-names');
    await edit((d, L) => { const w = d.legacy.works[0], st = d.structures.find(x => x.id === w.id); L.answerWork(d, w.id, { q: 'door', a: 'county' }); st.stage = 5; st.done = 0; st.finishedAt = d.clock.t; w.paid = 5; w.spent = 257000; w.done = { day: 4785, year: 2040, by: w.by }; }); await shoot('works-finished');
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
