/**
 * A corner lot with both gates open: the place from above, the end of the first drive with the second one joining it, and the second gate, by day and by night, with a person for scale.
 *   flock /tmp/cb.lock node scripts/secondGateShots.mjs --query 'region=plains&nocreek&lay=facing:S,road:cornerR,drive:easy' --name plains --out /tmp/claude-0/secondgate --port 5953
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5953)), out = resolve(opt('--out', '/tmp/claude-0/secondgate')), name = opt('--name', 'plains');
const query = opt('--query', 'region=plains&nocreek&lay=facing:S,road:cornerR,drive:easy');
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(300000);
  page.on('pageerror', e => console.error('PAGEERROR', e.message));
  await page.goto(`http://localhost:${port}/?lowrender&clean&drive&seed=7&${query}`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { const { game, store } = window.__cb, s = store.getState(); game.getState().setSpeed(0); s.setQuality('medium'); s.setWeatherMode('clear'); s.setSeasonMode('summer'); s.setDayOfYear(190); });
  // the second gate, and a wall round the yard with a gate on each drive
  const at = await page.evaluate(async () => {
    const { game: G, world: w } = window.__cb;
    const S = await import('/src/sim/secondGate.ts'), R = await import('/src/sim/roadGate.ts'), D = await import('/src/sim/sideRoad.ts');
    G.setState(s => { const g = structuredClone(s.game), o = S.secondGateOptions(g), k = S.suggestedSide(o); if (k < 0) throw new Error('no second gate here'); g.site.entrance2 = { x: o[k].x, avoid: S.surveyRound(g), due: null }; return { game: g }; });
    for (let i = 0; i < 3; i++) await window.__cb.qa.renderNow();
    const c = w.camp, h = 12, pts = [[c.x - h, c.z - h], [c.x + h, c.z - h], [c.x + h, c.z + h], [c.x - h, c.z + h], [c.x - h, c.z - h]];
    G.getState().planRun('concrete_wall', pts, R.autoRoadGates('concrete_wall', pts, R.autoRoadGates('concrete_wall', pts, [], w.access.drive).gates, D.sideDriveOf(G.getState().game)).gates, 0);
    G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; });
    for (let i = 0; i < 3; i++) await window.__cb.qa.renderNow();
    const d = w.access.drive, e = d[d.length - 1], p = d[d.length - 6], s = w.secondDrive, j = s.pts[s.pts.length - 1];
    return { camp: [c.x, c.z], end: e, dir: Math.atan2(e[0] - p[0], e[1] - p[1]), join: j, gate2: s.gate, first: d.length };
  });
  console.log(JSON.stringify(at));
  const shot = async (id, tod, f) => {
    await page.evaluate(h => window.__cb.store.getState().setTimeOfDay(h), tod);
    await page.evaluate(([a, src]) => (new Function('a', 'cb', src))(a, window.__cb), [at, f]);
    for (let i = 0; i < 3; i++) await page.evaluate(() => window.__cb.qa.renderFull('medium'));
    await page.waitForTimeout(150); await page.screenshot({ path: `${out}/${name}-${id}.png` }); console.log(`${name}-${id}`);
  };
  const pose = (x, z, r, pitch, yaw, up = 0) => `cb.cam.target.set(${x}, cb.world.groundAt(${x}, ${z}) + ${up}, ${z}); cb.cam.radius = ${r}; cb.cam.pitch = ${pitch}; cb.cam.yaw = ${yaw};`;
  await shot('above-day', 11, pose('a.camp[0] + 10', 'a.camp[1] + 8', 62, 1.15, 0.6));
  await shot('above-night', 22.5, pose('a.camp[0] + 6', 'a.camp[1] + 4', 40, 0.95, 0.6));
  await shot('end-above', 13, pose('a.join[0]', 'a.join[1]', 9, 0.95, 'a.dir + 2.4'));
  const fig = 'cb.world.qaFigure(a.end[0] + 0.5, a.end[1] - 0.5);';
  await shot('end-eye', 16, fig + pose('a.end[0]', 'a.end[1]', 3.6, 0.2, 'a.dir + 2.6', 0.12));
  await shot('end-night', 22.5, fig + pose('a.end[0]', 'a.end[1]', 5, 0.4, 'a.dir + 2.6', 0.1));
  await shot('gate2-eye', 15, 'cb.world.qaFigure(a.gate2.x + 0.7, a.gate2.z);' + pose('a.gate2.x', 'a.gate2.z', 5, 0.16, 'a.gate2.rot + 0.5', 0.15));
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill();
process.exit(0);
