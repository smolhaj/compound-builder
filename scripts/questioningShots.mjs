// The questioning of a prisoner as a 3D scene (sim/questioningScene.ts, game/battle/QuestionCam.ts): frames of the scene, deterministic (manual rAF pump).
//   flock /tmp/cb.lock node scripts/questioningShots.mjs --hour 11 --approach kind|harsh [--q who_sent|stash|next_crew] [--barn 1] [--hud 1] [--every 12] [--out DIR] [--w 1280 --h 800] [--quality medium]
//   --hud 1 asks through the real Hud buttons (right drawer, Outside) and keeps the Hud in the frame; without it the question goes through the store and the Hud is hidden (?clean)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 6411)), hour0 = Number(opt('--hour', 11)), approach = opt('--approach', 'kind'), q = opt('--q', 'who_sent'), barn = opt('--barn', '1') === '1', hud = opt('--hud', '0') === '1';
const every = Number(opt('--every', 12)), outDir = resolve(opt('--out', '/tmp/claude-0/quest13/x')), FPS = Number(opt('--fps', 10)), seedQ = opt('--seed', '7');
mkdirSync(outDir, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite exited ' + c))); });
const browser = await chromium.launch();
const log = [];
try {
  const page = await browser.newPage({ viewport: { width: Number(opt('--w', 1280)), height: Number(opt('--h', 800)) }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(600000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  page.on('console', m => { if (/questioning|failed/i.test(m.text())) console.log('console:', m.text()); });
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.__manual = false; window.__q = []; window.__fakeNow = 0;
    window.requestAnimationFrame = cb => { if (!window.__manual) return real(cb); window.__q.push(cb); return window.__q.length; };
    window.__pump = ms => { window.__fakeNow += ms; const q = window.__q; window.__q = []; for (const cb of q) cb(window.__fakeNow); };
  });
  await page.goto(`http://localhost:${port}/?seed=${seedQ}`);
  await page.waitForFunction(() => window.__cb, null, { timeout: 180000 });
  const qual = opt('--quality', 'medium');
  await page.evaluate(v => window.__cb.store.getState().setQuality(v), qual);
  const frames = async k => { const f0 = await page.evaluate(() => window.__cb.qa.frames); await page.waitForFunction(x => window.__cb.qa.frames >= x, f0 + k, { polling: 200 }); };
  const info = await page.evaluate(async ([hour0, barn]) => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp;
    const sp = cb.tool.findSpot('timber_cabin', c.x, c.z, 0);
    G.getState().plan('timber_cabin', sp[0], sp[1], 0);
    if (barn) { const bs = cb.tool.findSpot('barn', c.x + 9, c.z + 3, 0); G.getState().plan('barn', bs[0], bs[1], 0); }
    const h = 9;
    G.getState().planRun('log_palisade', [[sp[0] - h, sp[1] - h], [sp[0] + h, sp[1] - h], [sp[0] + h, sp[1] + h], [sp[0] - h, sp[1] + h], [sp[0] - h, sp[1] - h]], [], 0);
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 5; st.done = 0; st.finishedAt = 0; } for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; });
    const g = structuredClone(G.getState().game);
    const SUB = 0.25 / 24, day = Math.floor(g.disaster.hitAt + 20);
    g.clock.t = Math.round((day - 0.25 + hour0 / 24) / SUB) * SUB; g.clock.ticks = Math.round(g.clock.t / SUB); g.clock.speed = 0;
    g.gate.prisoners = [{ id: 'p1', name: 'Dale Reyes', since: Math.floor(g.clock.t) - 2, sev: 20, talked: false, trust: 30, asked: [] }]; g.gate.humanity = 60;
    G.getState().load(g);
    return { structures: g.structures.map(s => s.kind), people: g.people.length };
  }, [hour0, barn]);
  console.log(JSON.stringify(info));
  await frames(12);
  await page.waitForTimeout(2500);
  const QN = { next_crew: 'Who is coming next?', who_sent: 'Who sent you?', stash: 'Where is the loot?' }[q];
  if (hud) {
    await page.evaluate(async () => { const { useDrawerStore } = await import('/src/store/drawerStore.ts'); useDrawerStore.getState().setPage('outside', 'security'); window.__cb.game.getState().focusHud?.({ right: 'outside' }); });
    await page.getByRole('button', { name: QN }).waitFor();
    if (approach === 'harsh') await page.getByRole('checkbox').check();
  }
  await page.evaluate(() => { window.__manual = true; });
  await page.waitForFunction(() => window.__q.length > 0, null, { polling: 100 });
  await page.evaluate(() => { window.__fakeNow = performance.now(); window.__pump(16); window.__pump(16); });
  if (hud) { await page.getByRole('button', { name: QN }).click(); }
  else await page.evaluate(async ([q, approach]) => {
    const { useQuestionStore } = await import('/src/store/questionStore.ts');
    const { interrogationScene } = await import('/src/sim/aftermathScenes.ts');
    const lines = window.__cb.game.getState().askPrisoner('p1', q, approach);
    const result = { ok: !lines.some(l => /said nothing|nothing more|no such|already/.test(l)), lines };
    useQuestionStore.getState().stage({ id: 'p1', name: 'Dale Reyes', question: q, approach, result, seed: 2 });
  }, [q, approach]);
  let n = 0, shots = 0, started = false, idle = 0;
  const cdp = await page.context().newCDPSession(page);
  while (n < 4000) {
    const st = await page.evaluate(async (FPS) => {
      window.__pump(1000 / FPS);
      const { useBattleStore } = await import('/src/store/battleStore.ts');
      const bs = useBattleStore.getState(), cb = window.__cb;
      return { on: !!bs.battle, t: bs.t, line: bs.lines.slice(-1)[0]?.text ?? '', kind: cb.qcam?.kind, night: cb.ws.nightFactor };
    }, FPS);
    if (st.on) started = true;
    if (started && !st.on) { if (++idle > 4) break; } else idle = 0;
    if (!started && n > 200) { console.log('scene never started'); break; }
    if (st.on && n % every === 0) {
      await page.evaluate(() => new Promise(r => setTimeout(r, 30)));
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      const name = `f${String(shots).padStart(3, '0')}`;
      writeFileSync(`${outDir}/${name}.jpg`, Buffer.from(shot.data, 'base64'));
      const a = await page.evaluate(() => window.__cb.qcam?.kind);
      const who = await page.evaluate(() => window.__cb.battle.actors().map(u => ({ id: u.id, x: +u.x.toFixed(3), z: +u.z.toFixed(3) })));
      let minGap = 9; for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) minGap = Math.min(minGap, Math.hypot(who[i].x - who[j].x, who[i].z - who[j].z));
      log.push({ shot: name, minGap: +minGap.toFixed(3), who, t: +st.t.toFixed(2), kind: st.kind ?? a, line: st.line, night: +st.night.toFixed(2) });
      shots++;
    }
    n++;
  }
  writeFileSync(`${outDir}/log.json`, JSON.stringify(log, null, 1));
  console.log('done frames', n, 'shots', shots);
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
