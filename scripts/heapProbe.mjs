// Heap breakdown probe: loads a perfBudget scene, forces GC, takes a V8 heap snapshot over CDP and prints self size by node type / constructor,
// plus the three.js resource counts (geometries, textures, materials) and texture bytes by size.
//   node scripts/heapProbe.mjs --scene mountain --tier low [--port 4196] [--top 25]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const scene = opt('--scene', 'mountain'), tier = opt('--tier', 'low'), port = Number(opt('--port', 4196)), topN = Number(opt('--top', 25));
const budget = JSON.parse(readFileSync(new URL('./perfBudget.json', import.meta.url), 'utf8'));
const sc = budget.scenes[scene];
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', ...(opt('--dist', '') ? ['--outDir', opt('--dist', '')] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => { srv.stdout.on('data', d => /localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, '')) && ok()); srv.on('exit', c => no(new Error('preview exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } }); const page = await ctx.newPage(); page.setDefaultTimeout(300000);
  await page.goto(`http://localhost:${port}/?${sc.query}&lowrender&looktier=${tier}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__cb?.qa?.frames > 2, null, { polling: 100 });
  if (sc.query.includes('showcase=')) await page.waitForFunction(() => window.__showcase, null, { polling: 200 });
  await page.evaluate(() => new Promise(ok => { const f0 = window.__cb.qa.frames; const w = () => (window.__cb.qa.frames >= f0 + 8 ? ok() : setTimeout(w, 30)); w(); }));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
  const heapMB = await page.evaluate(() => performance.memory.usedJSHeapSize / 1048576);
  // three resource tally from the scene graph
  const tally = await page.evaluate(() => {
    const cb = window.__cb; const scn = cb.ws?.scene ?? cb.scene; if (!scn) return null;
    const geos = new Set(), mats = new Set(), texs = new Set(); let meshes = 0, geoBytes = 0, plainArr = 0;
    scn.traverse(o => { if (o.isMesh || o.isLine || o.isPoints) { meshes++; geos.add(o.geometry); for (const m of [].concat(o.material)) { mats.add(m); for (const k in m) { const v = m[k]; if (v && v.isTexture) texs.add(v); } } } });
    for (const g of geos) { for (const k in g.attributes) { const a = g.attributes[k]; geoBytes += (a.array?.byteLength ?? 0); } if (g.index) geoBytes += g.index.array.byteLength; }
    const ts = {}; let texBytes = 0;
    for (const t of texs) { const im = t.image; const w = im?.width ?? im?.data?.width ?? 0, h = im?.height ?? 0; const b = w * h * 4 * (t.generateMipmaps ? 1.33 : 1); texBytes += b; const key = `${w}x${h}`; ts[key] = (ts[key] ?? 0) + 1; }
    return { meshes, geometries: geos.size, materials: mats.size, textures: texs.size, geoMB: geoBytes / 1048576, texMB: texBytes / 1048576, texSizes: ts };
  });
  const geoTop = await page.evaluate(() => {
    const scn = window.__cb.ws.scene; const rows = []; const seen = new Set(); const hashes = new Map();
    const path = o => { const a = []; for (let p = o; p && p.parent; p = p.parent) a.push(p.name || p.type); a.reverse(); return a.length > 3 ? a[0] + '/…/' + a.slice(-2).join('/') : a.join('/'); };
    scn.traverse(o => { if (!o.geometry || seen.has(o.geometry)) return; seen.add(o.geometry); const g = o.geometry; let b = 0; const at = {}; for (const k in g.attributes) { const a = g.attributes[k]; const n = a.array?.byteLength ?? 0; b += n; at[k] = (n / 1024) | 0; } if (g.index) { b += g.index.array.byteLength; at.index = (g.index.array.byteLength / 1024) | 0; }
      const pos = g.attributes.position?.array; let h = ''; if (pos) { let x = 0; for (let i = 0; i < pos.length; i += 7) x = (x * 31 + Math.round(pos[i] * 1000)) | 0; h = pos.length + ':' + x; }
      rows.push({ path: path(o), inst: !!o.isInstancedMesh, kb: (b / 1024) | 0, at, h }); if (h) hashes.set(h, (hashes.get(h) ?? 0) + 1); });
    rows.sort((a, b) => b.kb - a.kb);
    const dupKB = rows.reduce((s, r) => s + (hashes.get(r.h) > 1 ? r.kb * (1 - 1 / hashes.get(r.h)) : 0), 0);
    const byTop = {}; for (const r of rows) { const k = r.path.split('/')[0]; byTop[k] = (byTop[k] ?? 0) + r.kb; }
    const byAttr = {}; for (const r of rows) for (const k in r.at) byAttr[k] = (byAttr[k] ?? 0) + r.at[k];
    return { rows: rows.slice(0, 25), dupKB, byTop, byAttr, nGeo: rows.length };
  });
  console.log('geometry by top-level group (KB):', Object.entries(geoTop.byTop).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('geometry by attribute (KB):', JSON.stringify(geoTop.byAttr));
  console.log('geometry content-duplicate KB (same position hash, different object):', Math.round(geoTop.dupKB));
  for (const r of geoTop.rows) console.log(`  ${String(r.kb).padStart(6)}KB ${r.inst ? 'I' : ' '} ${r.path} ${JSON.stringify(r.at)}`);
  const batchMB = await page.evaluate(() => (window.__cb.world.batchStats?.().cpuBytes ?? 0) / 1048576);   // (perfBudget.mjs takes these off its reading)
  console.log(`${scene}/${tier}: usedJSHeap ${heapMB.toFixed(1)} MB, of it baked batch arrays ${batchMB.toFixed(1)} MB (box load ${(await import('node:os')).loadavg()[0].toFixed(1)})`); console.log('three:', JSON.stringify(tally));
  // snapshot
  let chunks = []; cdp.on('HeapProfiler.addHeapSnapshotChunk', e => chunks.push(e.chunk));
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false });
  const snap = JSON.parse(chunks.join('')); chunks = null;
  const { node_fields: nf, node_types: nt } = snap.snapshot.meta; const N = nf.length; const ni = nf.indexOf('name'), ti = nf.indexOf('type'), si = nf.indexOf('self_size');
  const types = nt[0], nodes = snap.nodes, strings = snap.strings;
  const byType = {}, byCtor = {};
  for (let i = 0; i < nodes.length; i += N) { const t = types[nodes[i + ti]], s = nodes[i + si]; byType[t] = (byType[t] ?? 0) + s; if (t === 'object' || t === 'closure') { const k = t + ':' + strings[nodes[i + ni]]; const e = (byCtor[k] ??= { n: 0, s: 0 }); e.n++; e.s += s; } else if (t === 'string' || t === 'concatenated string') { const e = (byCtor['string'] ??= { n: 0, s: 0 }); e.n++; e.s += s; } else if (t === 'native') { const e = (byCtor['native:' + strings[nodes[i + ni]]] ??= { n: 0, s: 0 }); e.n++; e.s += s; } else if (t === 'array') { const e = (byCtor['array:' + strings[nodes[i + ni]]] ??= { n: 0, s: 0 }); e.n++; e.s += s; } }
  if (args.includes('--strings')) {
    const g = {}; for (let i = 0; i < nodes.length; i += N) { const t = types[nodes[i + ti]]; if (t !== 'string') continue; const v = strings[nodes[i + ni]].slice(0, 60).replace(/[0-9]+/g, '#'); const e = (g[v] ??= { n: 0, s: 0 }); e.n++; e.s += nodes[i + si]; }
    console.log('top string shapes:'); for (const [k, v] of Object.entries(g).sort((a, b) => b[1].s - a[1].s).slice(0, 20)) console.log(`  ${(v.s / 1024).toFixed(0).padStart(6)}KB ${String(v.n).padStart(7)}  ${JSON.stringify(k)}`);
  }
  console.log('by type MB:', Object.entries(byType).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} ${(v / 1048576).toFixed(1)}`).join(', '));
  console.log('top constructors (self MB, count):'); for (const [k, v] of Object.entries(byCtor).sort((a, b) => b[1].s - a[1].s).slice(0, topN)) console.log(`  ${(v.s / 1048576).toFixed(2).padStart(7)}  ${String(v.n).padStart(8)}  ${k}`);
  // who holds the big buffers: the shortest retaining path from the roots to every ArrayBuffer backing store (or plain array) over --big KB (default 150)
  {
    const minB = Number(opt('--big', 150)) * 1024, ef = snap.snapshot.meta.edge_fields, et = snap.snapshot.meta.edge_types[0], E = ef.length, edges = snap.edges, eti = ef.indexOf('type'), eni = ef.indexOf('name_or_index'), eto = ef.indexOf('to_node'), eci = nf.indexOf('edge_count');
    const count = nodes.length / N, first = new Uint32Array(count + 1); for (let i = 0, a = 0; i < count; i++) { first[i] = a; a += nodes[i * N + eci]; first[i + 1] = a; }
    const parent = new Int32Array(count).fill(-1), via = new Int32Array(count), queue = new Uint32Array(count); let head = 0, tail = 1; parent[0] = 0;
    while (head < tail) { const n = queue[head++]; for (let e = first[n]; e < first[n + 1]; e++) { const t = edges[e * E + eti]; if (et[t] === 'weak') continue; const to = edges[e * E + eto] / N; if (parent[to] < 0) { parent[to] = n; via[to] = e; queue[tail++] = to; } } }
    const nameOf = n => { const e = via[n], t = et[edges[e * E + eti]], v = edges[e * E + eni]; return t === 'element' || t === 'hidden' ? '#' : strings[v]; };
    const rows = [];
    for (let n = 0; n < count; n++) { const s = nodes[n * N + si], t = types[nodes[n * N + ti]]; if (s < minB || t === 'code' || t === 'string') continue; const path = []; for (let p = n; p !== 0 && path.length < 60 && parent[p] >= 0; p = parent[p]) path.push(nameOf(p)); rows.push({ s, t, path: path.reverse().filter(k => k !== 'elements' && k !== 'backing_store' && k !== 'buffer').slice(-14).join('.'), nm: strings[nodes[n * N + ni]].slice(0, 30) }); }
    const g = {}; for (const r of rows) { const k = r.nm + ' ' + r.path; (g[k] ??= { n: 0, s: 0 }).n++; g[k].s += r.s; }
    // --ctor a,b: who holds the many small objects of these constructors (their retaining paths, grouped; numbers of elements read '#')
    for (const c of opt('--ctor', '') ? opt('--ctor', '').split(',') : []) {
      const by = {}; for (let n = 0; n < count; n++) { if (types[nodes[n * N + ti]] !== 'object' || strings[nodes[n * N + ni]] !== c) continue; const path = []; for (let p = n; p !== 0 && path.length < 60 && parent[p] >= 0; p = parent[p]) path.push(nameOf(p)); const k = path.reverse().filter(q => q !== 'elements').map(q => (/^\d+$/.test(q) ? '#' : q)).slice(-12).join('.'); (by[k] ??= { n: 0, s: 0 }).n++; by[k].s += nodes[n * N + si]; }
      console.log(`holders of ${c}:`); for (const [k, v] of Object.entries(by).sort((x, y) => y[1].n - x[1].n).slice(0, 14)) console.log(`  ${String(v.n).padStart(7)}  ${(v.s / 1048576).toFixed(2)} MB  ${k.slice(0, 260)}`);
    }
    console.log(`big buffers (over ${minB / 1024} KB each): ${(rows.reduce((a, r) => a + r.s, 0) / 1048576).toFixed(1)} MB`);
    for (const [k, v] of Object.entries(g).sort((a, b) => b[1].s - a[1].s).slice(0, Number(opt('--bigtop', 60)))) console.log(`  ${(v.s / 1048576).toFixed(2).padStart(7)}  x${v.n}  ${k.slice(0, 260)}`);
  }
} finally { await browser.close(); srv.kill(); }
