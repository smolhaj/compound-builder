/**
 * QA: the creek willows (the bank clumps `_plantShrubs` plants): the willow nearest the water, an eye-level frame beside it (a person for scale) and
 * a frame from above, plus its numbers (centre to water edge, crown overhang). Run on main and on a branch to compare.
 * node scripts/willowShots.mjs --region pnw --seed 7 --out /tmp/x --tag after [--port 5881]
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
const region = opt('region', 'ozarks'), seed = opt('seed', '3'), out = opt('out', '/tmp/claude-0/collide2'), tag = opt('tag', 'x'), port = Number(opt('port', 5881));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--in-process-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&seed=${seed}&region=${region}&showcase=mountain&rings=1`);
  await page.waitForFunction(() => window.__cb?.qa?.renderFull, null, { timeout: 1200000 });
  await page.evaluate(() => { const cb = window.__cb; cb.game.getState().setSpeed(0); cb.store.getState().setHudHidden?.(true); });
  await page.waitForFunction(() => !document.body.innerText.includes('Building the compound'), null, { timeout: 900000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const info = await page.evaluate(() => {
    const cb = window.__cb, w = cb.world, cr = w.parcel.creek, hw = cr.halfWidth;
    const wl = w.lowCover.filter(o => o.h === 0.5).map(o => ({ x: o.x, z: o.z, r: o.r, edge: Math.abs(o.z - cr.zAt(o.x)) - hw, s: o.r / 0.6 }));
    // crown reach 0.55 u per scale past the centre; overhang = reach - edge distance
    wl.forEach(o => { o.over = 0.55 * o.s - o.edge; });
    wl.sort((p, q) => q.over - p.over);
    const fence = w.onPerimeterLine ? wl.filter(o => w.onPerimeterLine(o.x, o.z, 0.6 + 0.3 * o.s)).length : -1;
    return { n: wl.length, worst: wl.slice(0, 3), overhanging: wl.filter(o => o.over > 0).length, nearFence: fence };
  });
  console.log(tag, JSON.stringify(info));
  const shot = async nm => { await page.evaluate(() => window.__cb.qa.renderFull('medium')); const f = `${out}/willow-${tag}-${nm}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 80 }); console.log(f); };
  const w0 = info.worst[0];
  if (w0) {
    for (const [nm, k] of [['eyeA', 0], ['eyeB', 1]]) {
      const w = info.worst[k]; if (!w) continue;
      await page.evaluate(w => {
        const cb = window.__cb, wo = cb.world, gr = wo.groundAt, cr = wo.parcel.creek;
        // stand on the far side from the water, 2.4 u back from the clump, looking along the bank at it; a person beside it
        const side = Math.sign(w.z - cr.zAt(w.x)) || 1, ex = w.x + 1.6, ez = w.z + side * 1.9;
        cb.world.qaFigure?.(w.x - 0.9, w.z + side * 1.4);
        cb.qa.pose = { x: ex, y: gr(ex, ez) + 0.34, z: ez, lx: w.x, ly: gr(w.x, w.z) + 0.3, lz: w.z - side * 0.4, fov: 66 };
      }, w);
      await page.waitForTimeout(1200);
      await shot(nm);
    }
    // under the skirt: a person beside the trunk, the camera at the crown's edge at a person's eye height, then looking straight up from under the crown (lit from above, not black)
    for (const [nm, f] of [['under', 0], ['up', 1]]) {
      await page.evaluate(([w, f]) => {
        const cb = window.__cb, wo = cb.world, gr = wo.groundAt;
        wo.qaFigure?.(w.x + 0.35, w.z + 0.1);
        const ex = w.x + (f ? 0.15 : 1.5), ez = w.z + (f ? 0.2 : 0.2);
        cb.qa.pose = f ? { x: ex, y: gr(ex, ez) + 0.2, z: ez, lx: w.x + 0.3, ly: gr(w.x, w.z) + 1.5, lz: w.z, fov: 80 } : { x: ex, y: gr(ex, ez) + 0.26, z: ez, lx: w.x + 0.35, ly: gr(w.x, w.z) + 0.24, lz: w.z + 0.1, fov: 62 };
      }, [w0, f]);
      await page.waitForTimeout(1200);
      await shot(nm);
    }
    await page.evaluate(w => { const cb = window.__cb; cb.qa.pose = null; cb.cam.target.set(w.x, cb.world.groundAt(w.x, w.z), w.z); cb.cam.radius = 12; cb.cam.pitch = 1.15; cb.cam.yaw = 0.4; }, w0);
    await page.waitForTimeout(1200);
    await shot('aerial');
  }
} catch (e) { console.error('ERR', e.message); }
await browser.close(); vite.kill(); process.exit(0);
