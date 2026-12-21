// Which programs hidden objects would add (mac-23): after boot, reveals every object hidden by its own `visible = false` (weather, fire, raid layer, building view layers ...),
// compiles, and lists the programs that were new, with the objects that need them. Restores everything.
//   node scripts/hiddenProbe.mjs [--dist dir] [--port 4341] [--out f.json]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 4341)), out = opt('--out', 'hidden.json');
const Q = opt('--q', 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600');
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', opt('--dist', 'dist'), '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => { if (/localhost:\d+/.test(String(d))) ok(); }); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cb.quality', 'medium'); } catch {} });
  const page = await ctx.newPage(); page.setDefaultTimeout(850000);
  await page.goto(`http://localhost:${port}/?${Q}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__cb?.qa?.frames > 8, null, { polling: 200 });
  const res = await page.evaluate(() => {
    const ws = window.__cb.ws, r = ws.renderer, scene = ws.scene;
    const hidden = []; scene.traverse(o => { if (o.visible === false && o !== scene) hidden.push(o); });
    const roots = hidden.filter(o => { for (let p = o.parent; p; p = p.parent) if (p.visible === false) return false; return true; });
    const before = new Set(r.info.programs.map(p => p.cacheKey));
    for (const o of roots) o.visible = true;
    const t0 = performance.now(); ws.compileForFrame(); const ms = performance.now() - t0;
    const fresh = r.info.programs.filter(p => !before.has(p.cacheKey));
    // which root owns each new program: material of any renderable under a root
    const who = {};
    for (const o of roots) o.traverse(m => { if (!(m.isMesh || m.isPoints || m.isLine || m.isSprite)) return; const mat = Array.isArray(m.material) ? m.material[0] : m.material; const pr = r.properties.get(mat)?.currentProgram; if (pr && fresh.includes(pr)) { const path = []; for (let p = o; p && p !== scene; p = p.parent) path.push(p.name || p.type); const k = path.join('<') + ' :: ' + (mat.name || mat.type); who[k] = (who[k] ?? 0) + 1; } });
    for (const o of roots) o.visible = false;
    return { hiddenRoots: roots.length, newPrograms: fresh.length, issueMs: Math.round(ms), who: Object.entries(who).sort((a, b) => b[1] - a[1]).slice(0, 60), rootNames: roots.slice(0, 80).map(o => o.name || o.type) };
  });
  writeFileSync(out, JSON.stringify(res, null, 1));
  console.log('hidden roots', res.hiddenRoots, 'new programs', res.newPrograms, 'issue ms', res.issueMs);
  console.log(res.who.map(w => w.join(' x')).join('\n'));
} finally { await browser.close(); srv.kill(); setTimeout(() => process.exit(0), 200); }
