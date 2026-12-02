// Raid cutscene stills, deterministic and cheap (the movie script renders every frame; this renders only the beats).
//
// How: the page's rAF is replaced by a manual pump, so the cutscene advances exactly dt per pump with NOTHING drawn (?lowrender draws only on request).
// A scenario is staged on a seeded game (the day is scanned until the staged raid has the event the scenario needs), the player is run forward at
// 1/10 s per pump, and when the BATTLE clock reaches a beat (approach, wall hit, breach by ram or charge, house door kicked, arson, white flag,
// cover, grave dug, ...) one frame is drawn at full quality (qa.renderFull('high')) from three cameras:
//   dir    the director's own shot (what the player sees: this is the one audited for walls, trees, captions)
//   med    a pose framed on the action, ~2.4 units out (a person is 0.28 tall)
//   close  the same, ~0.9 units out
// The framed poses are picked among 16 candidates around the focus: not inside a box, lens clear, the most people in frame. Every frame gets an
// audit row (inside / nearest / ahead / raiderPx) in shots.json. OPEN the jpgs: the audit does not see everything.
//
//   flock /tmp/cb.lock node scripts/raidShots.mjs --out /tmp/claude-0/raidshots/after [--hours 13,2.25] [--only ram,charge,flag,fire,wake,repair,overrun,hold] [--port 5981]
//     --w/--h picture size (default 1100x620)   --dt pump step in seconds (default 0.1)   --frames dir,med,close (which cameras)
// Needs playwright (npm install --no-save playwright@1.63.0) or /opt/node22's.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5981)), outDir = resolve(opt('--out', '/tmp/claude-0/raidshots/run'));
const hours = opt('--hours', '13,2.25').split(',').map(Number), only = opt('--only', 'ram,charge,flag,fire,wake,repair,overrun,hold').split(',');
const DT = Number(opt('--dt', 0.1)), cams = opt('--frames', 'dir,med,close').split(',');
const W = Number(opt('--w', 1100)), H = Number(opt('--h', 620)), maxPumps = Number(opt('--maxpumps', 6000));
mkdirSync(outDir, { recursive: true });

// scenario: stance, crew, forced breach method, what the staged raid must contain (scanned over encounter days), the beats to shoot
const SCEN = {
  ram: { stance: 'defend', kind: 'gang', size: 12, temper: 'hard', method: 'ram', need: ['breach'], beats: ['approach', 'wallhit', 'ramin', 'ramin2', 'ram', 'house'] },
  // (the staged raid must really contain a charge: with the method only forced, the sim's own ram won and no charge beat existed)
  charge: { stance: 'defend', kind: 'gang', size: 12, temper: 'hard', sizes: [12, 9, 15, 7, 18], need: ['charge'], beats: ['wallhit', 'charge', 'chargeafter', 'house'] },
  flag: { stance: 'flag_pay', kind: 'gang', size: 8, temper: 'hard', need: ['flag'], beats: ['flag', 'approach'] },
  fire: { stance: 'defend', kind: 'gang', size: 10, temper: 'hard', need: ['fire'], beats: ['fire', 'wallhit'] },
  hold: { stance: 'defend', kind: 'looters', size: 6, temper: 'desperate', need: [], beats: ['approach', 'wallhit'] },
  // the family buries its dead and cleans up (needs a defender killed and the crew beaten: scanned over days; the grave/clean/repair events exist only then)
  wake: { stance: 'defend', kind: 'gang', size: 12, temper: 'hard', sizes: [12, 9, 15, 7, 18], need: ['grave', 'clean'], beats: ['grave', 'lower', 'fill', 'marker', 'clean'] },
  // planks across the breach after the fight (needs a drawn-wall breach and a family that held)
  repair: { stance: 'defend', kind: 'gang', size: 12, temper: 'hard', sizes: [12, 9, 15, 7, 18, 5], need: ['repair'], beats: ['repair'] },
  // the crew overruns the yard and takes the house: the kids hide (the hide events are planned live, in GameCanvas, when the line is broken), the door is kicked
  overrun: { stance: 'defend', kind: 'gang', size: 16, temper: 'savage', end: 'overrun', kids: true, single: true, sizes: [16, 14, 18, 12], need: [], beats: ['house', 'cover'] },
};

const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite exited ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
const index = [];

