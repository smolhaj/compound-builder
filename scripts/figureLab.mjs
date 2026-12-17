// Figure lab: the people of the figure kit, close up and in the world, for before / after comparison. 1280x800, procedural art only.
//   flock /tmp/cb.lock node scripts/figureLab.mjs <outDir> [tag=after] [port=5971] [sets=lineup,walk,work,heads,crowd,world,night,raid]
// Frames: <outDir>/lab-<tag>-<name>.png. Works against the old kit too (no roleWear: personas), for the BEFORE frames.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2] || '/tmp/claude-0/people/lab', tag = process.argv[3] || 'after', port = Number(process.argv[4] || 5971);
const tier = process.argv[6] || 'medium';
const sets = new Set((process.argv[5] || 'lineup,walk,work,heads,crowd,world,night,raid').split(','));
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (m.type() === 'error' || /WebGLProgram|shader/i.test(m.text())) console.error('console:', m.text().slice(0, 1500)); });
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.9&looktier=${tier}`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 600000 });
  await page.evaluate(t => window.__cb.store.getState().setQuality(t), tier);
  // no HUD (everything that is not the canvas or one of its ancestors), no ground cover in the lens, paused, noon
  await page.evaluate(() => {
    const cv = document.querySelector('canvas'); const keep = new Set(); for (let n = cv; n; n = n.parentElement) keep.add(n);
    for (let n = cv; n && n.parentElement; n = n.parentElement) for (const sib of n.parentElement.children) if (!keep.has(sib)) sib.style.display = 'none';
    window.__cb.qa.noCover = true;
    window.__cb.game.getState().setSpeed(0); window.__cb.store.getState().setTimeOfDay(13);
  });
  await page.evaluate(async () => {
    const cb = window.__cb;
    const K = await import('/src/engine/world/people/figureKit.ts');
    let R = null; try { R = await import('/src/engine/world/people/roleWear.ts'); } catch { /* old kit */ }
    const C = await import('/src/engine/world/people/crowdWear.ts');
    const c = cb.world.camp;
    // a spot with no shrub or rock in the lens: clear of cover over the row (x +-2.6) and the camera's side (z -2.2 to +5.8)
    const low = cb.world.lowCover ?? [];
    const clear = (x, z) => !low.some(o => o.x > x - 2.6 - o.r && o.x < x + 2.6 + o.r && o.z > z - 2.2 - o.r && o.z < z + 5.8 + o.r);
    let ox = 0, oz = 0, found = false;
    for (let rad = 4; rad < 16 && !found; rad += 1.5) for (let a = 0; a < 6.283 && !found; a += 0.35) {
      const x = c.x + Math.sin(a) * rad, z = c.z + Math.cos(a) * rad;
      if (clear(x, z) && !cb.world.walkBlocked(x, z, 0.3) && Math.abs(cb.world.groundAt(x + 1.5, z) - cb.world.groundAt(x - 1.5, z)) < 0.05) { ox = x; oz = z; found = true; }
    }
    if (!found) [ox, oz] = cb.world.openSpotNear(c.x, c.z + 6, 3.5);
    const layer = new K.FigureLayer(cb.ws.scene, 80, 'lab');
    const rnd = (s) => { let a = s >>> 0; return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; };
    const roleList = R
      ? [['child', { age: 8 }], ['teen', { age: 15, female: true }], ['adult', { female: true }], ['adult', {}], ['elder', { age: 72 }], ['elder', { age: 70, female: true }],
         ['farmer', {}], ['builder', {}], ['cook', { female: true }], ['medic', { female: true }], ['guard', {}], ['neighbor', {}],
         ['trader', {}], ['scavenger', {}], ['militia', {}], ['tactical', {}]]
      : [['kid'], ['kid'], ['resident'], ['resident'], ['elder'], ['elder'], ['vendor'], ['volunteer'], ['vendor'], ['parent'], ['faculty'], ['resident'], ['parent'], ['resident'], ['lecturer'], ['lecturer']];
    const wearOf = (i, season = 'fall') => { const [r, o] = roleList[i % roleList.length]; return R ? R.wearForRole(1000 + i * 37, r, { season, climate: 'mild', ...o }) : C.pickPersonaWear(rnd(1000 + i * 37), r, { season, team: null }); };
    const scaleOf = (i) => { const r = roleList[i % roleList.length][0]; return (r === 'child' || r === 'kid') ? 0.66 : r === 'teen' ? 0.92 : 1; };
    window.__lab = { layer, K, R, C, ox, oz, wearOf, scaleOf, rnd, ground: cb.world.groundAt, roleList };
  });
  const render = async () => { await page.evaluate(() => window.__cb.qa.renderNow()); await page.evaluate(() => window.__cb.qa.renderNow()); };
  const snap = async (name) => { await render(); await page.screenshot({ path: `${out}/lab-${tag}-${name}.png` }); console.error('shot', name); };
  // place `ids` (indices into the role list) in a row, facing rot; layout then camera pose
  const row = async (name, o) => {
    await page.evaluate((o) => {
      const { layer, K, ox, oz, wearOf, scaleOf, ground } = window.__lab, cb = window.__cb;
      const n = o.ids.length, sp = o.spacing ?? 0.3;
      o.ids.forEach((id, k) => {
        const x = ox + (k - (n - 1) / 2) * sp, z = oz + (k % 2 ? 0.02 : 0);
        layer.setWear(k, wearOf(id, o.season || 'fall'));
        const P = o.pose ? new Function('k', 'K', 't', `return (${o.pose})(k, K, t)`)(k, K, o.t ?? 3.7) : {};
        layer.setPose(k, { x, y: ground(x, z), z, rot: o.rot ?? 0, scale: scaleOf(id), pose: K.FIG_POSE.STAND, phase: 0, amp: 0, ...P });
      });
      layer.commit(n, true);
      if (layer.setTime) layer.setTime(o.t ?? 3.7);
      const w = (n - 1) * sp / 2 + 0.2, dist = o.dist ?? w * 1.9 + 0.5, h = o.h ?? 0.15;
      const ax = o.view ?? 0.3;
      cb.qa.pose = { x: ox + (o.tx ?? 0) + Math.sin(ax) * dist, y: ground(ox, oz) + (o.eye ?? h + 0.11), z: oz + (o.tz ?? 0) + Math.cos(ax) * dist, lx: ox + (o.tx ?? 0), ly: ground(ox, oz) + h, lz: oz + (o.tz ?? 0), fov: o.fov ?? 40 };
    }, o);
    await snap(name);
  };
  if (sets.has('motion')) {
    // Motion strips: N frames over a few seconds of one action at a fixed camera (the clock is scrubbed with layer.setTime, so frames are repeatable).
    // Frames go to <out>/motion-<tag>-<name>-<nn>.png, cropped to the middle of the view; build_sheets.py lays them side by side.
    //   walk / run: the gait phase follows the clock (a stride per 0.95 s walking, 0.65 s running)
    const strip = async (name, o, n, dur, t0 = 2.0) => {
      await row0(o, t0); await render();   // (warm-up: the first frame after a layout change can draw the old one)
      for (let f = 0; f < n; f++) {
        const t = t0 + f * dur / (n - 1);
        await row0(o, t);
        await render();
        await page.screenshot({ path: `${out}/motion-${tag}-${name}-${String(f).padStart(2, '0')}.png`, clip: { x: o.cropX ?? 240, y: 40, width: o.cropW ?? 800, height: 720 } });
      }
      console.error('strip', name);
    };
    const row0 = async (o, t) => {
      await page.evaluate(({ o, t }) => {
        const { layer, K, ox, oz, wearOf, scaleOf, ground } = window.__lab, cb = window.__cb;
        const n = o.ids.length, sp = o.spacing ?? 0.3;
        o.ids.forEach((id, k) => {
          const x = ox + (k - (n - 1) / 2) * sp, z = oz + (k % 2 ? 0.02 : 0);
          const w0 = { ...wearOf(id, 'fall') };
          if (o.hair) { w0.hairStyle = o.hair[k]; w0.longHair = o.hair[k] === 6; w0.hat = -1; w0.headwear = 0; if (o.scarf?.[k]) w0.gear = (w0.gear ?? 0) | 64; }
          layer.setWear(k, w0);
          const P = o.pose ? new Function('k', 'K', 't', `return (${o.pose})(k, K, t)`)(k, K, t) : {};
          layer.setPose(k, { x, y: ground(x, z), z, rot: o.rot ?? 0, scale: scaleOf(id), pose: K.FIG_POSE.STAND, phase: 0, amp: 0, ...P });
        });
        layer.commit(n, true); layer.setTime(t);
        const w = (n - 1) * sp / 2 + 0.2, dist = o.dist ?? w * 1.9 + 0.5, h = o.h ?? 0.15, ax = o.view ?? 0.3;
        cb.qa.pose = { x: ox + Math.sin(ax) * dist, y: ground(ox, oz) + (o.eye ?? h + 0.11), z: oz + Math.cos(ax) * dist, lx: ox, ly: ground(ox, oz) + h, lz: oz, fov: o.fov ?? 40 };
      }, { o, t });
    };
    const only = (process.env.MOTION || 'idle,idle-long,walk,run,blend,chop,hoe,stir,sit').split(',');
    const A = { dist: 0.95, h: 0.2, eye: 0.2, fov: 34, spacing: 0.34 };
    if (only.includes('idle')) await strip('idle', { ...A, ids: [3, 2], rot: 0.35, view: 0 }, 12, 4.0);
    if (only.includes('idle-long')) await strip('idle-long', { ...A, ids: [5, 4], rot: 0.35, view: 0 }, 12, 14.0);
    if (only.includes('idle-far')) await strip('idle-far', { ids: [6, 7, 8, 9, 10, 11], dist: 5.6, h: 0.14, eye: 0.2, fov: 11, spacing: 0.3, rot: 0.3, view: 0, cropX: 160, cropW: 960 }, 12, 6.0);
    if (only.includes('walk')) await strip('walk', { ...A, ids: [2, 3], rot: Math.PI / 2, view: 0, dist: 1.0, pose: '(k,K,t)=>({phase:t*6.6+k*1.3,amp:0.5})' }, 12, 1.1);
    if (only.includes('run')) await strip('run', { ...A, ids: [3, 6], rot: Math.PI / 2, view: 0, dist: 1.0, spacing: 0.4, pose: '(k,K,t)=>({phase:t*9.6+k*1.3,amp:0.85})' }, 12, 0.8);
    // blend: amplitude ramps 0 -> 0.5 -> 0.85 -> 0.5 -> 0 over 4 s (what the layer's easing feeds the shader): idle, walk, run, walk, idle without a pop
    if (only.includes('blend')) await strip('blend', { ...A, ids: [3, 2], rot: Math.PI / 2, view: 0, dist: 0.95, spacing: 0.4, pose: '(k,K,t)=>{const u=t-2;const a=u<0.8?0.5*Math.min(1,u/0.8):u<2?0.5+0.35*Math.min(1,(u-0.8)/0.6):u<2.6?0.85-0.35*Math.min(1,(u-2)/0.6):u<3.4?0.5*(1-Math.min(1,(u-2.6)/0.8)):0;return {phase:t*7.5+k,amp:a}}' }, 12, 4.0);
    // run: a side view at a full run (the arm pump), a back view; talk: two idle people 4 ft apart; sit: a bench row (slow shifts, 40 s); hair: long hair, a ponytail and a bun walking and turning
    if (only.includes('run2')) await strip('run2', { ...A, ids: [3, 2], rot: Math.PI / 2, view: 0, dist: 1.0, spacing: 0.4, pose: '(k,K,t)=>({phase:t*9.6+k*1.3,amp:0.85})' }, 12, 0.7);
    if (only.includes('talk')) await strip('talk', { ...A, ids: [3, 2], rot: 0, view: 0, dist: 1.05, spacing: 0.2, pose: '(k,K,t)=>({rot:k?-Math.PI/2+0.45:Math.PI/2-0.45})' }, 12, 12.0);
    if (only.includes('sit-long')) await strip('sit-long', { ...A, ids: [3, 2, 4], rot: Math.PI / 2 + 0.6, view: 0, dist: 1.0, h: 0.16, eye: 0.18, pose: '(k,K,t)=>({pose:K.FIG_POSE.BENCH})' }, 12, 40.0);
    // look: three idle people 10 ft apart facing the camera; the heads tend to turn toward the nearest neighbor
    if (only.includes('look')) await strip('look', { ...A, ids: [3, 2, 4], rot: 0, view: 0, dist: 1.6, spacing: 0.4, h: 0.22, eye: 0.22, fov: 34, cropX: 40, cropW: 1200 }, 12, 24.0);
    // hair from behind (long hair and a ponytail): idle with glances, and walking away
    if (only.includes('hair-back')) await strip('hair-back', { ...A, ids: [2, 2], hair: [6, 3], scarf: [1, 1], rot: Math.PI, view: 0, dist: 0.62, spacing: 0.2, h: 0.3, eye: 0.3, fov: 30, cropX: 240, cropW: 800 }, 12, 9.0);
    if (only.includes('hair-walk')) await strip('hair-walk', { ...A, ids: [2, 2], hair: [6, 3], scarf: [1, 1], rot: Math.PI - 0.5, view: 0, dist: 0.7, spacing: 0.2, h: 0.3, eye: 0.3, fov: 30, pose: '(k,K,t)=>({phase:t*6.6+k*1.3,amp:0.5})' }, 12, 1.1);
    if (only.includes('hair')) await strip('hair', { ...A, ids: [2, 2, 2], hair: [6, 3, 2], scarf: [0, 1, 1], rot: Math.PI / 2, view: 0, dist: 1.1, spacing: 0.3, h: 0.24, eye: 0.24, pose: '(k,K,t)=>({phase:t*6.6+k*1.3,amp:0.5})' }, 12, 1.1);
    if (only.includes('hair-turn')) await strip('hair-turn', { ...A, ids: [2, 2, 2], hair: [6, 3, 2], scarf: [0, 1, 1], rot: 0.0, view: 0, dist: 0.9, spacing: 0.3, h: 0.24, eye: 0.24, fov: 30 }, 12, 9.0);
    if (only.includes('chop')) await strip('chop', { ...A, ids: [6, 7], rot: Math.PI / 2, view: 0, dist: 1.0, spacing: 0.5, pose: '(k,K,t)=>({pose:K.FIG_POSE.CHOP,tool:K.FIG_TOOL.AXE})' }, 12, 1.8);
    if (only.includes('hoe')) await strip('hoe', { ...A, ids: [6, 7], rot: Math.PI / 2, view: 0, dist: 1.0, spacing: 0.5, pose: '(k,K,t)=>({pose:K.FIG_POSE.HOE,tool:K.FIG_TOOL.HOE})' }, 12, 2.9);
    if (only.includes('stir')) await strip('stir', { ...A, ids: [8, 9], rot: Math.PI / 2, view: 0, dist: 1.0, spacing: 0.5, pose: '(k,K,t)=>({pose:K.FIG_POSE.STIR,tool:K.FIG_TOOL.SPOON})' }, 12, 2.0);
    if (only.includes('sit')) await strip('sit', { ...A, ids: [3, 2, 4], rot: Math.PI / 2 + 0.6, view: 0, dist: 1.0, h: 0.16, eye: 0.18, pose: '(k,K,t)=>({pose:K.FIG_POSE.BENCH})' }, 12, 4.0);
  }
  if (sets.has('bench')) {
    // Crowd frame cost: 80 figures (about half walking) in a yard crowd, every frame re-posed and committed (the CPU path a game frame takes) and drawn.
    // Prints median / mean / p95 ms over 60 frames (software GL: relative numbers only; compare two builds on the same box).
    const r = await page.evaluate(async () => {
      const { layer, K, ox, oz, wearOf, scaleOf, ground, rnd } = window.__lab, cb = window.__cb;
      const rr = rnd(5), n = 80, fig = [];
      for (let k = 0; k < n; k++) { const a = rr() * 6.283, d = 0.6 + rr() * 3.5; fig.push({ k, x: ox + Math.sin(a) * d, z: oz + Math.cos(a) * d, rot: rr() * 6.28, walk: rr() < 0.5, ph: rr() * 6, id: k }); layer.setWear(k, wearOf(k, 'fall')); }
      cb.qa.pose = { x: ox, y: ground(ox, oz) + 0.4, z: oz + 5.5, lx: ox, ly: ground(ox, oz) + 0.1, lz: oz, fov: 45 };
      const ms = [], cpu = [];
      for (let f = 0; f < 50; f++) {
        const t0 = performance.now();
        for (const p of fig) { if (p.walk) { p.x += Math.sin(p.rot) * 0.004; p.z += Math.cos(p.rot) * 0.004; p.ph += 0.1; } layer.setPose(p.k, { x: p.x, y: ground(p.x, p.z), z: p.z, rot: p.rot, scale: scaleOf(p.id), pose: K.FIG_POSE.STAND, phase: p.ph, amp: p.walk ? 0.5 : 0 }); }
        layer.commit(n, true);
        const t1 = performance.now();
        await cb.qa.renderNow(); await cb.qa.renderNow();
        const t2 = performance.now(); if (f >= 10) { ms.push((t2 - t0) / 2); cpu.push(t1 - t0); }
      }
      const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * a.length)];
      return { n, lods: { ...layer.lodCounts }, median: q(ms, 0.5), mean: ms.reduce((a, b) => a + b) / ms.length, p95: q(ms, 0.95), cpuMedian: q(cpu, 0.5) };
    });
    console.log(`BENCH ${tag} ${tier}`, JSON.stringify(r));
  }
  if (sets.has('quick')) {
    await row('q-lineup', { ids: [0, 4, 2, 3, 5, 1], dist: 1.45, spacing: 0.3, h: 0.2, eye: 0.2, view: 0.15 });
    await row('q-heads-a', { ids: [3, 2, 4], dist: 0.62, h: 0.26, eye: 0.26, fov: 34, rot: 0.3, view: 0, spacing: 0.17 });
    await row('q-heads-b', { ids: [5, 0, 10], dist: 0.62, h: 0.26, eye: 0.26, fov: 34, rot: -0.3, view: 0, spacing: 0.17 });
    await row('q-walk', { ids: [2, 3, 6, 7], dist: 1.4, rot: Math.PI / 2, spacing: 0.34, pose: '(k,K)=>({phase:k*0.9,amp:0.55})' });
    await row('q-mid', { ids: [6, 7, 8, 9, 10, 11], dist: 5.6, h: 0.14, eye: 0.2, fov: 11, spacing: 0.3 });
  }
  if (sets.has('joints')) {
    // bent elbows, knees and hands, close: side views of the poses that fold a joint, hands hanging at three-quarter view
    const act = (list) => `(k,K)=>{const P=K.FIG_POSE,T=K.FIG_TOOL;const l=${list};return {pose:l[k][0],tool:l[k][1]}}`;
    await row('j-elbow-a', { ids: [2, 3, 6], dist: 0.75, rot: Math.PI / 2, view: 0, h: 0.2, eye: 0.2, fov: 34, spacing: 0.26, pose: act('[[P.CARRY,0],[P.STIR,T.SPOON],[P.REACH,T.HAMMER]]') });
    await row('j-elbow-b', { ids: [3, 2, 4], dist: 0.75, rot: Math.PI / 2, view: 0, h: 0.2, eye: 0.2, fov: 34, spacing: 0.26, pose: '(k,K)=>({phase:k*1.6+0.4,amp:0.55})' });
    await row('j-knee-a', { ids: [2, 3, 5], dist: 0.95, rot: Math.PI / 2, view: 0, h: 0.1, eye: 0.1, fov: 38, spacing: 0.3, pose: '(k,K)=>({pose:[K.FIG_POSE.BENCH,K.FIG_POSE.KNEEL,K.FIG_POSE.CROSS][k]})' });
    await row('j-knee-b', { ids: [3, 6, 7], dist: 0.8, rot: Math.PI / 2, view: 0, h: 0.1, eye: 0.1, fov: 34, spacing: 0.28, pose: '(k,K)=>({phase:k*1.9+0.8,amp:0.6})' });
    await row('j-hands-a', { ids: [3, 2, 4], dist: 0.4, rot: 0.6, view: 0.1, h: 0.13, eye: 0.14, fov: 30, spacing: 0.15 });
    await row('j-hands-b', { ids: [6, 5, 0], dist: 0.36, rot: -0.5, view: -0.1, h: 0.13, eye: 0.14, fov: 30, spacing: 0.14 });
    await row('j-hands-c', { ids: [3, 2, 4], dist: 0.42, rot: Math.PI / 2, view: 0, h: 0.13, eye: 0.14, fov: 30, spacing: 0.16, pose: '(k,K)=>({phase:k*1.6+0.4,amp:0.55})' });
    // single bent joints and one hand, very close (tx / tz move the target off the figure's axis; the left side is +x)
    await row('j-zoom-hand-side', { ids: [3], dist: 0.17, rot: 0, view: Math.PI / 2, tx: 0.031, h: 0.125, eye: 0.125, fov: 30 });
    await row('j-zoom-hand-front', { ids: [3], dist: 0.17, rot: 0, view: 0.0, tx: 0.031, h: 0.125, eye: 0.125, fov: 30 });
    await row('j-zoom-elbow', { ids: [2], dist: 0.3, rot: Math.PI / 2, view: 0, h: 0.2, eye: 0.2, fov: 26, pose: '(k,K)=>({pose:K.FIG_POSE.CARRY})' });
    await row('j-zoom-knee', { ids: [3], dist: 0.34, rot: Math.PI / 2, view: 0, h: 0.1, eye: 0.1, fov: 26, pose: '(k,K)=>({pose:K.FIG_POSE.BENCH})' });
    await row('j-shoulder-a', { ids: [6, 7, 2], dist: 0.8, rot: 0, view: 0, h: 0.28, eye: 0.3, fov: 38, spacing: 0.3, pose: act('[[P.HANG,0],[P.CHOP,T.AXE],[P.REACH,T.HAMMER]]') });
    await row('j-shoulder-b', { ids: [6, 7, 2], dist: 0.8, rot: Math.PI / 2, view: 0, h: 0.28, eye: 0.3, fov: 38, spacing: 0.3, pose: act('[[P.HANG,0],[P.CHOP,T.AXE],[P.REACH,T.HAMMER]]') });
    await row('j-seat', { ids: [3, 4], dist: 0.7, rot: Math.PI / 2 + 0.5, view: 0, h: 0.1, eye: 0.14, fov: 34, spacing: 0.3, pose: '(k,K)=>({pose:[K.FIG_POSE.BENCH,K.FIG_POSE.CROSS][k]})' });
    await row('j-hip', { ids: [2], dist: 0.5, rot: Math.PI / 2, view: 0, h: 0.15, eye: 0.15, fov: 28, pose: '(k,K)=>({phase:1.9,amp:0.55})' });
    await row('j-hands-mid', { ids: [3, 2, 4, 6, 7], dist: 4, rot: 0.5, view: 0, h: 0.13, eye: 0.16, fov: 12, spacing: 0.22 });
  }
  if (sets.has('grip')) {
    // held tools close up: the fist round an axe, hammer, hoe and a rifle (aimed and at port arms), near and mid range
    const act = (list) => `(k,K)=>{const P=K.FIG_POSE,T=K.FIG_TOOL;const l=${list};return {pose:l[k][0],tool:l[k][1]}}`;
    const tools = '[[P.CHOP,T.AXE],[P.HOE,T.HOE],[P.REACH,T.HAMMER],[P.STIR,T.SPOON]]';
    await row('g-tools-side', { ids: [6, 7, 8, 9], dist: 0.8, rot: Math.PI / 2, view: 0, h: 0.2, eye: 0.2, fov: 34, spacing: 0.3, pose: act(tools) });
    await row('g-tools-front', { ids: [6, 7, 8, 9], dist: 0.8, rot: 0.5, view: 0, h: 0.2, eye: 0.2, fov: 34, spacing: 0.3, pose: act(tools) });
    await row('g-hand-axe', { ids: [6], dist: 0.3, rot: 0.6, view: 0, tx: 0.02, h: 0.2, eye: 0.2, fov: 28, pose: act('[[P.CHOP,T.AXE]]') });
    await row('g-hand-hammer', { ids: [8], dist: 0.3, rot: Math.PI / 2, view: 0, h: 0.2, eye: 0.2, fov: 28, pose: act('[[P.REACH,T.HAMMER]]') });
    await row('g-hang-axe', { ids: [6, 7, 8], dist: 0.5, rot: 0.5, view: 0, h: 0.15, eye: 0.15, fov: 34, spacing: 0.25, pose: '(k,K)=>({pose:K.FIG_POSE.STAND,tool:[K.FIG_TOOL.AXE,K.FIG_TOOL.HAMMER,K.FIG_TOOL.SPOON][k]})' });
    await row('g-rifle-a', { ids: [14, 10, 13], dist: 0.9, rot: 0.5, view: 0, h: 0.2, eye: 0.2, fov: 34, spacing: 0.32, pose: act('[[P.AIM,T.RIFLE],[P.RIFLE,T.RIFLE],[P.AIM,T.RIFLE]]') });
    await row('g-rifle-b', { ids: [14, 10, 13], dist: 0.9, rot: Math.PI / 2, view: 0, h: 0.2, eye: 0.2, fov: 34, spacing: 0.4, pose: act('[[P.AIM,T.RIFLE],[P.RIFLE,T.RIFLE],[P.AIM,T.RIFLE]]') });
    await row('g-mid', { ids: [6, 7, 8, 10, 14, 13], dist: 4.4, rot: 0.5, view: 0, h: 0.16, eye: 0.2, fov: 12, spacing: 0.28, pose: act('[[P.CHOP,T.AXE],[P.HOE,T.HOE],[P.REACH,T.HAMMER],[P.RIFLE,T.RIFLE],[P.AIM,T.RIFLE],[P.DIG,T.SHOVEL]]') });
  }
  if (sets.has('lineup')) {
    await row('lineup-a', { ids: [0, 4, 2, 3, 5, 1], dist: 1.45, spacing: 0.3 });
    await row('lineup-ages', { ids: [0, 1, 0, 4, 5, 4, 2, 3], dist: 1.7, spacing: 0.27 });
    await row('lineup-b', { ids: [6, 7, 8, 9, 10, 11], dist: 1.3 });
    await row('lineup-c', { ids: [12, 13, 14, 15, 2, 3], dist: 1.3 });
    await row('lineup-back', { ids: [0, 1, 2, 3, 4, 5], dist: 1.3, rot: Math.PI });
    await row('lineup-34', { ids: [6, 7, 8, 9, 10, 11], dist: 1.3, rot: 0.7, view: 0.0 });
  }
  if (sets.has('walk')) {
    await row('walk-side', { ids: [2, 3, 6, 7, 10, 11], dist: 1.4, rot: Math.PI / 2, spacing: 0.32, pose: '(k,K)=>({phase:k*0.9,amp:0.55})' });
    await row('walk-side2', { ids: [0, 1, 4, 5, 8, 9], dist: 1.4, rot: Math.PI / 2, spacing: 0.32, pose: '(k,K)=>({phase:k*0.9+2.2,amp:0.55})' });
    await row('walk-front', { ids: [2, 3, 6, 7, 10, 11], dist: 1.4, pose: '(k,K)=>({phase:k*0.9,amp:0.55})' });
    await row('run', { ids: [1, 3, 9, 11], dist: 1.2, rot: Math.PI / 2, spacing: 0.42, pose: '(k,K)=>({phase:k*1.3,amp:0.9})' });
  }
  if (sets.has('work')) {
    const act = (list) => `(k,K)=>{const P=K.FIG_POSE,T=K.FIG_TOOL;const l=${list};return {pose:l[k][0],tool:l[k][1]}}`;
    await row('work-a', { ids: [6, 7, 8, 9, 10, 11], dist: 1.4, rot: 0.5, view: 0, pose: act('[[P.CHOP,T.AXE],[P.HOE,T.HOE],[P.DIG,T.SHOVEL],[P.STIR,T.SPOON],[P.REACH,T.HAMMER],[P.KNEEL,0]]') });
    await row('work-b', { ids: [6, 7, 8, 9, 10, 11], dist: 1.4, rot: 0.5, view: 0, pose: act('[[P.CARRY,T.LOGS],[P.PAIL,T.PAIL],[P.AIM,T.RIFLE],[P.RIFLE,T.RIFLE],[P.COVER,0],[P.CARRYP,0]]') });
    await row('sit', { ids: [2, 3, 4, 5, 0, 1], dist: 1.3, pose: '(k,K)=>({pose:[K.FIG_POSE.BENCH,K.FIG_POSE.LAWN,K.FIG_POSE.CROSS,K.FIG_POSE.BENCH,K.FIG_POSE.CROSS,K.FIG_POSE.LAWN][k]})', rot: 0.4, view: 0 });
    await row('chop-side', { ids: [6, 7], dist: 0.9, rot: Math.PI / 2, spacing: 0.4, pose: '(k,K)=>({pose:[K.FIG_POSE.CHOP,K.FIG_POSE.HOE][k],tool:[K.FIG_TOOL.AXE,K.FIG_TOOL.HOE][k]})' });
  }
  if (sets.has('heads')) {
    for (const [k, id] of [[0, 3], [1, 2], [2, 4], [3, 5], [4, 0], [5, 10]]) {
      await row(`head-${k}`, { ids: [id], dist: 0.4, h: 0.254, eye: 0.254, fov: 28, rot: k % 2 ? -0.45 : 0.4, view: 0 });
    }
  }
  if (sets.has('faces')) {
    // faces at 9 inches: three-quarter and front, light to dark skin, young to old
    for (const [k, id, rot] of [[0, 3, 0.45], [1, 2, -0.4], [2, 4, 0.0], [3, 5, 0.5], [4, 0, -0.5], [5, 10, 0.0], [6, 12, 0.3], [7, 7, -0.3]]) {
      await row(`face-${k}`, { ids: [id], dist: 0.2, h: 0.256, eye: 0.256, fov: 26, rot, view: 0 });
    }
  }
  if (sets.has('hips')) {
    // the hip and the coat: standing, walking (side) and walking (back), eight at a time, 6 to 12 ft
    for (const [nm, ids] of [['a', [0, 1, 2, 3, 4, 5, 6, 7]], ['b', [8, 9, 10, 11, 12, 13, 14, 15]]]) {
      await row(`hips-${nm}-stand`, { ids, dist: 1.05, h: 0.2, eye: 0.2, fov: 28, spacing: 0.16, rot: 0.3, view: 0 });
      await row(`hips-${nm}-walk`, { ids, dist: 1.05, h: 0.2, eye: 0.2, fov: 28, spacing: 0.16, rot: Math.PI / 2, view: 0, pose: '(k,K)=>({phase:k*1.3+0.6,amp:0.55})' });
      await row(`hips-${nm}-back`, { ids, dist: 1.05, h: 0.2, eye: 0.2, fov: 28, spacing: 0.16, rot: Math.PI, view: 0, pose: '(k,K)=>({phase:k*1.3+0.6,amp:0.55})' });
    }
  }
  if (sets.has('crowd')) {
    for (const [nm, dist, pitch, fov] of [['crowd-eye', 1.8, 0.1, 60], ['crowd-mid', 5.5, 0.38, 52], ['crowd-high', 14, 0.9, 45]]) {
      await page.evaluate(([dist, pitch, fov]) => {
        const { layer, K, ox, oz, wearOf, scaleOf, ground, rnd } = window.__lab, cb = window.__cb, r = rnd(77);
        const n = 48;
        for (let k = 0; k < n; k++) {
          const x = ox + (r() - 0.5) * 4.2, z = oz + (r() - 0.5) * 3.6, id = Math.floor(r() * 16);
          layer.setWear(k, wearOf(id, 'summer'));
          const walking = r() < 0.55;
          layer.setPose(k, { x, y: ground(x, z), z, rot: r() * 6.28, scale: scaleOf(id) * (0.96 + r() * 0.08), pose: K.FIG_POSE.STAND, phase: r() * 6, amp: walking ? 0.5 : 0 });
        }
        layer.commit(n, true); if (layer.setTime) layer.setTime(2.2);
        const dy = Math.sin(pitch) * dist;
        cb.qa.pose = { x: ox, y: ground(ox, oz) + 0.12 + dy, z: oz + Math.cos(pitch) * dist, lx: ox, ly: ground(ox, oz) + 0.1, lz: oz, fov };
      }, [dist, pitch, fov]);
      await snap(nm);
    }
  }
  if (sets.has('world')) {
    // the family at camp: aerial and eye level, with the scale figure
    await page.evaluate(() => { window.__lab.layer.commit(0, true); window.__cb.qa.pose = null; });
    const fam = await page.evaluate(() => { const p = window.__cb.world.family.positions(); const c = window.__cb.world.camp; return { p, c: { x: c.x, z: c.z } }; });
    console.error('family', fam.p.length);
    const tgt = fam.p[0] ?? { x: fam.c.x, z: fam.c.z };
    await page.evaluate((t) => { const cb = window.__cb; cb.cam.target.set(t.x, 0.1, t.z); cb.cam.radius = 9; cb.cam.pitch = 0.9; cb.cam.yaw = 0.5; }, tgt);
    await snap('world-aerial');
    await page.evaluate((t) => { const cb = window.__cb; cb.cam.target.set(t.x, 0.12, t.z); cb.cam.radius = 3.2; cb.cam.pitch = 0.45; }, tgt);
    await snap('world-mid');
    await page.evaluate(async (t) => {
      const cb = window.__cb, m = await import('/src/game/HomesteadWorld.ts'), g = cb.world.groundAt;
      const x = t.x + 0.5, z = t.z + 0.9; window.__lab.sf = m.scaleFigure(x, z, g(x, z)); cb.ws.scene.add(window.__lab.sf);
      cb.qa.pose = { x: x + 0.55, y: g(x, z) + 0.17, z: z + 1.0, lx: x, ly: g(x, z) + 0.14, lz: z, fov: 55 };
    }, tgt);
    await snap('world-eye-scale');
    await page.evaluate(() => { window.__cb.qa.pose = null; window.__cb.ws.scene.remove(window.__lab.sf); });
  }
  if (sets.has('night')) {
    await page.evaluate(() => { window.__cb.store.getState().setTimeOfDay(21.5); });
    await row('night-lineup', { ids: [2, 3, 10, 11, 4, 6], dist: 1.3 });
    await page.evaluate(() => { window.__cb.store.getState().setTimeOfDay(13); });
  }
  if (sets.has('raid')) {
    // raid-style close-ups: the cutscene's own poses at close range (rifle, cover, falling)
    await row('raid-close', { ids: [14, 15, 10], dist: 1.0, spacing: 0.34, rot: 0.4, view: 0, h: 0.15, pose: '(k,K)=>({pose:[K.FIG_POSE.AIM,K.FIG_POSE.COVER,K.FIG_POSE.AIM][k],tool:K.FIG_TOOL.RIFLE})' });
    await row('raid-fall', { ids: [13, 14], dist: 1.0, spacing: 0.4, rot: 0.4, view: 0, pose: '(k,K)=>({pose:K.FIG_POSE.FALL,phase:[0.5,0.9][k],tool:0})' });
  }
} finally { await browser.close(); vite.kill(); }
