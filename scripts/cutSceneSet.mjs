// Scene-set capture for the raid cutscene (QA of the quiet scenes: burial, cleanup, vigil, hostage, white flag, parley, day and night).
// Same deterministic pump as raidMovie.mjs, but the encounter day is found by what the staged raid contains, and a frame is saved every --every pumps
// (default one a second). Each frame's overlay text (caption, scene label, hour, camera shot kind, audit) goes to log.json, so a frame can be read with its caption.
//   flock /tmp/cb.lock node scripts/cutSceneSet.mjs --find burial|hostage|flag|ram|inhouse|door|probe|fires|any --stance defend|flag_pay|flag_pass|flag_bluff|flag_shoot|parley --hour 11 --out /tmp/claude-0/cutscenes/x [--every 12] [--fps 12] [--w 1280 --h 800] [--size 10] [--temper hard] [--day N] [--from S] [--early S: also a frame every 3 s of the first S seconds] [--max N] [--after 8] [--scan: name the objects in the lens in log.json]
//   prompt.jpg is the gate card with the crew at the road behind it (--prompt-only stops there)
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 6217)), hour0 = Number(opt('--hour', 11)), maxF = Number(opt('--max', 100000));
const outDir = resolve(opt('--out', '/tmp/claude-0/cutscenes/x'));
const FPS = Number(opt('--fps', 12)), every = Number(opt('--every', 12)), fromS = Number(opt('--from', 0));
const find = opt('--find', 'any'), stance = opt('--stance', 'defend'), wantDay = Number(opt('--day', 0));
const size = Number(opt('--size', 10)), temper = opt('--temper', 'hard'), kind = opt('--kind', 'gang');
const scanReg = opt('--scan-region', null)?.split(',').map(Number) ?? null;   // --scan-region x0,y0,x1,y1 (NDC): scan that part of the lens out to 14 units, sprites left out
const rayAt = opt('--ray', null)?.split(',').map(Number) ?? null;   // --ray ndcX,ndcY: name every surface the ray through that point of the lens meets (transparent ones too), in log.json
const hideIdx = opt('--hide-fx', null)?.split(',').map(Number) ?? null;   // --hide-fx 3,4: hide those children (by index) of the battle-fx group; --fxdump lists the indexes
const hideRe = opt('--hide', null);   // --hide REGEX: objects whose name matches are hidden for the whole run (find what a stray shape in the lens is by taking it away)
const evalFile = opt('--out', '').endsWith('/road') ? '/tmp/claude-0/raidblank194/road.eval.js' : opt('--eval-file', null), evalExpr = evalFile ? readFileSync(evalFile, 'utf8') : opt('--eval', null);   // --eval 'JS' (or --eval-file FILE; a promise is waited for): an expression evaluated in the page for every saved frame (window.__cb in scope), its value goes to log.json as `ev`
const fxDump = args.includes('--fxdump');   // --fxdump: list what the battle-fx group holds (not sprites or points) in log.json: type, name, material colour and opacity, world position
const scanOn = args.includes('--scan');   // --scan: add the nearest lens-overlapping objects (qa.lensScan) to each frame's log entry
const seekScene = opt('--scene', null), seekT = opt('--seek', null), seekEv = opt('--seek-ev', null);   // --scene N (scene index) --seek S (battle seconds; -1 = from the lead-in) | --seek-ev kind[:stage][:lead] (first such event, `lead` seconds before it, default 3): jump there instead of pumping from t=0 (CutscenePlayer.qaSeek)
// --query '&region=ozarks&drive&lay=facing:S,road:across': the place it is played on (App.tsx lists the QA parameters)
const hc = args.includes('--hardcore'), wall = opt('--wall', 'log_palisade');   // --wall container_wall: the kind of the small ring
const fortress = args.includes('--fortress');   // --fortress: the 40-acre fortress ring (container wall, walkway, gate garage, towers) instead of the small palisade
const earlyS = Number(opt('--early', 0)), afterSecs = Number(opt('--after', 8)), quality = opt('--quality', null);
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite exited ' + c))); });
const browser = await chromium.launch(args.includes('--angle') ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
const log = [];
try {
  const page = await browser.newPage({ viewport: { width: Number(opt('--w', 1280)), height: Number(opt('--h', 800)) }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('crash', () => console.error('PAGE CRASH'));
  page.on('console', m => { if (m.type() === 'error') console.error('console.error:', m.text().slice(0, 200)); });
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.__manual = false; window.__q = []; window.__fakeNow = 0;
    window.requestAnimationFrame = cb => { if (!window.__manual) return real(cb); window.__q.push(cb); return window.__q.length; };
    window.__pump = ms => { window.__fakeNow += ms; const q = window.__q; window.__q = []; for (const cb of q) cb(window.__fakeNow); };
  });
  await page.goto(`http://localhost:${port}/?seed=7${opt('--query', '')}`);
  await page.waitForFunction(() => window.__cb, null, { timeout: 180000 });
  if (quality) await page.evaluate(q => window.__cb.store.getState().setQuality(q), quality);
  console.log('quality', await page.evaluate(() => window.__cb.store.getState().quality));
  const frames = async (k) => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  // --save FILE: a saved game with its raid prompt still open, played as it stands (nothing staged; --stance picks the answer)
  const saveFile = opt('--save', '');
  if (saveFile) {
    await page.evaluate(async txt => { const { importJson } = await import('/src/sim/save/migrations.ts'); window.__old = window.__cb.world; window.__cb.game.getState().load(importJson(txt)); }, readFileSync(saveFile, 'utf8'));
    await page.waitForFunction(() => window.__cb?.world?.camp && window.__cb.world !== window.__old, null, { timeout: 240000, polling: 500 });
    await page.evaluate(() => { if (!window.__cb.game.getState().cutscene) window.__cb.game.getState().advance(0.001); });
  }
  const info = saveFile ? await page.evaluate(() => { const s = window.__cb.game.getState(); return { day: s.game.clock.t, pending: s.game.gate.pending?.kind, cutscene: s.cutscene?.phase }; }) : await page.evaluate(async ([hour0, wantDay, find, stance, size, temper, kind, fortress, hc, wall, side]) => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    const { stageRaid } = await import('/src/sim/raidCutscene.ts');
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
    G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    for (const [k, dx, dz] of [['workshop', -5, -4], ['chicken_coop', 6, -4], ['barn', -6, 7], ['outhouse', 7, 6]]) { const q = cb.tool.findSpot(k, sp[0] + dx, sp[1] + dz, 0); if (q) G.getState().plan(k, q[0], q[1], 0); }
    const h = 10;
    if (fortress) { const m = await import('/src/store/worldStore.ts'); G.getState().fortifyRing(m.useWorldStore.getState().siteGeo ?? {}, { towers: 5, towerKind: 'watchtower_wood', passage: false, motorCourt: true, gate: true }); } else
    {
      // (the small ring has the gate the game cuts where the drive crosses it)
      const { autoRoadGates } = await import('/src/sim/roadGate.ts'), { useWorldStore } = await import('/src/store/worldStore.ts');
      if (side) {
        // --side (a corner lot: --query '...&lay=road:cornerR'): the second gate stands, the ring has a gate where that drive crosses it, and the crew is one that comes by the side road
        const { secondGateOptions, suggestedSide, surveyRound } = await import('/src/sim/secondGate.ts');
        G.setState(s => { const g = structuredClone(s.game), o = secondGateOptions(g), k = suggestedSide(o); if (k < 0) throw new Error('no second gate on this lot'); g.site.entrance2 = { x: o[k].x, avoid: surveyRound(g), due: null }; return { game: g }; });
      }
      const pts = [[sp[0] - h, sp[1] - h], [sp[0] + h, sp[1] - h], [sp[0] + h, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]];
      const { sideDriveOf } = await import('/src/sim/sideRoad.ts');
      G.getState().planRun(wall, pts, autoRoadGates(wall, pts, autoRoadGates(wall, pts, [], useWorldStore.getState().siteGeo?.drive).gates, side ? sideDriveOf(G.getState().game) ?? undefined : undefined).gates, 0);
    }
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; });
    const g = structuredClone(G.getState().game);
    const SUB = 0.25 / 24;
    const day = Math.floor(g.disaster.hitAt + 20);
    g.clock.t = Math.round((day - 0.25 + hour0 / 24) / SUB) * SUB; g.clock.ticks = Math.round(g.clock.t / SUB); g.clock.speed = 0;
    g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
    if (hc) g.disaster.difficulty = 'hardcore';   // --hardcore: the Hardcore rules (no drag to cover, harsher raids)
    g.stock.canned = 20; g.stock.meds = 3; g.stock.sandbags = 3; g.stock.dog = 1; g.armory.ammo['556'] = 2000;
    g.personState.forEach(p => { p.needs.dragged = 0; });   // (Standard drags a man out of his first fatal fight; the wake needs a death that stands)
    for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
    const { raidRoad } = await import('/src/sim/roadSide.ts');
    let raidId = 'e9'; if (side) for (let k = 0; k < 200 && raidRoad(g, raidId).id !== 'side'; k++) raidId = `e${k}`;
    const mk = d => ({ id: raidId, kind, day: d, title: 'An armed crew', dossier: ['They know what they want.'], size, armed: true, strength: 110, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'parley', 'defend', 'trade', 'flag_pay', 'flag_pass', 'flag_bluff', 'flag_shoot'], temper });
    let ed = wantDay; const seen = [];
    for (let d = 1; d < 600 && !ed; d++) {
      const t = structuredClone(g); t.gate.pending = mk(d);
      let st; try { st = stageRaid(t, stance); } catch { continue; }
      const last = st.battles[st.battles.length - 1];
      const any = (f) => st.battles.some(b => b.events.some(f));
      const res = last.events.find(e => e.kind === 'end')?.result;
      const ok = find === 'burial' ? !!st.drama && (res === 'repelled' || res === 'fled') && any(e => e.kind === 'grave' && e.stage === 'dig')
        : find === 'hostage' ? (res !== 'overrun' && any(e => e.kind === 'hostage' && e.t < 60))   // (a yard grab in the first minute; an overrun assault's house fight starts after 100 s)
        : find === 'flag' ? any(e => e.kind === 'flag')
        : find === 'fire' ? any(e => e.kind === 'fire')
        : find === 'fires' ? st.plan.scenes.some(sc => sc.kind === 'fires')   // (a night with a scene of fires at the road)
        : find === 'probe' ? st.plan.scenes[0].kind === 'probe'   // (the pair that tests the line comes first)
        : find === 'parley' ? any(e => e.kind === 'parley')
        : find === 'door' ? res === 'breached' && !st.report.entered && last.raid?.reached === 'house'   // (they came to the house and its door held)
        : find === 'inhouse' ? !!st.report.entered && any(e => e.kind === 'ram' && e.ok !== false)   // (a truck through the wall, and the crew in the house)
        : find === 'ram' ? any(e => e.kind === 'ram' && e.ok !== false)   // (the truck through the gate)
        : true;
      if (ok) { ed = d; seen.push({ d, res, scenes: st.plan.scenes.map(s => s.kind), drama: !!st.drama }); }
    }
    g.gate.pending = mk(ed);
    let dump = null;
    { const t = structuredClone(g); t.gate.pending = mk(ed); const st = stageRaid(t, stance); dump = { scenes: st.plan.scenes.map(sc => ({ k: sc.kind, wake: sc.wake, tail: sc.tail, len: sc.len })), grave: st.battles.flatMap((b, i) => b.events.filter(e => e.kind === 'grave' || (e.kind === 'tool' && e.what === 'shovel')).map(e => ({ b: i, t: e.t, k: e.kind, stage: e.stage, u: e.unit }))), total: st.plan.totalReal, reach: { result: st.staged.gate.battle?.result, reached: st.staged.gate.battle?.raid?.reached, entered: !!st.report.entered, fates: st.staged.gate.battle?.fates, loot: st.staged.gate.battle?.raid?.loot, text: st.report.text } }; }
    G.getState().load(g);
    return { day: ed, seen, dump };
  }, [hour0, wantDay, find, stance, size, temper, kind, fortress, hc, wall, args.includes('--side')]);
  console.log(JSON.stringify(info));
  await frames(10);
  const q0 = await page.evaluate(() => window.__cb.store.getState().quality);
  await page.evaluate(() => { window.__manual = true; });
  await page.waitForFunction(() => window.__q.length > 0, null, { polling: 100 });
  // the gate card with the picture behind it (prompt.jpg): the camera has settled on the crew at the road
  await page.evaluate(() => { const cb = window.__cb; window.__fakeNow = performance.now(); cb.qa.skipDraw = true; for (let i = 0; i < 45; i++) window.__pump(1000 / 12); cb.qa.skipDraw = false; window.__pump(16); window.__pump(16); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/prompt.jpg`, type: 'jpeg', quality: 85 });
  console.log('prompt', await page.evaluate(() => { const c = window.__cb.game.getState().cutscene, w = window.__cb.battle.battle?.waiting; return `${c?.narration} | trucks ${w?.trucks.length ?? '-'} men ${window.__cb.battle.battle?.units.length ?? 0}`; }));
  if (args.includes('--prompt-only')) { await browser.close(); vite.kill(); process.exit(0); }
  await page.evaluate(s => { window.__cb.game.getState().chooseStance(s); window.__cb.game.getState().watchRaid(); }, stance);
  await page.evaluate(() => { for (let i = 0; i < 3; i++) window.__pump(16); });
  console.log('phase', await page.evaluate(() => window.__cb.game.getState().cutscene?.phase));
  console.log('scenes', await page.evaluate(() => window.__cb.game.getState().cutscene?.plan?.scenes.map(sc => sc.kind).join(',')), 'totalReal', await page.evaluate(() => window.__cb.game.getState().cutscene?.plan?.totalReal));
  const seekList = (seekEv ?? '').split(';').filter(Boolean), perSeek = Number(opt('--per', 6));   // --seek-ev 'a;b;c' --per 6: several jumps in one launch (the start-up is minutes), `per` frames after each
  let seekIdx = 0, segN = 0;
  const doSeek = async (ev) => {
    const r = await page.evaluate(([sc, t, ev]) => {
      const c = window.__cb.game.getState().cutscene; let scene = sc === null ? 0 : Number(sc), at = t === null ? 0 : Number(t);
      const m = /^at=(\d+):(-?[\d.]+)$/.exec(ev ?? '');   // at=SCENE:SECONDS (negative: the lead-in from its start)
      if (m) { scene = Number(m[1]); at = Number(m[2]); ev = null; }
      if (ev) {
        const [k, stage, lead, nth] = ev.split(':'), L = Number(lead ?? 3);
        const hits = c.battles.map((b, i) => ({ i, e: b.events.filter(e => e.kind === k && (!stage || stage === 'any' || e.stage === stage || e.what === stage || e.role === stage)) })).filter(h => (sc === null || h.i === scene) && h.e.length);
        const hit = hits[0] && { i: hits[0].i, e: hits[0].e[Number(nth ?? 0)] ?? hits[0].e[0] };
        if (!hit) return { ok: false, why: 'no event ' + ev };
        scene = hit.i; at = Math.max(0, hit.e.t - L);
      }
      return { ok: window.__cb.player.qaSeek(scene, at), scene, at, ev, evs: c.battles[scene].events.filter(e => e.t >= at && e.t <= at + 14 && e.kind !== 'move' && e.kind !== 'shot').map(e => `${e.t}:${e.kind}${e.unit ? '/' + e.unit : ''}${e.by ? '<' + e.by : ''}${e.role ? '/' + e.role : ''}${e.stage ? '/' + e.stage : ''}${e.text ? ' ' + e.text.slice(0, 30) : ''}`) };
    }, [seekScene, seekT, ev ?? null]);
    console.log('seek', JSON.stringify(r));
    await page.evaluate(() => { window.__pump(16); window.__pump(16); });
  };
  if (seekScene !== null || seekT !== null || seekList.length) { await doSeek(seekList[0]); seekIdx = 1; }
  let n = 0, p = 0, tAfter = 0, offerHold = 0;
  const t0 = Date.now();
  if (!globalThis.__cdp) globalThis.__cdp = await page.context().newCDPSession(page);
  while (n < maxF) {
    const secs = p / FPS, grab = (secs >= fromS && p % every === 0) || (secs < earlyS && p % 36 === 0);
    const st = await page.evaluate(([q0, FPS, grab, hideRe, hideIdx]) => {
      const cb = window.__cb, gs = cb.game.getState();
      cb.qa.skipDraw = !grab;
      if (hideIdx && grab) { const g = cb.ws.scene.getObjectByName('battle-fx'); hideIdx.forEach(i => { if (g?.children[i]) g.children[i].visible = false; }); }
      if (hideRe && grab) { const re = new RegExp(hideRe); cb.ws.scene.traverse(o => { const mn = Array.isArray(o.material) ? o.material.map(m => m.name).join(',') : (o.material?.name || ''); if (re.test(o.name || '') || re.test(mn)) o.visible = false; }); }
      window.__pump(1000 / FPS);
      const w = cb.store.getState(); if (w.quality !== q0) w.setQuality(q0); w.setPerfNotice(null);
      const c = gs.cutscene;
      return { phase: c?.phase, offer: c?.offer ?? null };
    }, [q0, FPS, grab, hideRe, hideIdx]);
    p++;
    if (grab) {
      const meta = await page.evaluate(async ([scanOn, scanReg, rayAt, fxDump, evalExpr]) => {
        const { useCutsceneView } = await import('/src/store/cutsceneStore.ts');
        const v = useCutsceneView.getState().view, a = window.__cb.player.audit();
        let ev; if (evalExpr) { try { ev = await (0, eval)(evalExpr); } catch (e) { ev = String(e); } }
        return { ev, label: v?.sceneLabel, scene: v?.scene, seg: v?.seg, hour: v?.hour, caption: v?.caption, wake: v?.wake, inside: a?.inside, near: a?.nearest, shot: a?.kind, eye: a?.eye, look: a?.look, fx: fxDump ? (() => { const out = []; const g = window.__cb.ws.scene.getObjectByName('battle-fx'); out.push('CHILDREN ' + g.children.map((c, i) => `${i}:${c.type}${c.isInstancedMesh ? '/' + c.count + '/' + c.geometry.type : ''}${c.visible ? '' : '(hidden)'}`).join(' ')); g?.traverse(o => { if (o.type === 'Sprite' && o.visible) { const m = o.material, p = o.getWorldPosition(new window.__cb.THREE.Vector3()); out.push(`SPRITE color=${m.color.getHexString()} op=${(+m.opacity).toFixed(2)} blend=${m.blending} depthTest=${m.depthTest} scale=${o.scale.x.toFixed(2)} at ${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)}`); return; }
 if (o === g || !o.visible || o.type === 'Points' || o.isInstancedMesh && o.count === 0) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; const p = o.getWorldPosition(new window.__cb.THREE.Vector3()); const inst = o.isInstancedMesh ? ` inst=${o.count} geo=${o.geometry.type} ` + Array.from({ length: Math.min(o.geometry.type === "RingGeometry" ? 20 : 3, o.count) }, (_, i) => { const mm = new window.__cb.THREE.Matrix4(); o.getMatrixAt(i, mm); const c = new window.__cb.THREE.Color(); if (o.instanceColor) o.getColorAt(i, c); window.__cb.ws.camera.updateMatrixWorld(true); const pv = new window.__cb.THREE.Vector3(mm.elements[12], mm.elements[13], mm.elements[14]).project(window.__cb.ws.camera); return `[${mm.elements[12].toFixed(1)},${mm.elements[13].toFixed(2)},${mm.elements[14].toFixed(1)} s=${mm.elements[0].toFixed(2)} c=${c.getHexString()} px=${Math.round((pv.x + 1) * 640)},${Math.round((1 - pv.y) * 400)}]`; }).join('') : ''; out.push(`${o.type}${inst} ${o.name || '-'} < ${o.parent?.name || o.parent?.type} mat=${m?.type}:${m?.name || ''} color=${m?.color?.getHexString?.()} op=${m?.opacity} tr=${m?.transparent} at ${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)}`); }); return out.filter(x => !x.startsWith('SPRITE')).slice(0, 90); })() : undefined, ray: rayAt ? (() => { const cb = window.__cb, T = cb.THREE, rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2(rayAt[0], rayAt[1]), cb.ws.camera); return rc.intersectObjects(cb.ws.scene.children, true).filter(h => h.object.type !== 'Sprite' && h.object.type !== 'Points').slice(0, 14).map(h => { const m = Array.isArray(h.object.material) ? h.object.material[0] : h.object.material; return `${h.object.name || h.object.type} < ${h.object.parent?.name || h.object.parent?.type} | mat=${m?.name} color=${m?.color?.getHexString?.()} transp=${m?.transparent} op=${m?.opacity} d=${h.distance.toFixed(2)} at ${h.point.x.toFixed(2)},${h.point.y.toFixed(2)},${h.point.z.toFixed(2)}`; }); })() : undefined, scan: scanOn ? window.__cb.qa.lensScan(scanReg ? { maxDist: 14, limit: 400, minArea: 0.0002, region: scanReg } : { maxDist: 3, limit: 24, minArea: 0.0002 }).filter(h => !/Sprite/.test(h.kind || h.name)).slice(0, 40).map(h => `${h.name} | ${h.kind} d=${h.dist} area=${h.area} asp=${h.aspect} size=${h.size.join('x')}${h.eyeInside ? ' EYE-INSIDE' : ''}`) : undefined };
      }, [scanOn, scanReg, rayAt, fxDump, evalExpr]);
      await page.evaluate(() => new Promise(r => setTimeout(r, 30)));
      const shot = await globalThis.__cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
      writeFileSync(`${outDir}/f${String(n).padStart(5, '0')}.jpg`, Buffer.from(shot.data, 'base64'));
      log.push({ n, t: +secs.toFixed(1), phase: st.phase, ...meta });
      n++;
      if (n % 8 === 0) writeFileSync(`${outDir}/log.json`, JSON.stringify(log, null, 1));
      if (n % 20 === 0) console.log(`frame ${n} (${secs.toFixed(0)}s) ${meta.label} seg=${meta.seg}`);
    }
    if (seekList.length > 1 && seekIdx < seekList.length && n - segN >= perSeek) { segN = n; await doSeek(seekList[seekIdx++]); }
    if (st.offer != null) { offerHold++; if (offerHold >= 3 * FPS) { await page.evaluate(() => window.__cb.game.getState().midStance(null)); offerHold = 0; } } else offerHold = 0;
    if (st.phase === 'aftermath') { tAfter++; if (tAfter >= afterSecs * FPS) break; }
    else if (st.phase !== 'playing' && st.phase !== 'prompt') { console.log('phase', st.phase); if (++tAfter > 2 * FPS) break; }
  }
  writeFileSync(`${outDir}/log.json`, JSON.stringify(log, null, 1));
  console.log('done frames', n, 'secs', (p / FPS).toFixed(1), 'wall min', ((Date.now() - t0) / 60000).toFixed(1));
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
