// Lock it down shots (copy of domeRaidMovie.mjs): --lock open|shut forces the gate open or shut when the crew arrives (sim/lockdown.ts lockdownOptions); frames are taken through the beat
// (every 3rd pump) and sparsely after it. node scripts/lockdownShots.mjs --dome glass --lock open --hour 2.25 --out DIR --port N --lowrender --quality high
// The dome raid movie (copy of invasionMovie.mjs; --dome geodesic|glass|arcology [--tunnel]; scan first with --scan):
// The invasion movie: a night raid whose crew rams (or blows) its way through the wall, fights across the yard and into the house.
// The page's rAF is replaced by a manual pump (1/FPS s of cutscene time per frame), a JPEG per frame, then ffmpeg. Adapted from the day-movie
// script on claude/raid-movie-script (a separate file, so the two never conflict).
//   node scripts/invasionMovie.mjs --day 23 --hour 2.25 --out /tmp/claude-0/invasion/frames --mp4 /tmp/claude-0/invasion/invasion.mp4 [--max N] [--quality high] [--method ram|charge]
//   node scripts/invasionMovie.mjs --scan     lists encounter days whose assault breaks the line (res, deaths, scenes)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5971)), hour0 = Number(opt('--hour', 2.25)), maxF = Number(opt('--max', 100000));
const quality = opt('--quality', null), outDir = resolve(opt('--out', '/tmp/claude-0/movie/night'));
const FPS = Number(opt('--fps', 12));
const scan = args.includes('--scan'), wantDay = Number(opt('--day', 0));
// a frame is drawn only when it is captured (qa.skipDraw), so stretches can be skipped (--from) or time-lapsed (--sparse, outside the --dense windows) cheaply; --lowrender uses the on-demand mode instead (slower per frame)
const lowrender = args.includes('--lowrender'), sparse = Number(opt('--sparse', 3)), fromS = Number(opt('--from', 0));
const dr = (opt('--dense', '') || '').split(',').filter(Boolean).map(x => x.split(':').map(Number));
const afterSecs = Number(opt('--after', 4));
// --heavy tank,rpg,thermite,vbied : force the heavy weapons a crew brings at a sealed dome (sim/dome/heavyFire.ts heavyOptions.force; QA only)
// --bt 9.4:tank,12:rpg : (battle clock of the SEALED dome fight only, not the scouting scenes before it) capture a frame when the battle clock of the dome fight reaches each time (and write the heavy and spoken events to events.json)
const btT = (opt('--bt', '') || '').split(',').filter(Boolean).map(x => { const [t, n] = x.split(':'); return { t: Number(t), n: n || 't' + t, done: false }; });
let lastBt = null, battleDump = false, lastLk = null, afterBeat = 0, seenBeat = false;
const every = Number(opt('--every', 18)), lockForce = opt('--lock', null), after = Number(opt('--afterframes', 200));
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite exited ' + c))); });
const browser = await chromium.launch();
const log = [];
try {
  const page = await browser.newPage({ viewport: { width: Number(opt('--w', 960)), height: Number(opt('--h', 540)) }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.__manual = false; window.__q = []; window.__fakeNow = 0;
    window.requestAnimationFrame = cb => { if (!window.__manual) return real(cb); window.__q.push(cb); return window.__q.length; };
    window.__pump = ms => { window.__fakeNow += ms; const q = window.__q; window.__q = []; for (const cb of q) cb(window.__fakeNow); };
  });
  await page.goto(`http://localhost:${port}/?seed=7${lowrender ? `&lowrender=1&looktier=${quality || 'high'}` : ''}`);
  await page.waitForFunction(() => window.__cb, null, { timeout: 180000 });
  if (lowrender) await page.evaluate(() => { window.__cb.qa.weather = true; });
  if (quality) await page.evaluate(q => window.__cb.store.getState().setQuality(q), quality);
  await page.evaluate(async () => { window.__breach = (await import('/src/sim/breach.ts')).breachOptions; });
  if (opt('--heavy', null)) await page.evaluate(async w => { (await import('/src/sim/dome/heavyFire.ts')).heavyOptions.force = w.split(','); }, opt('--heavy', null));
  if (lockForce) await page.evaluate(async f => { (await import('/src/sim/lockdown.ts')).lockdownOptions.force = f; }, lockForce);
  if (opt('--method', null)) await page.evaluate(async m => { (await import('/src/sim/breach.ts')).breachOptions.force = m; }, opt('--method', null));
  console.log('quality', await page.evaluate(() => window.__cb.store.getState().quality));
  const frames = async (k) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  const info = await page.evaluate(async ([hour0, scan, wantDay, domeTier, tunnel]) => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    const { planSiege } = await import('/src/sim/siege.ts');
    const kinds = { geodesic: 'dome_geodesic', glass: 'dome_glass', arcology: 'dome_arcology' };
    G.setState(s => ({ game: { ...s.game, money: 500_000_000 } }));
    const dk = kinds[domeTier];
    // the dome first, over open ground near the camp; the family's things inside it (as scripts/domeShots.mjs)
    const dsp = cb.tool.findSpot(dk, c.x, c.z, 0, 30);
    G.getState().plan(dk, dsp[0], dsp[1], 0);
    const R = { geodesic: 1.25, glass: 3.75, arcology: 9 }[domeTier];
    const put = (k, dx, dz) => { const q = cb.tool.findSpot(k, dsp[0] + dx, dsp[1] + dz, 0, 0.5); if (q) G.getState().plan(k, q[0], q[1], 0); return q; };
    const sp = put('timber_cabin', -R * 0.2, -R * 0.1) ?? dsp;
    if (domeTier !== 'geodesic') for (const [k, dx, dz] of [['workshop', -R * 0.5, R * 0.3], ['chicken_coop', R * 0.45, -R * 0.35]]) put(k, dx, dz);
    if (tunnel) {
      // a family tunnel out through the first airlock (the one at the front, +z): the corridor is laid through it (sim/dome/crossing.ts)
      const at = R * 1.0;
      G.getState().planRun('underground_passage', [[dsp[0], dsp[1] + at - 0.4], [dsp[0], dsp[1] + at + 4]], [], 0);
    }
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; });
    const g = structuredClone(G.getState().game);
    const SUB = 0.25 / 24;
    const day = Math.floor(g.disaster.hitAt + 20);
    g.clock.t = Math.round((day - 0.25 + hour0 / 24) / SUB) * SUB; g.clock.ticks = Math.round(g.clock.t / SUB); g.clock.speed = 0;
    g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
    g.stock.canned = 20; g.stock.meds = 3; g.stock.sandbags = 3; g.stock.dog = 1; g.armory.ammo['556'] = 2000;
    for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
    let ed = 0;
    const { stageRaid } = await import('/src/sim/raidCutscene.ts');
    const mk = d => ({ id: 'e9', kind: 'gang', day: d, title: 'An armed crew', dossier: ["10 of them, organized, rifles. They've been working the farms east of town.", 'They know what they want, and they think you have it.'], size: 10, armed: true, strength: 120, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'parley', 'defend', 'trade'], temper: 'hard' });
    const cands = [];
    if (wantDay) ed = wantDay;
    for (let d = 1; d < (scan ? 90 : 400) && !ed; d++) {
      const t = structuredClone(g); t.gate.pending = mk(d);
      const st = stageRaid(t, 'defend');
      const last = st.battles[st.battles.length - 1];
      const br = last.events.find(e => e.kind === 'breach');
      const res = last.events.find(e => e.kind === 'end')?.result;
      const deaths = last.events.filter(e => e.kind === 'death').length;
      const hw = br ? last.events.filter(e => (e.kind === 'wound' || e.kind === 'death') && e.t >= br.t - 2 && e.unit.startsWith('h_') && !e.stopped).length : 0;
      if (scan) { if (br) cands.push({ d, res, dur: last.duration, deaths, hw, scenes: st.plan.scenes.length, br: br.t }); continue; }
      if (wantDay) { if (d === wantDay) ed = d; continue; }
    }
    if (scan) return { cands };
    g.gate.pending = mk(ed);
    G.getState().load(g);
    return { day: ed };
  }, [hour0, scan, wantDay, opt('--dome', 'glass'), args.includes('--tunnel')]);
  console.log(JSON.stringify(info), new Date().toISOString());
  if (scan) { await browser.close(); vite.kill(); process.exit(0); }
  await frames(10); console.log('frames ok', new Date().toISOString());
  await page.waitForTimeout(3500);
  console.log('click defend');
  await page.getByRole('button', { name: /^Defend/ }).click();
  await page.getByRole('button', { name: 'Watch', exact: true }).click();
  await frames(3);
  const q0 = await page.evaluate(() => window.__cb.store.getState().quality);
  await page.evaluate(() => { window.__manual = true; });
  await frames(0).catch(() => {});
  if (args.includes('--norig')) await page.evaluate(() => window.__cb.world.endGateRig());
  // wait for the in-flight real rAF callback to re-queue itself
  await page.waitForFunction(() => window.__q.length > 0, null, { polling: 100 });
  await page.evaluate(() => { window.__fakeNow = performance.now(); window.__pump(16); window.__pump(16); });
  const plan = await page.evaluate(() => window.__cb.game.getState().cutscene.plan.scenes.map(sc => sc.kind));
  console.log('plan', JSON.stringify(await page.evaluate(() => window.__cb.game.getState().cutscene.plan.scenes.map(sc => [sc.kind, sc.gap, sc.lead, sc.fight, sc.tail])))); console.log('scenes', plan.join(','), 'totalReal', await page.evaluate(() => window.__cb.game.getState().cutscene.plan.totalReal));
  let n = 0, p = 0, lastCap = -1, tAfter = 0, offerHold = 0;
  const t0 = Date.now();
  const caps = [], tl = [];   // { file, pumps }: how many pumps (1/FPS s each) the frame stands for
  while (n < maxF) {
    // dense windows are captured every pump; the rest every `sparse`-th (a time-lapse); before --from nothing is drawn at all
    const secs = p / FPS;
    const dense = dr.length > 0 && dr.some(([a, b]) => secs >= a && secs < b);
    let btName = null;
    for (const T of btT) if (!T.done && lastBt != null && lastBt + 0.5 / FPS >= T.t) { T.done = true; btName = T.n; }
    let grab;
    if (lastLk && lastLk.beatT >= 0) { seenBeat = true; grab = p % 3 === 0; }
    else if (dr.length && lastLk) grab = dr.some(([a, b]) => secs >= a && secs < b) && p % every === 0;
    else if (seenBeat || (lastLk && lastLk.beatT < 0 && lastLk.closed >= 1)) { afterBeat++; grab = afterBeat < after && afterBeat % every === 1; }
    else grab = p % 24 === 0;
    const st = await page.evaluate(async ([q0, FPS, grab, lowrender, qq, onlySealed]) => {
      const cb = window.__cb, gs = cb.game.getState();
      cb.qa.skipDraw = !grab;   // (normal drawing, but a frame nobody captures is not drawn: skipping ahead and time-lapse cost almost nothing)
      const drawn = lowrender && grab ? cb.qa.renderFull(qq) : null;
      window.__pump(1000 / FPS);
      if (drawn) await drawn;
      const w = cb.store.getState(); if (w.quality !== q0) w.setQuality(q0); w.setPerfNotice(null);
      const c = gs.cutscene;
      const b = cb.battle;
      const note = window.__breach?.note;
      const lkp = window.__cb.player.lastLock; const lk = lkp ? { beatT: lkp.beatT, closed: +lkp.closed.toFixed(3), phase: lkp.phase, latched: lkp.latched, line: lkp.line?.text ?? null } : null;
      return { lk, gc: +(window.__cb.world.gateClosed ?? -1).toFixed(3), note, phase: c?.phase, offer: c?.offer ?? null, bt: b?.playing && (!onlySealed || b.battle?.sealed) ? +b.time.toFixed(2) : null, ev: b?.playing ? b.battle.events.filter(e => ['ram', 'charge', 'gap', 'breach', 'end', 'down'].includes(e.kind)).map(e => e.kind + '@' + e.t) : null };
    }, [q0, FPS, grab, lowrender, quality || 'high', btT.length > 0]);
    p++;
    lastBt = st.bt; lastLk = st.lk;
    if (st.bt != null && !battleDump && btT.length) { const ok = await page.evaluate(() => { const b = window.__cb.battle; return b.battle?.sealed ? b.battle.events.filter(e => e.kind === 'heavy' || e.kind === 'say').map(e => ({ t: e.t, k: e.kind, w: e.weapon, who: e.who ?? e.unit, ctx: e.ctx, text: e.text })) : null; }); if (ok) { battleDump = true; writeFileSync(`${outDir}/events.json`, JSON.stringify(ok, null, 1)); console.log('sealed fight events', ok.filter(e => e.k === 'heavy').map(e => e.w + '@' + e.t).join(' ')); } }
    if (st.bt != null && Math.round(st.bt * 10) % 50 === 0) tl.push(`p${p} t${(p / FPS).toFixed(1)} bt${st.bt}`);
    if (st.ev && st.bt < 0.5 && st.note) console.log('breach note:', st.note);
    if (st.ev && st.bt < 0.5 && tl.evAt !== st.ev.join()) { tl.evAt = st.ev.join(); console.log('events', st.ev.join(' ')); }
    if (grab) {
      const meta = await page.evaluate(async () => {
        const { useCutsceneView } = await import('/src/store/cutsceneStore.ts');
        const v = useCutsceneView.getState().view, a = window.__cb.player.audit(), b = window.__cb.battle;
        const { obstaclesOf } = await import('/src/game/battle/cameraObstacles.ts'), { domesOf } = await import('/src/sim/dome/standing.ts'), gg = window.__cb.game.getState().game, e0 = a?.eye;
        const near = e0 ? obstaclesOf(gg).map(b => ({ id: b.id ?? b.kind, kind: b.kind, h: +b.h.toFixed(2), d: +Math.hypot(Math.max(b.x0 - e0.x, 0, e0.x - b.x1), Math.max(b.z0 - e0.z, 0, e0.z - b.z1)).toFixed(2) })).sort((x, y) => x.d - y.d).slice(0, 3) : null;
        let ray = null;
        try {
          const T = await import('/node_modules/three/build/three.module.js'), a2 = window.__cb.player.audit();
          if (a2) {
            const sc = window.__cb.world._ws.scene, o = new T.Vector3(a2.eye.x, a2.eye.y, a2.eye.z), d = new T.Vector3(a2.look.x - a2.eye.x, a2.look.y - a2.eye.y, a2.look.z - a2.eye.z).normalize();
            const hits = new T.Raycaster(o, d, 0.001, 6).intersectObjects((() => { const m = []; sc.traverse(x => { if (x.isMesh && x.visible) m.push(x); }); return m; })(), false).slice(0, 3);
            ray = hits.map(h => ({ d: +h.distance.toFixed(2), name: h.object.name, mat: h.object.material?.name, up: (() => { let n = h.object, c = []; while (n && c.length < 4) { c.push(n.name || n.type); n = n.parent; } return c.join('<'); })() }));
          }
        } catch (e) { ray = String(e); }
        const leaves = window.__cb.world.gateLeaves ? window.__cb.world.gateLeaves().filter(l => l.gate.startsWith('door:port')).map(l => [l.gate.slice(10, 22), l.kind, ...l.world.map(v => +v.toFixed(2))]) : null;
        return { leaves, ray, domes: domesOf(gg).map(d => ({ x: +d.x.toFixed(1), z: +d.z.toFixed(1), r: d.r, rot: d.structure.rot, airlocks: d.airlocks.map(l => ({ a: +l.angle.toFixed(2), role: l.role, w: l.w })) })), nb: near, ctl: obstaclesOf(gg).filter(b => b.id === 'dome_control').map(b => [b.x0, b.z0, b.x1, b.z1].map(v => +v.toFixed(1))), label: v?.sceneLabel, scene: v?.scene, seg: v?.seg, hour: v?.hour, inside: a?.inside, near: a?.nearest, cover: a?.cover, wall: a?.wall, eye: a?.eye, look: a?.look, kind: a?.kind, fb: a?.fallbacks, bt: b?.playing && b.battle?.sealed ? +b.time.toFixed(2) : null };
      });
      // let React flush the overlay
      await page.evaluate(() => new Promise(r => setTimeout(r, 30)));
      if (!globalThis.__cdp) globalThis.__cdp = await page.context().newCDPSession(page);
      const shot = await globalThis.__cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
      const file = btName ? `${String(n).padStart(2, '0')}-${btName}-bt${st.bt}.jpg` : `f${String(n).padStart(4, '0')}${st.lk ? `-${st.lk.phase}-c${Math.round(st.lk.closed * 100)}` : ''}.jpg`;
      writeFileSync(`${outDir}/${file}`, Buffer.from(shot.data, 'base64'));
      if (caps.length) caps[caps.length - 1].pumps = p - 1 - lastCap;
      caps.push({ file, pumps: 1 }); lastCap = p - 1;
      log.push({ n, p, t: +(secs).toFixed(2), lk: st.lk, gc: st.gc, phase: st.phase, offer: st.offer, ...meta });
      n++;
      if (n % 50 === 0) console.log(`frame ${n} (${(p / FPS).toFixed(1)}s) ${((Date.now() - t0) / n / 1000).toFixed(2)} s/frame phase=${st.phase} scene=${meta.label} seg=${meta.seg}`);
    }
    if (st.offer != null) { offerHold++; if (offerHold >= 3 * FPS) { await page.evaluate(() => window.__cb.game.getState().midStance(null)); offerHold = 0; } }
    else offerHold = 0;
    if (st.phase === 'aftermath') { tAfter++; if (tAfter >= afterSecs * FPS) break; }
    else if (st.phase !== 'playing' && st.phase !== 'prompt') { console.log('phase', st.phase); if (++tAfter > 2 * FPS) break; }
  }
  if (!caps.length) { console.log('no frames captured'); process.exit(0); }
  if (caps.length) caps[caps.length - 1].pumps = Math.max(1, p - lastCap);
  writeFileSync(`${outDir}/log.json`, JSON.stringify(log));
  writeFileSync(`${outDir}/timeline.txt`, tl.join('\n'));
  // each captured frame is held for the pumps it stands for (a time-lapse stretch shows fewer, longer frames): an ffconcat list
  writeFileSync(`${outDir}/frames.txt`, caps.map(c => `file '${c.file}'\nduration ${(c.pumps / FPS).toFixed(4)}`).join('\n') + `\nfile '${caps[caps.length - 1].file}'\n`);
  const mp4 = opt('--mp4', null);
  if (mp4) {
    // 24 fps H.264, crf 30, faststart
    await new Promise((ok, fail) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${outDir}/frames.txt`, '-r', '24', '-vf', 'fps=24', '-c:v', 'libx264', '-crf', '30', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'inherit' }).on('exit', c => (c === 0 ? ok() : fail(new Error('ffmpeg ' + c)))));
    console.log('wrote', mp4);
  }
  console.log('done frames', n, 'secs', (p / FPS).toFixed(1), 'wall min', ((Date.now() - t0) / 60000).toFixed(1));
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
