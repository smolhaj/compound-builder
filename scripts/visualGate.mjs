/**
 * Visual integrity gate, layer 3 (docs/VISUAL_QA.md): a matrix of frames rendered one scene at a time (software GL, `?lowrender`, `renderFull`)
 * and checked by pixel-level rules (scripts/visualGateCore.mjs): not black / white / one color, luminance in bounds, a blue clear noon sky, a horizon,
 * no magenta or gray placeholder, no giant flat blob, sane edge density. Also reads window.__cb.qa.integrity (the runtime validator's log) and the
 * page's console errors after every scene. Writes <out>/report.md and report.json plus every PNG, and exits 1 when any frame fails.
 *
 *   flock /tmp/cb.lock node scripts/visualGate.mjs [--out shots/visual-gate] [--regions desert,new_england,pnw,plains] [--quality medium]
 *        [--quick] [--only summer-noon] [--port 5987] [--soft]
 *
 * --quick: one region, five frames. The full matrix is 4 regions x 11 frames = 44 and takes a long time on software GL, so it is opt-in (never part
 * of `npm test`); run it before a visual change merges.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { analyze } from './visualGateCore.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const flag = k => args.includes(k);
const outDir = resolve(opt('--out', 'shots/visual-gate'));
const quality = opt('--quality', 'medium');
const port = Number(opt('--port', 5987));
const quick = flag('--quick');
const regions = opt('--regions', quick ? 'plains' : 'desert,new_england,pnw,plains').split(',');
const only = opt('--only', null);
mkdirSync(outDir, { recursive: true });

/** The frame matrix per region: [scene, season, hour, weather, view, name]. */
const FRAMES = [
  ['bare', 'summer', 12, 'clear', 'eye'], ['bare', 'winter', 10, 'snow', 'aerial'],
  ['compound', 'spring', 8, 'partly', 'eye'], ['compound', 'summer', 12, 'clear', 'eye'], ['compound', 'summer', 12, 'clear', 'aerial'],
  ['compound', 'summer', 18.4, 'clear', 'eye'], ['compound', 'fall', 15, 'overcast', 'eye'], ['compound', 'winter', 11, 'snow', 'eye'],
  ['compound', 'summer', 23, 'clear', 'eye'], ['compound', 'fall', 17, 'rain', 'eye'],
  ['damaged', 'summer', 12, 'clear', 'close'],
].map(([scene, season, hour, weather, view]) => ({ scene, season, hour, weather, view, name: `${scene}-${season}-h${String(hour).replace('.', '_')}-${weather}-${view}` }));
const QUICK = new Set(['bare-summer-h12-clear-eye', 'compound-summer-h12-clear-eye', 'compound-summer-h12-clear-aerial', 'compound-summer-h23-clear-eye', 'damaged-summer-h12-clear-close']);
const matrix = FRAMES.filter(f => (!quick || QUICK.has(f.name)) && (!only || f.name.includes(only)));

