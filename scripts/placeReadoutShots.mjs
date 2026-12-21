/**
 * Placement readout gallery (siting 2): boot a lot, hover the placement ghost over a refused and a good spot for several kinds and shoot with the HUD on.
 * (header of sitingShots.mjs: boot a lot, lay the real starter proposal ("Place all", finished look) with the old rule or the scored rule, and shoot an aerial and an eye-level frame.
 *   flock /tmp/cb.lock node scripts/sitingShots.mjs --scenes scenes.json --out /tmp/siting [--port 5733]
 * scenes.json: [{ "name": "mw-gorge-1", "query": "seed=7&region=mountain_west&lot=gorge&lotseed=6&relief=8&acres=40&elev=1800", "modes": ["legacy","scored"] }]
 * Software GL: frames are drawn at Medium through qa.renderFull (the game itself steps down to Low on software GL).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5741)), outDir = resolve(opt('--out', '/tmp/siting'));
const scenes = JSON.parse(readFileSync(opt('--scenes', 'scenes.json'), 'utf8'));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--num-raster-threads=1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);

const info = [];
try {
  for (const sc of scenes) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(900000);
    page.on('pageerror', e => console.error('pageerror:', e.message.slice(0, 300)));
    await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&firsthour&${sc.query}`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender && window.__cb?.tool, null, { timeout: 1200000 });
    await page.evaluate(() => { window.__cb.game.getState().setSpeed(0); window.__cb.game.setState(s => ({ game: { ...s.game, money: 600000 } })); });
    for (const kind of sc.kinds) {
      const r = await page.evaluate(async (k) => {
        const cb = window.__cb, c = cb.world.camp;
        const { siteProblem } = await import('/src/game/buildkit/underground.ts');
        const { KIT } = await import('/src/game/buildkit/kit.ts');
        const { groundNote } = await import('/src/sim/siting.ts');
        const site = cb.tool._site, def = KIT[k], bad = {}, good = [];
        for (let dx = -26; dx <= 26; dx += 1) for (let dz = -26; dz <= 26; dz += 1) {
          const x = Math.round(c.x) + dx, z = Math.round(c.z) + dz;
          const p = siteProblem(def, x, z, 0, site, []);
          if (p && ['flood_plain', 'flood_foul', 'drop_edge', 'rockfall_zone', 'hill_shade', 'north_facing'].includes(p)) (bad[p] ??= []).push([x, z, Math.hypot(dx, dz)]);
          else if (!p) good.push([x, z, groundNote(x, z, site).kind, Math.hypot(dx, dz)]);
        }
        const out = { kind: k, counts: Object.fromEntries(Object.entries(bad).map(([a, v]) => [a, v.length])), bad: {}, good: {} };
        for (const [p, v] of Object.entries(bad)) { v.sort((a, b) => a[2] - b[2]); out.bad[p] = v[0]; }
        // (the tool also refuses a graded pad that clashes with a neighbor's, a yard with no level site, ...: keep the nearest spots the tool itself shows green)
        for (const kd of ['good', 'exposed', 'shaded']) {
          const v = good.filter(g => g[2] === kd).sort((a, b) => a[3] - b[3]);
          cb.tool.setKind(k);
          for (const c of v.slice(0, 40)) { cb.tool.hoverAt(c[0], c[1], 0); if (cb.tool._ok) { out.good[kd] = c; break; } }
        }
        return out;
      }, kind);
      info.push({ name: sc.name, ...r });
      const targets = [...Object.entries(r.bad).map(([p, v]) => [p, v]), ...Object.entries(r.good).map(([p, v]) => ['ok-' + p, v])];
      for (const [tag, v] of targets) {
        await page.evaluate(([k, x, z]) => { const cb = window.__cb; cb.tool.setKind(k); cb.tool.hoverAt(x, z, 0); cb.camTarget?.(x, z); cb.cam.target.set(x, cb.world.groundAt(x, z), z); cb.cam.radius = 18; cb.cam.pitch = 0.7; cb.cam.yaw = 0.6; }, [kind, v[0], v[1]]);
        const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + 10, { polling: 200 });
        // the label must match the ghost: an 'ok-' spot the tool itself refuses (or a refusal it accepts) would read red (green) under the wrong name, so the frame is dropped and logged
        const live = await page.evaluate(() => window.__cb.tool._ok);
        if (tag.startsWith('ok-') !== !!live) { lap(`${sc.name} ${kind} ${tag}: tool ok=${live} at ${v[0]},${v[1]}, frame skipped (mislabeled)`); info.push({ name: sc.name, kind, tag, mislabeled: true, ok: live }); continue; }
        await page.evaluate(() => window.__cb.qa.renderFull('medium'));
        const st = await page.evaluate(() => ({ ok: window.__cb.tool._ok, problem: window.__cb.game.getState().toolProblem, ground: window.__cb.game.getState().toolGround })); info.push({ name: sc.name, kind, tag, ...st }); const f = `${outDir}/${sc.name}-${kind}-${tag}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 72 }); lap(f);
      }
    }
    await page.close();
  }
} catch (e) { console.error('ERR', e.message); }
import('node:fs').then(fs => fs.writeFileSync(`${outDir}/info.json`, JSON.stringify(info)));
await browser.close(); vite.kill(); process.exit(0);
