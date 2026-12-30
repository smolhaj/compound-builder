/**
 * Broadleaf trees through the year, close up, at the near-to-mid LOD swap (24 u), at the mid-to-far swap (60 u), inside a wood and from the air.
 *   node scripts/treeSeasonShots.mjs --out <dir> [--root <repo>] [--tag after] [--regions mountain_west,appalachia,desert,hill_country] [--days early,late,drop,winter,summer]
 *        [--views near,near2,swap,far,wood,aerial] [--port 5391] [--q medium] [--weather clear|rain|storm]
 * Days follow the region's own leaf calendar (engine/world/season/seasonState.ts): early = 6 days before leaf-out, late = 14 after it, drop = halfway through the drop.
 * `--root` shoots another checkout (before / after pairs from one script).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = resolve(opt('--root', '.')), out = resolve(opt('--out', 'shots/trees')), tag = opt('--tag', 'after'), port = opt('--port', '5391'), q = opt('--q', 'medium');
const regions = opt('--regions', 'mountain_west,appalachia,desert,hill_country').split(','), days = opt('--days', 'early,late,drop,winter').split(','), views = opt('--views', 'near,near2,swap,far,wood,aerial').split(',');
const require = createRequire(root + '/package.json');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', port, '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const region of regions) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(300000);
    page.on('pageerror', e => console.error('PAGEERROR', e.message));
    page.on('console', c => { if (/THREE\.|shader|GLSL|ERROR:/i.test(c.text())) console.error('console:', c.text().slice(0, 600)); });
    await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=${q}&clean&seed=7&region=${region}`);
    await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
    await page.evaluate(([q, w]) => { const { game, store } = window.__cb; game.getState().setSpeed(0); const s = store.getState(); s.setQuality(q); s.setWeatherMode(w); s.setTimeOfDay(13); window.__cb.qa.hideHud?.(true); }, [q, opt('--weather', 'clear')]);
    const frame = async (n, skip = false) => { await page.evaluate(s => { window.__cb.qa.skipDraw = s; }, skip); for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.evaluate(() => { window.__cb.qa.skipDraw = false; }); };
    await frame(2);
    const info = await page.evaluate(() => {
      const W = window.__cb.world, T = W.treeSpecs, B = ['broad', 'oval', 'mesquite', 'paloverde'], c = W.camp, cnt = {};
      for (const t of T) cnt[t.kind] = (cnt[t.kind] || 0) + 1;
      // one open-standing tree of each leafy kind (few neighbors, not far from the camp), and the thickest leafy stand
      const near = (t, r) => T.reduce((n, o) => n + (o !== t && Math.hypot(o.x - t.x, o.z - t.z) < r ? 1 : 0), 0);
      const picks = {};
      for (const k of B) { let best = null; for (const t of T) if (t.kind === k && Math.min(t.x, t.z) > 8 && Math.max(t.x, t.z) < 56) {   // (well inside the lot: off the road and its bridge)
 const s = near(t, 5) * 4 + Math.hypot(t.x - c.x, t.z - c.z) * 0.08; if (!best || s < best.s) best = { s, t }; } if (best) picks[k] = best.t; }
      let wood = null; for (const t of T) if (B.includes(t.kind)) { const s = T.reduce((n, o) => n + (B.includes(o.kind) && Math.hypot(o.x - t.x, o.z - t.z) < 7 ? 1 : 0), 0); if (!wood || s > wood.s) wood = { s, t }; }
      // the clearest side to stand on
      const side = (t, d) => { let b = null; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; let s = 0; for (const o of T) { if (o === t) continue; const dx = o.x - t.x, dz = o.z - t.z, u = dx * Math.cos(a) + dz * Math.sin(a), v = Math.abs(-dx * Math.sin(a) + dz * Math.cos(a)); if (u > 0 && u < d + 2 && v < 2.4) s += (1 + (v < 1.2 ? 1 : 0)) * (o.kind === 'conifer' ? 2 : 1); }
          { const ex = t.x + Math.cos(a) * d, ez = t.z + Math.sin(a) * d; for (const o of T) if (Math.hypot(o.x - ex, o.z - ez) < 1.8) s += 8; if (Math.min(ex, ez) < 3 || Math.max(ex, ez) > 61) s += 5; } s += Math.sin(a) < 0 ? 0.6 : 0; if (!b || s < b.s) b = { s, a }; } return b.a; };
      window.__tp = { picks, wood: wood.t, side };
      return { cnt, kinds: Object.keys(picks), stand: wood.s };
    });
    console.error(region, JSON.stringify(info));
    const kinds = info.kinds.slice(0, 3);
    for (const day of days) {
      const doy = await page.evaluate(async day => { const S = await import('/src/engine/world/season/seasonState.ts'), c = S.seasonState.climate; return day === 'early' ? c.leafOut - 6 : day === 'late' ? c.leafOut + 14 : day === 'drop' ? Math.round((c.peak + c.dropEnd) / 2) : day === 'summer' ? 190 : 22; }, day);
      await page.evaluate(d => { const { game, store } = window.__cb; game.setState(s => { const g = structuredClone(s.game); g.clock.startDoy = ((d - 1 - Math.floor(g.clock.t)) % 365 + 365) % 365 + 1; return { game: g }; }); store.getState().setTimeOfDay(13); store.getState().setDayOfYear(d); }, doy);
      await frame(60, true);
      const shoot = async (name, a) => {
        const ok = await page.evaluate(([name, a]) => {
          const cb = window.__cb, W = cb.world, { picks, wood, side } = window.__tp;
          if (name === 'aerial' || name === 'wood') {
            const t = wood, ga = W.groundAt(t.x, t.z);
            if (name === 'aerial') cb.qa.pose = { x: t.x + 26, y: ga + 24, z: t.z + 26, lx: t.x, ly: ga, lz: t.z, fov: 45 };
            else { const o = W.openSpotNear(t.x, t.z, 0.6), g = W.groundAt(o[0], o[1]), an = 0.7; W.qaFigure(o[0] + Math.cos(an) * 1.6, o[1] + Math.sin(an) * 1.6); cb.qa.pose = { x: o[0], y: g + 0.3, z: o[1], lx: o[0] + Math.cos(an) * 4, ly: g + 0.75, lz: o[1] + Math.sin(an) * 4, fov: 62 }; }
            return true;
          }
          const t = picks[a.kind]; if (!t) return false;
          const sy = t.scale * t.sy, small = a.kind === 'mesquite' || a.kind === 'paloverde', ch = (small ? 0.66 : 1.45) * sy, g = W.groundAt(t.x, t.z), an = side(t, a.d), lx = t.x, ly = g + ch * a.look, lz = t.z;
          const x = t.x + Math.cos(an) * a.d, z = t.z + Math.sin(an) * a.d;
          if (a.d < 8) W.qaFigure(t.x + Math.cos(an + 0.5) * 0.9, t.z + Math.sin(an + 0.5) * 0.9);
          cb.qa.pose = { x, y: Math.max(W.groundAt(x, z) + 0.3, a.up ? g + ch + a.up : 0), z, lx, ly, lz, fov: a.fov };
          return true;
        }, [name, a ?? {}]);
        if (!ok) return;
        await frame(2);
        await page.screenshot({ path: `${out}/${tag}-${region}-${day}-${name}${a ? '-' + a.kind : ''}.jpg`, quality: 85 });
      };
      for (const kind of kinds) {
        if (views.includes('near')) await shoot('near', { kind, d: 5.2, look: 0.85, fov: 45 });
        if (views.includes('near2')) await shoot('close', { kind, d: 2.4, look: 1.15, fov: 50 });
        if (views.includes('swap')) { await shoot('swap23', { kind, d: 23.2, look: 1, fov: 13, up: 2 }); await shoot('swap25', { kind, d: 25.2, look: 1, fov: 12, up: 2 }); }
        if (views.includes('far')) { await shoot('far58', { kind, d: 57, look: 1, fov: 9, up: 9 }); await shoot('far63', { kind, d: 63, look: 1, fov: 8.2, up: 10 }); }
      }
      if (views.includes('wood')) await shoot('wood');
      if (views.includes('aerial')) await shoot('aerial');
      console.error('done', region, day, doy);
    }
    await page.close();
  }
} catch (e) { console.error('ERR', e.stack); process.exitCode = 1; } finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(), 200); }