async function runOne(name, hour) {
  const sc = SCEN[name], tag = `${name}_${hour < 6 || hour > 19 ? 'night' : 'day'}`;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.__manual = false; window.__q = []; window.__fakeNow = 0;
    window.requestAnimationFrame = cb => { if (!window.__manual) return real(cb); window.__q.push(cb); return window.__q.length; };
    window.__pump = ms => { window.__fakeNow += ms; const q = window.__q; window.__q = []; for (const cb of q) cb(window.__fakeNow); };
  });
  try {
    await page.goto(`http://localhost:${port}/?seed=7&lowrender=1&looktier=high`);
    await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 600000 });
    lap(`${tag}: booted`);
    const staged = await page.evaluate(async ([sc, hour]) => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp;
      cb.qa.weather = true;
      const { stageRaid } = await import('/src/sim/raidCutscene.ts');
      const br = await import('/src/sim/breach.ts');
      br.breachOptions.force = sc.method ?? null;
      const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
      G.getState().plan('timber_cabin', sp[0], sp[1], 0);
      for (const [k, dx, dz] of [['workshop', -5, -4], ['chicken_coop', 6, -4], ['barn', -6, 7], ['outhouse', 7, 6]]) { const q = cb.tool.findSpot(k, sp[0] + dx, sp[1] + dz, 0); if (q) G.getState().plan(k, q[0], q[1], 0); }
      const h = 12;
      G.getState().planRun('log_palisade', [[sp[0] - h, sp[1] - h], [sp[0] + h, sp[1] - h], [sp[0] + h, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]], [], 0);
      G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; });
      const g = structuredClone(G.getState().game);
      const SUB = 0.25 / 24, day = Math.floor(g.disaster.hitAt + 20);
      g.clock.t = Math.round((day - 0.25 + hour / 24) / SUB) * SUB; g.clock.ticks = Math.round(g.clock.t / SUB); g.clock.speed = 0;
      g.disaster.tracks = { ...g.disaster.tracks, law: 0, stores: 0, deliveries: 0, banks: 0 };
      g.stock.canned = 20; g.stock.meds = 3; g.stock.sandbags = 3; g.stock.dog = 1; g.armory.ammo['556'] = 2000;
      for (const [i, p] of g.people.entries()) if (!p.kid || p.age >= 15) { g.armory.guns.push({ id: `g${i}`, model: 'sw_mp15', condition: 1, fired: 0, where: 'house', carrier: p.id }); g.armory.skill[p.id] = 5; }
      // a household with children (the hide beat needs them in the house): two are added when the staged family has none
      if (sc.kids && !g.people.some(p => p.kid)) for (const [i, nm] of ['Mia', 'Theo'].entries()) {
        const src = g.people.find(p => !p.kid), st = g.personState.find(x => x.id === src.id);
        g.people.push({ ...structuredClone(src), id: `kid${i}`, first: nm, age: 6 + i * 3, kid: true, job: undefined, partner: undefined, parents: [src.id] });
        g.personState.push({ ...structuredClone(st), id: `kid${i}`, target: null });
      }
      const mk = (d, size = sc.size) => ({ id: 'e9', kind: sc.kind, day: d, title: 'A crew at the gate', dossier: ['They know what they want.'], size, armed: true, strength: size * 12, wants: { canned: 8, fuel: 4 }, stances: ['hide', 'cover', 'parley', 'defend', 'trade'], temper: sc.temper });
      let ed = 0, why = '', edSize = sc.size;
      for (let d = 1; d < 300 && !ed; d++) for (const sz of sc.sizes ?? [sc.size]) {
        const t = structuredClone(g); t.gate.pending = mk(d, sz);
        let st; try { st = stageRaid(t, sc.stance); } catch (e) { why = String(e); continue; }
        const evs = st.battles.flatMap(b => b.events);
        const endR = st.battles.at(-1).events.at(-1)?.result;
        if (sc.need.every(k => evs.some(e => e.kind === k)) && (!sc.end || endR === sc.end) && (!sc.single || st.battles.length === 1)) { ed = d; edSize = sz; break; }
      }
      if (!ed) return { ed: 0, why };
      g.gate.pending = mk(ed, edSize);
      G.getState().load(g);
      return { ed, size: edSize, adults: g.people.filter(p => !p.kid).length, kids: g.people.filter(p => p.kid).length };
    }, [sc, hour]);
    lap(`${tag}: staged ${JSON.stringify(staged)}`);
    if (!staged.ed) { index.push({ tag, error: 'no day with the needed events', staged }); return; }
    await page.evaluate(() => { window.__manual = true; });
    await page.waitForFunction(() => window.__cb.qa.frames > 3, null, { polling: 100 }).catch(() => {});
    await page.waitForFunction(() => window.__q.length > 0, null, { polling: 100 });
    await page.evaluate(([stance]) => { const gs = window.__cb.game.getState(); gs.chooseStance(stance); gs.watchRaid(); window.__fakeNow = performance.now(); window.__pump(16); window.__pump(16); }, [sc.stance]);
    // the poses are forced through the player (the camera operator still runs underneath, so the director's state and the audit stay honest)
    await page.evaluate(() => {
      const cb = window.__cb, orig = cb.player.update.bind(cb.player); window.__force = null;
      cb.player.update = dt => { const r = orig(dt); const f = window.__force; return r && f ? { ...r, eye: f.eye, look: f.look, fov: f.fov } : r; };
    });
    const want = new Set(sc.beats), done = new Set(), shots = [];
    let pumps = 0, bKey = null, targets = [], aft = 0;
    while (pumps < maxPumps && done.size < want.size) {
      const st = await page.evaluate(async ([DT, want, done, camsWanted]) => {
        const cb = window.__cb, gs = cb.game.getState();
        window.__pump(DT * 1000);
        const c = gs.cutscene, b = cb.battle;
        if (cb.game.getState().cutscene?.offer != null) cb.game.getState().midStance(null);
        if (!b?.playing) return { phase: cb.game.getState().cutscene?.phase ?? 'none', bt: null };
        const bat = b.battle, ev = bat.events, acts = b.actors(), byId = new Map(acts.map(a => [a.id, a]));
        const key = bat.id ?? (bat.duration + ':' + ev.length);
        const first = k => ev.find(e => e.kind === k), by = (k, f) => ev.find(e => e.kind === k && (!f || f(e)));
        const T = [];
        const raiders = () => acts.filter(a => a.side === 'raider' && !a.dead && !a.gone);
        const cen = l => l.length ? { x: l.reduce((s, a) => s + a.x, 0) / l.length, z: l.reduce((s, a) => s + a.z, 0) / l.length } : null;
        const at = (e, dt, f) => T.push({ name: e.name, t: e.t + dt, f });
        const say = by('say', e => e.ctx === 'approach');
        T.push({ name: 'approach', t: Math.min(say?.t ?? 1.5, 4) + 0.6, f: () => cen(raiders()) });
        const shot = by('shot', e => e.from?.startsWith?.('r_') !== false && e.hit && byId.get(e.to)?.side === 'home') ?? by('shot');
        if (shot) T.push({ name: 'wallhit', t: shot.t + 0.4, f: () => { const u = byId.get(shot.to); const r = byId.get(shot.from); return u && r ? { x: (u.x + r.x) / 2, z: (u.z + r.z) / 2 } : u ? { x: u.x, z: u.z } : null; } });
        const ram = by('ram'); if (ram) T.push({ name: 'ram', t: ram.t + Math.max(0, ram.secs - 0.3), f: () => ({ x: ram.x, z: ram.z }) });
        const ch = by('charge'); if (ch) { T.push({ name: 'charge', t: ch.t + Math.max(0, ch.fuse) + 0.1, f: () => ({ x: ch.x, z: ch.z }) }); T.push({ name: 'chargeafter', t: ch.t + Math.max(0, ch.fuse) + 1.8, f: () => ({ x: ch.x, z: ch.z }) }); }
        const ramIn = by('ram'); if (ramIn) for (const [nm, u] of [['ramin', 0.5], ['ramin2', 0.72]]) T.push({ name: nm, t: ramIn.t + ramIn.secs * u, f: () => { const k = 1 - u * u; return { x: ramIn.x + (ramIn.fromX - ramIn.x) * k, z: ramIn.z + (ramIn.fromZ - ramIn.z) * k }; } });
        const hd = by('house_door', e => e.action === 'kick' || e.action === 'charge'); if (hd) T.push({ name: 'house', t: hd.t + 0.5, f: () => ({ x: hd.x, z: hd.z }) });
        const fire = first('fire'); if (fire) T.push({ name: 'fire', t: fire.t + 2.5, f: () => ({ x: fire.x, z: fire.z }) });
        const fl = first('flag'); if (fl) T.push({ name: 'flag', t: fl.t + 0.8, f: () => { const u = byId.get(fl.unit); return u ? { x: u.x, z: u.z } : null; } });
        const hide = first('hide'); if (hide) T.push({ name: 'cover', t: hide.t + 1.8, f: () => { const u = byId.get(hide.unit); return u ? { x: u.x, z: u.z } : { x: hide.x, z: hide.z }; } });
        const gr = by('grave', e => e.stage === 'dig') ?? first('grave'); if (gr) T.push({ name: 'grave', t: gr.t + 2, f: () => ({ x: gr.x, z: gr.z }) });
        const gl = by('grave', e => e.stage === 'lower'); if (gl) T.push({ name: 'lower', t: gl.t + 0.9, f: () => ({ x: gl.x, z: gl.z }) });
        const gf = by('grave', e => e.stage === 'fill'); if (gf) T.push({ name: 'fill', t: gf.t + 3.5, f: () => ({ x: gf.x, z: gf.z }) });
        if (gf) T.push({ name: 'marker', t: gf.t + gf.secs + 3.5, f: () => ({ x: gf.x, z: gf.z }) });
        const rp = first('repair'); if (rp) T.push({ name: 'repair', t: rp.t + 2.5, f: () => ({ x: rp.x, z: rp.z }) });
        const cl = first('clean'); if (cl) T.push({ name: 'clean', t: cl.t + 1, f: () => ({ x: cl.x, z: cl.z }) });
        // the next beat due (earliest time already reached that is wanted and not shot yet)
        const due = T.filter(x => want.includes(x.name) && !done.includes(x.name) && b.time >= x.t).sort((a, c2) => a.t - c2.t)[0];
        const sceneView = (await import('/src/store/cutsceneStore.ts')).useCutsceneView.getState().view;
        if (!due) return { phase: c?.phase, bt: +b.time.toFixed(1), key, scene: sceneView?.scene, pending: T.filter(x => want.includes(x.name) && !done.includes(x.name)).map(x => x.name + '@' + x.t.toFixed(0)) };
        const f = due.f();
        if (!f) return { phase: c?.phase, bt: +b.time.toFixed(1), key, skip: due.name };
        return { phase: c?.phase, bt: +b.time.toFixed(1), key, scene: sceneView?.scene, due: due.name, focus: f };
      }, [DT, [...want], [...done], cams]);
      pumps++;
      if (st.phase === 'aftermath') { if (++aft > 200) break; }
      if (st.skip) { done.add(st.skip); continue; }
      if (!st.due) continue;
      done.add(st.due);
      // the director's own shot first, then the framed ones; each is one full-quality draw
      for (const cam of cams) {
        const info = await page.evaluate(async ([cam, focus, name]) => {
          const cb = window.__cb, g = cb.world.groundAt;
          const dm = await import('/src/game/battle/director.ts');
          const boxes = cb.player.obstacleBoxes, acts = cb.battle.actors();
          const fy = g(focus.x, focus.z) + (name === 'fire' ? 0.5 : name === 'cover' ? 0.12 : 0.22), look = { x: focus.x, y: fy, z: focus.z };
          window.__force = null;
          // the hidden children are inside the house: the cutaway view takes the roof off, and the poses look down into it from above the walls
          const ws = (await import('/src/store/worldStore.ts')).useWorldStore;
          if (name === 'cover') { window.__bv ??= ws.getState().buildingView; ws.getState().setBuildingView('cutaway'); } else if (window.__bv) { ws.getState().setBuildingView(window.__bv); window.__bv = null; }
          if (cam !== 'dir') {
            const hid = name === 'cover';
            const r = hid ? (cam === 'close' ? 0.8 : 1.5) : cam === 'close' ? 0.95 : 2.4, hgt = hid ? (cam === 'close' ? 1.0 : 1.5) : cam === 'close' ? 0.28 : 0.75;
            let best = null;
            for (let i = 0; i < 24; i++) for (const k of [1, 0.75, 1.3, 1.7, 2.2]) {
              const a = i / 24 * Math.PI * 2, rr = r * k;
              const eye = { x: focus.x + Math.cos(a) * rr, y: g(focus.x + Math.cos(a) * rr, focus.z + Math.sin(a) * rr) + hgt, z: focus.z + Math.sin(a) * rr };
              const au = dm.auditPose(eye, look, 50, boxes, acts, g);
              const nearBrush = boxes.some(b => b.kind === 'brush' && eye.x > b.x0 - 0.7 && eye.x < b.x1 + 0.7 && eye.z > b.z0 - 0.7 && eye.z < b.z1 + 0.7);
              // (a pose against a wall or looking into one shows one flat texture: rejected hard, whatever it frames; the close pose's old soft penalties let one through)
              const score = (nearBrush ? -30 : 0) + (au.inside ? -300 : 0) + (au.ahead < rr * 0.7 ? -60 : 0) + au.visible * 2 + au.inPicture + (au.cover > 0.3 ? -80 : 0) + (au.wall > 0.3 ? -80 : 0) + (au.nearest < 0.22 ? -60 : 0);
              if (!best || score > best.score) best = { score, eye, au };
            }
            if (best.score < -40) { window.__force = null; return { rejected: Math.round(best.score) }; }   // (every candidate looks into a wall or stands in one: no frame, never a flat texture)
            window.__force = { eye: best.eye, look, fov: 50, score: Math.round(best.score) };
          }
          const draw = cb.qa.renderFull('high'); window.__pump(1); await draw;
          const a = cb.player.audit();
          const poseNow = window.__force ? { eye: window.__force.eye, look: window.__force.look } : a ? { eye: a.eye, look: a.look } : null;
          const au = poseNow ? dm.auditPose(poseNow.eye, poseNow.look, window.__force?.fov ?? 55, boxes, acts, g) : null;
          const view = (await import('/src/store/cutsceneStore.ts')).useCutsceneView.getState().view;
          const pr = cb.battle.props, fm = pr._flameMesh, mm = new (fm?.matrix.constructor ?? Object)(); let fpos = null; if (fm && fm.count) { fm.getMatrixAt(0, mm); fpos = [mm.elements[12], mm.elements[13], mm.elements[14], fm.count, fm.parent ? 1 : 0]; }
          const inv = cb.battle.battle?.invasion, ramE = cb.battle.battle?.events.find(x => x.kind === 'ram'), tr = cb.battle.invasion?._run?.group?.position;
          const kinds = {}; for (const x of cb.battle.battle?.events ?? []) kinds[x.kind] = (kinds[x.kind] ?? 0) + 1;
          return { dbg: { kinds, civ: (cb.battle.battle?.units ?? []).filter(u => u.civilian).length, units: (cb.battle.battle?.units ?? []).filter(u => u.side === 'home').map(u => u.id + ':' + (u.personId ?? '')).join(','), run: inv?.breach?.run, from: inv?.breach?.from, at: inv?.breach?.at, ram: ramE && [ramE.t, ramE.secs, ramE.fromX, ramE.fromZ, ramE.x, ramE.z], truck: tr && [tr.x, tr.z], eye: poseNow?.eye, look: poseNow?.look, bt: cb.battle.time }, poseScore: window.__force?.score ?? null, flames: fpos, fires: pr._fires?.map(f => [f.x, f.z, f.age]), kind: a?.kind, audit: au, caption: view?.caption ?? null, hour: view?.hour ?? null, scene: view?.scene ?? null };
        }, [cam, st.focus, st.due]);
        if (info.rejected !== undefined) { lap(`${tag}_${st.due}_${cam}: REJECTED (best pose scores ${info.rejected}), no frame`); shots.push({ file: null, beat: st.due, cam, rejected: info.rejected }); continue; }
        await page.evaluate(() => new Promise(r => setTimeout(r, 120)));
        const file = `${tag}_${st.due}_${cam}.jpg`;
        await page.screenshot({ path: `${outDir}/${file}`, type: 'jpeg', quality: 88 });
        shots.push({ file, beat: st.due, cam, bt: st.bt, ...info });
        lap(`${file} bt=${st.bt} kind=${info.kind} inside=${info.audit?.inside} ahead=${info.audit?.ahead}`);
      }
      await page.evaluate(async () => { window.__force = null; if (window.__bv) { (await import('/src/store/worldStore.ts')).useWorldStore.getState().setBuildingView(window.__bv); window.__bv = null; } });
    }
    lap(`${tag}: ${pumps} pumps, shot ${[...done].join(',')} of ${[...want].join(',')}`);
    index.push({ tag, staged, pumps, done: [...done], missing: [...want].filter(x => !done.has(x)), shots });
  } catch (e) { console.error(`${tag} failed:`, e.message); index.push({ tag, error: e.message }); }
  finally { await page.close().catch(() => {}); writeFileSync(`${outDir}/shots.json`, JSON.stringify(index, null, 1)); }
}

try {
  for (const name of only) if (SCEN[name]) for (const h of hours) await runOne(name, h);
} finally { writeFileSync(`${outDir}/shots.json`, JSON.stringify(index, null, 1)); await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
