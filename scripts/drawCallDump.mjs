// Lists the visible draw calls of the biggest scene groups on the mountain showcase (mac-23): mesh name, parent chain, material, triangles, instanced.
//   node scripts/drawCallDump.mjs [--dist dir] [--groups 18,16] [--port 4330] [--out f.json]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 4330)), out = opt('--out', 'drawcalls.json');
const Q = 'clean&seed=7&region=pnw&lot=hillside&lotcut&relief=9&acres=40&lotseed=8&elev=600&showcase=mountain';
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', opt('--dist', 'dist'), '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => { if (/localhost:\d+/.test(String(d))) ok(); }); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cb.quality', 'medium'); } catch {} });
  const page = await ctx.newPage(); page.setDefaultTimeout(850000);
  await page.goto(`http://localhost:${port}/?${Q}&lowrender`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__cb?.qa?.frames > 2 && window.__showcase, null, { polling: 200 });
  await page.evaluate(() => new Promise(ok => { const f0 = window.__cb.qa.frames; const w = () => (window.__cb.qa.frames >= f0 + 6 ? ok() : setTimeout(w, 30)); w(); }));
  const res = await page.evaluate(() => {
    const scene = window.__cb.ws.scene, vis = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const all = [];
    scene.children.forEach((ch, i) => ch.traverse(o => { if (!(o.isMesh || o.isLine || o.isPoints) || !vis(o) || (o.isInstancedMesh && o.count <= 0)) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; const chain = []; for (let p = o.parent; p && p !== scene; p = p.parent) chain.push(p.name || p.type); const g = o.geometry; all.push({ top: i, name: o.name || o.type, chain: chain.slice(0, 4).join('<'), mat: ms.map(m => m.name || m.type).join('+'), inst: o.isInstancedMesh ? o.count : 0, verts: g.attributes.position?.count ?? 0, cast: o.castShadow, ud: Object.keys(o.userData ?? {}).slice(0, 4).join(',') }); }));
    return { n: all.length, all };
  });
  writeFileSync(out, JSON.stringify(res));
  console.log('calls', res.n);
} finally { await browser.close(); srv.kill(); setTimeout(() => process.exit(0), 200); }