const results = [];
const record = (r) => { results.push(r); console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${r.region}/${r.name}${r.pass ? '' : '  ' + r.failures.join('; ')}`); };

const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const region of regions) {
    // one scene (one page) at a time: the world is rebuilt per region, so nothing leaks between regions
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(900000);
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`); });
    await page.goto(`http://localhost:${port}/?seed=7&clean&lowrender&region=${region}&acres=40&lotseed=8`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
    await page.evaluate(() => { window.__cb.qa.weather = true; window.__cb.game.getState().setSpeed(0); window.__cb.store.setState({ hudHidden: true }); });
    const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
    let lastSeason = null;
    let staged = false, damaged = false, spot = null, box = null;
    const stage = async () => {
      spot = await page.evaluate(() => {
        const cb = window.__cb, G = cb.game, c = cb.world.camp;
        G.setState(s => ({ game: { ...s.game, money: 500_000_000 } }));
        const put = (k, x, z, r = 10) => { const sp = cb.tool.findSpot(k, x, z, 0, r); if (!sp) return null; G.getState().plan(k, sp[0], sp[1], 0); return sp; };
        const home = put('timber_cabin', c.x, c.z, 8);
        put('barn', c.x + 12, c.z - 6, 8); put('workshop', c.x - 10, c.z - 4, 8); put('chicken_coop', c.x + 4, c.z + 6, 8); put('greenhouse', c.x - 8, c.z + 8, 8); put('garden', c.x + 8, c.z + 10, 8);
        if (home) { const h = 11; G.getState().planRun('stone_wall', [[home[0] - h, home[1] - h], [home[0] + h, home[1] - h], [home[0] + h, home[1] + h], [home[0] - h, home[1] + h], [home[0] - h, home[1] - h]], [], 0); }
        G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; } for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } g.utilities.lit = ['x']; g.clock.speed = 0; g.gate.pending = null; g.gate.incoming = null; return { game: g }; });
        return home;
      });
      if (!spot) throw new Error(`${region}: no spot for the house`);
      box = await page.evaluate(async () => { const { boxOf } = await import('/src/sim/raidWear.ts'); return boxOf(window.__cb.game.getState().game.structures.find(x => x.kind === 'timber_cabin')); });
      await page.evaluate(([sp]) => { const w = window.__cb.world, [fx, fz] = w.openSpotNear(sp[0] + 2.6, sp[1] + 4.2, 0.3); w.qaFigure(fx, fz); }, [spot]);
      staged = true;
    };
    const damage = async () => {
      await page.evaluate(async () => {
        const { applyRaidDamage } = await import('/src/sim/raidDamage.ts'); const { boxOf } = await import('/src/sim/raidWear.ts'); const { mulberry32 } = await import('/src/sim/rng.ts');
        window.__cb.game.setState(s => {
          const g = structuredClone(s.game), home = g.structures.find(x => x.kind === 'timber_cabin'), b = boxOf(home), cz = (b.z0 + b.z1) / 2;
          const ev = [{ t: 1, kind: 'rocket', from: 'r_2', x: b.x1 + 1.3, z: cz }, { t: 3, kind: 'breach', x: b.x1 + 1.5, z: b.z1 + 1.5 }];
          for (let i = 0; i < 18; i++) ev.push({ t: 4 + i, kind: 'shot', from: 'r_1', to: 'h_1', hit: false });
          applyRaidDamage(g, { events: ev, units: [] }, true, mulberry32(5));
          return { game: g };
        });
      });
      damaged = true;
    };
    for (const f of matrix) {
      try {
        if (f.scene !== 'bare' && !staged) await stage();
        if (f.scene === 'damaged' && !damaged) await damage();
        await page.evaluate(f => {
          const cb = window.__cb, st = cb.store.getState();
          st.setTimeOfDay(f.hour); st.setSeasonMode(f.season); st.setWeatherMode(f.weather);
          cb.game.setState(s => { const g = structuredClone(s.game); g.clock.t = 30 + 0.25 + (f.hour - 12) / 24; g.clock.speed = 0; return { game: g }; });
        }, f);
        await frames(8);
        // (the ground's snow, frost and leaf color ease over a few real seconds too)
        if (f.season !== lastSeason) { await page.waitForTimeout(12000); lastSeason = f.season; }
        // weather and season ease in over real seconds: wait until the smoothed outputs reach the kind's target, or the frame shows the last scene's weather
        await page.waitForFunction(w => {
          const T = { clear: [0, 0, 0], partly: [0.1, 0, 0], overcast: [0.82, 0, 0], rain: [0.88, 0.6, 0], storm: [0.95, 0.8, 0], snow: [0.8, 0, 0.5], fog: [0.4, 0, 0] }[w];
          const o = window.__cb.weather.outputs; return !T || (Math.abs(o.cloud - T[0]) < 0.12 && Math.abs(o.rain - T[1]) < 0.1 && Math.abs(o.snow - T[2]) < 0.12);
        }, f.weather, { timeout: 120000, polling: 500 }).catch(() => {});
        // the pose: eye level a few strides from the house looking across the yard (the top tenth of the frame is sky), or from above
        await page.evaluate(([v, sp, camp, b]) => {
          const cb = window.__cb, gr = cb.world.groundAt, c = sp ?? [camp.x, camp.z];
          // (close: the raid's side of the house, at eye level, as stageDamageShots frames it; the sky is not in the top band)
          // (an open spot, so the eye is never inside a tree crown or a bush)
          const open = (x, z) => { const [ox, oz] = cb.world.openSpotNear(x, z, 0.6); return [ox, oz]; };
          if (v === 'close' && b) { const x = b.x1 + 2.3, z = b.z1 + 2.3; cb.qa.pose = { x, y: gr(x, z) + 0.3, z, lx: b.x1 - 0.2, ly: gr(b.x1, b.z1) + 0.2, lz: b.z1 - 0.6, fov: 72 }; }
          else if (v === 'eye') { const [x, z] = open(c[0] + 2, c[1] + 7); cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: c[0] - 1, ly: gr(x, z) + 0.6, lz: c[1] - 8, fov: 66 }; }
          else { cb.qa.pose = null; cb.cam.target.set(c[0], gr(c[0], c[1]), c[1]); cb.cam.radius = 30; cb.cam.pitch = 0.6; cb.cam.yaw = 0.7; }
        }, [f.view, spot, await page.evaluate(() => ({ x: window.__cb.world.camp.x, z: window.__cb.world.camp.z })), box]);
        await frames(30);   // (weather and season ease in over a few seconds)
        await page.evaluate(q => window.__cb.qa.renderFull(q), quality);
        const file = `${outDir}/${region}-${f.name}.png`;
        const png = await page.screenshot({ path: file });
        const px = await page.evaluate(async b64 => {
          const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
          const x = c.getContext('2d'); x.drawImage(img, 0, 0);
          return { w: img.width, h: img.height, data: Array.from(x.getImageData(0, 0, img.width, img.height).data) };
        }, png.toString('base64'));
        const res = analyze(Uint8ClampedArray.from(px.data), px.w, px.h, { hour: f.hour, weather: f.weather, season: f.season, eye: f.view === 'eye', kind: f.scene });
        const integrity = await page.evaluate(() => (window.__cb.qa.integrity?.entries ?? []).map(e => `${e.what} ${e.where} x${e.count}`));
        const failures = [...res.failures];
        if (integrity.length) failures.push(`integrity log: ${integrity.join(', ')}`);
        if (errors.length) { failures.push(`page errors: ${errors.slice(0, 3).join(' | ')}`); errors.length = 0; }
        record({ region, ...f, file, pass: failures.length === 0, failures, stats: res.stats });
      } catch (e) {
        record({ region, ...f, file: null, pass: false, failures: [`harness error: ${String(e.message).slice(0, 200)}`], stats: null });
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  vite.kill();
  const bad = results.filter(r => !r.pass);
  const md = [`# Visual gate report`, '', `${results.length} frames, ${results.length - bad.length} pass, ${bad.length} fail. Quality ${quality}, regions ${regions.join(', ')}.`, '',
    '| frame | result | mean | spread | blob | edge | sky rgb | notes |', '|---|---|---|---|---|---|---|---|',
    ...results.map(r => `| ${r.region}/${r.name} | ${r.pass ? 'ok' : '**FAIL**'} | ${r.stats?.mean ?? ''} | ${r.stats?.std ?? ''} | ${r.stats?.blob ?? ''} | ${r.stats?.edge ?? ''} | ${r.stats?.sky?.join(',') ?? ''} | ${r.failures.join('; ')} |`)].join('\n');
  writeFileSync(`${outDir}/report.md`, md + '\n');
  writeFileSync(`${outDir}/report.json`, JSON.stringify(results, null, 1));
  console.log(`${results.length - bad.length}/${results.length} frames pass; report at ${outDir}/report.md`);
  process.exitCode = bad.length && !flag('--soft') ? 1 : 0;
  setTimeout(() => process.exit(process.exitCode), 200);
}
