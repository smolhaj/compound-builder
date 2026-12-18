// Shader program census (mac-23): loads the mountain showcase headless, renders, and groups renderer.info.programs by material family.
//   node scripts/programCensus.mjs [--dist dir] [--tier medium] [--out file.json] [--port 4311] [--q query]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const tier = opt('--tier', 'medium'), port = Number(opt('--port', 4311)), out = opt('--out', 'programs.json');
const Q = opt('--q', 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain');
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', opt('--dist', 'dist'), '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => { if (/localhost:\d+/.test(String(d))) ok(); }); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(([tier]) => { try { localStorage.setItem('cb.quality', tier); } catch {} }, [tier]);
  const page = await ctx.newPage(); page.setDefaultTimeout(850000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?${Q}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
  if (Q.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
  for (let i = 0; i < 3; i++) await page.waitForFunction(f => window.__cb.qa.frames >= f + 1, await page.evaluate(() => window.__cb.qa.frames), { polling: 50 });
  const res = await page.evaluate(() => {
    const cb = window.__cb, r = cb.ws.renderer, scene = cb.ws.scene;
    const progs = r.info.programs ?? [];
    const byProg = new Map();   // program -> {mats:Set labels}
    const famOf = (o) => { let p = o; const names = []; while (p && p !== scene) { names.push(p.name || p.type); p = p.parent; } return names[names.length - 1] || 'root'; };
    scene.traverse(o => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        const pr = r.properties.get(m)?.currentProgram; if (!pr) continue;
        let e = byProg.get(pr); if (!e) byProg.set(pr, e = { fams: {}, mats: new Set(), n: 0 });
        e.n++; e.mats.add(m.name || m.type); const f = famOf(o); e.fams[f] = (e.fams[f] ?? 0) + 1;
      }
    });
    return progs.map(p => { const e = byProg.get(p); return { name: p.name, key: p.cacheKey, users: p.usedTimes, fams: e?.fams ?? null, mats: e ? [...e.mats].slice(0, 6) : null }; });
  });
  const cen = await page.evaluate(() => { const c = window.__cb.census(); const r = window.__cb.ws.renderer; r.info.autoReset = false; r.info.reset(); r.render(window.__cb.ws.scene, window.__cb.ws.camera); const vis = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const byMat = {}, byGroup = [];
    window.__cb.ws.scene.children.forEach((ch, i) => { let n = 0; const names = {}; ch.traverse(o => { if (!(o.isMesh || o.isLine || o.isPoints) || !vis(o) || (o.isInstancedMesh && o.count <= 0)) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { n++; const k = (m.name || m.type) + (o.isInstancedMesh ? ' [inst]' : ''); byMat[k] = (byMat[k] ?? 0) + 1; names[k] = (names[k] ?? 0) + 1; } }); if (n) byGroup.push({ i, name: ch.name || ch.type, kids: ch.children.length, kidNames: ch.children.slice(0, 4).map(k => k.name || k.type).join(','), calls: n, topMats: Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 5).map(e => e.join('x')).join(' ') }); });
    byGroup.sort((a, b) => b.calls - a.calls);
    return { drawCalls: c.drawCalls, triangles: c.triangles, byGroup: byGroup.slice(0, 16), byMat: Object.entries(byMat).sort((a, b) => b[1] - a[1]).slice(0, 40), frameCalls: r.info.render.calls, frameTris: r.info.render.triangles }; });
  console.log('census', JSON.stringify(cen));
  writeFileSync(out.replace(/\.json$/, '-census.json'), JSON.stringify(cen, null, 1));
  writeFileSync(out, JSON.stringify(res, null, 1));
  console.log('programs', res.length, 'unmapped', res.filter(p => !p.fams).length);
} finally { await browser.close(); srv.kill(); setTimeout(() => process.exit(0), 200); }
