// Clip audit on a live scene (docs: CLAUDE.md "no clipping"): loads each showcase world headless (like perfBudget.mjs: `&lowrender`, nothing drawn each frame) and
// reads solid boxes from the scene through window.__cb, then reports every overlap that the pure interior audit (src/game/buildkit/clipAudit.test.ts) cannot see:
//   - trees standing in a building's footprint (or on a wall line),
//   - fences / walls / hedges whose line runs through a building,
//   - camp and yard props (tents, fire pits, stock, vehicles) with geometry inside a building,
//   - wildlife and livestock standing inside a building,
// Exit 1 when anything is reported (the allowlist is CLIP_OK below: a named entry with a reason).
//
//   npm run build && node scripts/clipAudit.mjs [--scenes a,b] [--port 4196]       (needs playwright with chromium, like perfBudget.mjs)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 4196));
const budget = JSON.parse(readFileSync(new URL('./perfBudget.json', import.meta.url), 'utf8'));
const only = opt('--scenes', '') ? opt('--scenes', '').split(',') : ['mountain'];
// (scenes that are not perf-budget scenes: the fortress showcase, two rings of stone wall on the shelf layout)
const MOAT_SETUP = `{ const G = window.__cb.game, c = window.__cb.world.camp, R = 13;
  G.getState().planRun('moat', [[c.x - R, c.z - R], [c.x + R, c.z - R], [c.x + R, c.z + R], [c.x - R, c.z + R], [c.x - R, c.z - R]], []);
  G.getState().planRun('covered_bridge', [[c.x - 2, c.z + R + 1], [c.x - 2, c.z + R - 1]], []);
  G.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = g.clock.t - 10; } return { game: g }; }); }`;
const EXTRA = { grown_legacy: { query: (budget.scenes.grown?.query ?? '') + '&legacy' }, moat: { query: 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain', setup: MOAT_SETUP }, fortress: { query: 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain&rings=2&wall=stone&layout=shelf' } };
const scenes = Object.entries({ ...budget.scenes, ...EXTRA }).filter(([k]) => only.includes(k));
/** Named exceptions: `kind|detail` fragments with the reason they stay. Empty on purpose. */
const CLIP_OK = {};
setTimeout(() => { console.error('clipAudit watchdog: over 9 minutes'); process.exit(2); }, 9 * 60 * 1000).unref();
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
try {
  for (const [name, sc] of scenes) {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 640 } })).newPage();
    page.setDefaultTimeout(150000);
    await page.goto(`http://localhost:${port}/?${sc.query}&lowrender&looktier=medium`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
    if (sc.query.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
    if (sc.setup) { await page.evaluate(sc.setup); await page.evaluate(() => new Promise(ok => { const f0 = window.__cb.qa.frames; const w = () => (window.__cb.qa.frames >= f0 + 12 ? ok() : setTimeout(w, 30)); w(); })); }
    const found = await page.evaluate(() => {
      const cb = window.__cb, w = cb.world, g = cb.game.getState().game, out = [];
      const on = (x, z, pad = 0, porch = false) => w.onBuilding(x, z, pad, porch, true);
      for (const t of w.treeSpecs ?? []) { if (on(t.x, t.z, 0, true)) out.push(['tree', `in a building at ${t.x.toFixed(1)},${t.z.toFixed(1)}`]); else if (w.onPerimeterLine?.(t.x, t.z, 0.1)) out.push(['tree', `on a wall line at ${t.x.toFixed(1)},${t.z.toFixed(1)}`]); }
      for (const r of g.perimeter ?? []) {
        if (r.hostId || !r.pts) continue;
        let arc = 0;   // (distance along the run: a gate span, where a gate or a gate house stands instead of wall, is not wall; the same rule as waterClips)
        const gates = r.gates ?? [];
        for (let i = 0; i + 1 < r.pts.length; i++) {
          const a = r.pts[i], b = r.pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / 0.25));
          let hit = false;
          for (let k = 0; k <= n && !hit; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (gates.some(q => Math.abs(arc + len * k / n - q.at) < q.w / 2 + 0.3)) continue; if (w.onBuilding(x, z, 0, false)) { out.push(['wall', `${r.kind} ${r.id} runs through a building at ${x.toFixed(1)},${z.toFixed(1)}`]); hit = true; } }
          arc += len;
        }
      }
      const V = new cb.THREE.Vector3();
      // (a wall or drain that reaches a dome stops at its edge, game/perimeter trimSpans: so the DRAWN runs are checked against the dome ground, not the saved points)
      for (const [id, rg] of w._runGroups ?? []) {
        let n = 0, at = '';
        rg.group.updateMatrixWorld(true);
        rg.group.traverse(o => { if (!o.isMesh || !o.visible || o.isInstancedMesh) return; const p = o.geometry?.getAttribute?.('position'); if (!p) return; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (V.y > 0.02 && w.onDome?.(V.x, V.z, -0.03)) { n++; at ||= `${V.x.toFixed(1)},${V.z.toFixed(1)}`; } } });
        if (n) out.push(['wall', `run ${id} has ${n} vertices inside a dome, first at ${at}`]);
      }
      for (const root of [w._campGroup, w._yard?.group]) {
        if (!root) continue;
        if (!root.visible) continue;   // (a camp that would clip a dome is not drawn: HomesteadWorld._snapCamp)
        root.updateMatrixWorld(true);
        for (const child of root.children) {
          if (!child.visible) continue;
          let n = 0, at = '';
          child.traverse(o => { if (!o.isMesh || !o.visible) return; const p = o.geometry?.getAttribute?.('position'); if (!p || o.isInstancedMesh) return; for (let i = 0; i < p.count; i += 3) { V.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (V.y > 0.02 && w.onBuilding(V.x, V.z, -0.03, false, true)) { n++; at ||= `${V.x.toFixed(1)},${V.z.toFixed(1)}`; } } });
          if (n) out.push(['prop', `${child.name || child.type} has ${n} vertices inside a building, first at ${at}`]);
        }
      }
      for (const a of w.wildlife?.animals?.() ?? []) if (w.onBuilding(a.x, a.z, 0, false)) out.push(['animal', `wildlife ${a.sp} inside a building at ${a.x.toFixed(1)},${a.z.toFixed(1)}`]);
      for (const a of w.livestock?.animals?.() ?? []) if (w.onBuilding(a.x, a.z, 0, false) && !/barn|coop|sheep|herd/.test(String(w._built?.get?.(a.homeId)?.placed?.kind ?? ''))) out.push(['animal', `${a.kind} inside a building at ${a.x.toFixed(1)},${a.z.toFixed(1)}`]);
      return out;
    });
    const real = found.filter(([k, d]) => !Object.keys(CLIP_OK).some(f => `${k}|${d}`.includes(f)));
    console.log(`${name}: ${real.length} clip(s)`);
    for (const [k, d] of real.slice(0, 40)) console.log(`  ${k}: ${d}`);
    bad += real.length;
    await page.context().close();
  }
} finally { await browser.close(); srv.kill(); }
process.exit(bad ? 1 : 0);
