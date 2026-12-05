/**
 * Impact-day readability: for each disaster the world is put at the hit (phase peace -> impact, so the game's own impact camera framing runs) and shot
 * at dawn, noon, dusk and night from the camera the player is left with, plus the old wide view, with the mean / 5th-percentile brightness of each frame
 * printed (a frame that is "almost black" shows in the numbers).
 *   flock /tmp/cb.lock node scripts/impactDayShots.mjs --kinds wildfire,nuclear,ash_winter,pandemic,mega_quake --out shots/impact [--days 0.1] [--hours dawn,noon,dusk,night] [--wide] [--extra eye,sky,truck] [--port 5971]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5971)), quality = opt('--quality', 'medium');
const quickDay = Number(opt('--day', 6));
const quickDays = opt('--days', String(quickDay)).split(',').map(Number);   // (a fade over weeks: --days -2,3,20,60)
const quick = true;   // day 6 at noon and at night only (eye and air): the look at rest, a fraction of the frames
const ALL = 'grid_down,cyberattack,financial,lawless,drought,pandemic,solar_flare,wildfire,ash_winter,nuclear,zombies,invasion,civil_war,bioweapon,asteroid,unknown';
const kinds = (opt('--kinds', 'ash_winter,grid_down,wildfire') === 'all' ? ALL : opt('--kinds', 'ash_winter,grid_down,wildfire')).split(',');
const only = opt('--only', '');   // shoot just these of --kinds (the date of each kind still follows its place in --kinds, so a partial run matches a full one)
const region = opt('--region', '');   // a region id (desert, pnw, plains, north_woods ...): the world is built there
// --hours 12,23 or dawn,noon,dusk,night (quick mode); --views eye,aerial
const HOURS = { dawn: 6.4, noon: 12, dusk: 18.6, night: 23, late: 2 };
const hours = opt('--hours', 'noon,night').split(',').map(h => [h, HOURS[h] ?? Number(h)]);
const views = opt('--views', 'aerial,eye').split(',');
const outDir = resolve(opt('--out', 'shots/collapse'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => {
  vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); });
  vite.on('exit', c => fail(new Error(`vite exited ${c}`)));
});
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const [vw, vh] = opt('--size', '1440x810').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender${region ? `&region=${region}` : ''}`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 900000 });
  // (software GL: the live loop draws Low; each shot lifts one frame to full quality, with the weather layer on)
  await page.evaluate(() => { window.__cb.qa.weather = true; });
  const frames = async (k) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  let warmed = false;
  const shot = async (name, k = 6) => { await frames(warmed ? 2 : 10); warmed = true; await page.evaluate(q => window.__cb.qa.renderFull(q), quality === 'medium' ? 'medium' : quality === 'low' ? 'low' : 'high'); const f = `${outDir}/${name}.png`; await page.screenshot({ path: f }); console.log(f); };
  // a cabin with a palisade, finished
  await page.evaluate(() => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
    G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    const h = 9;
    G.getState().planRun('log_palisade', [[sp[0] - h, sp[1] - h], [sp[0] + h, sp[1] - h], [sp[0] + h, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]], [], 0);
    window.__spot = sp;
  });
  await frames(4);
  const view = async (mode, hour = 12) => page.evaluate(([mode, quick, hour]) => {
    window.__cb.store.setState({ hudHidden: mode === 'eye' || quick });
    const cb = window.__cb, sp = window.__spot, gr = cb.world.groundAt;
    if (mode === 'eye') { const x = sp[0] + 2, z = sp[1] + 7; cb.qa.pose = { x, y: gr(x, z) + 0.34, z, lx: sp[0] - 1, ly: gr(sp[0], sp[1]) + 0.9, lz: sp[1] - 8, fov: 66 }; }
    // 'sky': from a porch's height (over the low trees) looking north up the county road, where the town, the fires and the road's lights lie
    else if (mode === 'sky') { const x = sp[0] + 2, z = sp[1] + 7; cb.qa.pose = { x, y: gr(x, z) + 1.5, z, lx: sp[0] - 1, ly: gr(x, z) + 2.1, lz: sp[1] - 8, fov: 80 }; }
    // the twilight sky: toward the sun (west at dusk, east at dawn) and away from it, a wide frame, the eye a little higher so the sky has room
    else if (mode === 'sun' || mode === 'anti') { const s0 = (mode === 'sun') === (hour >= 12) ? -1 : 1; const x = sp[0] + 15, z = sp[1] + 15; cb.qa.pose = { x, y: gr(x, z) + 0.7, z, lx: x + s0 * 12, ly: gr(x, z) + 2.4, lz: z - 3, fov: 80 }; }
    // 'truck': the delivery truck held at the yard, seen from eye height a few strides off (qaHold keeps it drawn between deliveries)
    else if (mode === 'truck') {
      cb.world.truck.qaHold([{ material: 'lumber', qty: 8 }, { material: 'roofing', qty: 4 }], -1);
      const t = cb.world.truck.at, x = t[0] + 0.5, z = t[1] + 2.1;
      cb.qa.pose = { x, y: gr(x, z) + 0.42, z, lx: t[0], ly: gr(t[0], t[1]) + 0.15, lz: t[1], fov: 62 };
    }
    else if (mode === 'keep') { cb.qa.pose = null; }
    else { cb.qa.pose = null; cb.cam.target.set(sp[0], gr(sp[0], sp[1]), sp[1]); cb.cam.radius = 26; cb.cam.pitch = 0.62; cb.cam.yaw = 0.7; }
  }, [mode, quick, hour]);
  // put the world at a day (days from the hit) and hour; the disaster's phase and tracks follow
  const setDay = (kind, days, hour, variant, exact = false) => page.evaluate(async ([kind, days, hour, variant, exact, kinds]) => {
    const { triggerDisaster, tracksAt } = await import('/src/sim/disaster.ts');
    const G = window.__cb.game;
    G.setState(s => {
      const g = structuredClone(s.game);
      for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; }
      for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
      if (kind === 'peace') { g.disaster.kind = null; g.disaster.phase = 'peace'; g.clock.t = 30 + 0.25 + (hour - 12) / 24; g.clock.speed = 0; g.gate.pending = null; g.gate.incoming = null; return { game: g, resumeTo: null }; }
      if (g.disaster.kind !== kind) { g.disaster.mode = 'sandbox'; g.disaster.phase = 'peace'; triggerDisaster(g.disaster, 0, kind, g.seed, 14, variant); g.disaster.hitAt = 20 + 40 * Math.max(0, kinds.indexOf(kind)); g.disaster.warnAt = g.disaster.hitAt - 14; g.disaster.fate = 'full'; }
      const hit = g.disaster.hitAt;
      g.clock.t = exact ? hit + days : Math.floor(hit + days) + 0.25 + (hour - 12) / 24;
      g.clock.speed = 0; g.gate.pending = null; g.gate.incoming = null;
      g.disaster.phase = days < -0.001 ? 'warning' : days < 3 ? 'impact' : 'survival';
      g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
      return { game: g, resumeTo: null };
    });
  }, [kind, days, hour, variant, exact, kinds]);
  const wide = args.includes('--wide');
  const days = opt('--days', '0.1').split(',').map(Number);
  for (const kind of kinds) {
    for (const d of days) for (const [hn, hh] of hours) {
      // peace first (the framing fires on the change to impact), then the hit at this hour
      await setDay(kind, -20, 12, undefined);
      await frames(2);
      await page.evaluate(() => { window.__cb.cam.glideTo(window.__spot[0], window.__spot[1], 70, 0.7, 0); });
      await setDay(kind, d, hh, undefined);
      await frames(3);
      await view('keep', hh); await shot(`${kind}-day${d}-${hn}-impact`, 10);
      for (const v of opt('--extra', '').split(',').filter(Boolean)) { await view(v, hh); await shot(`${kind}-day${d}-${hn}-${v}`, 10); }
      if (wide) { await view('aerial', hh); await shot(`${kind}-day${d}-${hn}-wide`, 10); }
    }
  }
} finally {
  await browser.close();
  vite.kill();
  setTimeout(() => process.exit(0), 200);
}
