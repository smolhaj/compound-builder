/** Heap probe for the building batches: the grown scene (lowrender, nothing uploaded) with the batches on, their baked bytes, then off. flock /tmp/cb.lock node scripts/batchHeap.mjs --dist dist */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dist = opt('--dist', 'dist'), port = Number(opt('--port', 4312));
const query = 'clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1&lowrender&looktier=medium';
setTimeout(() => process.exit(2), 1200000).unref();
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--outDir', dist], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } }); page.setDefaultTimeout(600000);
  await page.goto(`http://localhost:${port}/?${query}`);
  await page.waitForFunction(() => window.__cb?.qa && window.__grown);
  const res = await page.evaluate(async () => {
    const w = window.__cb.world, heap = async () => { let h = Infinity; for (let i = 0; i < 4; i++) { window.gc({ type: 'major', execution: 'sync', flavor: 'last-resort' }); await new Promise(r => setTimeout(r, 150)); h = Math.min(h, performance.memory.usedJSHeapSize / 1048576); } return +h.toFixed(1); };
    w.settleBatches?.(); await new Promise(r => setTimeout(r, 300));
    const root = w.scene ?? w._ws?.scene; let bytes = 0, verts = 0, meshes = 0; const attrs = {};
    window.__cb.world._ws.scene.traverse(o => { if (o.name === 'building_batch') o.traverse(m => { if (!m.isMesh || !m.visible && m.name === 'bldg_batch_warm') return; if (!m.geometry) return; meshes++; for (const [k, a] of Object.entries(m.geometry.attributes)) { if (a.array) { bytes += a.array.byteLength; attrs[k] = (attrs[k] ?? 0) + a.array.byteLength; } } if (m.geometry.index?.array) { bytes += m.geometry.index.array.byteLength; attrs.index = (attrs.index ?? 0) + m.geometry.index.array.byteLength; } verts += m.geometry.getAttribute('position').count; }); });
    const on = await heap();
    w.setBatching(false); await new Promise(r => setTimeout(r, 400)); const off = await heap();
    return { on, off, bakedMB: +(bytes / 1048576).toFixed(1), verts, meshes, attrsMB: Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, +(v / 1048576).toFixed(1)])) };
  });
  console.log(JSON.stringify(res));
} finally { await browser.close(); srv.kill(); }
