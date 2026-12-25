// Walkway tubes between same-tier dome pairs (earthen, arcology) and an earthen tunnel portal: aerial, outside eye with a person, inside the tube, day and night.
//   flock /tmp/cb.lock node scripts/domeTierLinkShots.mjs <outDir> [port=5995]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const out = process.argv[2], port = Number(process.argv[3] || 5995);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&clean&lowrender=0.9&region=mountain_west&acres=40&relief=0&lotseed=8`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(() => window.__cb.store.getState().setQuality?.('high', true));
  const frames = async (n = 1) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(250); };
  const shot = async name => { await frames(2); await page.evaluate(() => window.__cb.qa.renderFull('high')); await page.screenshot({ path: `${out}/${name}.png` }); lap(name); };
  const gd = (x, z) => page.evaluate(([x, z]) => window.__cb.world.groundAt(x, z), [x, z]);
  const poseRaw = (e, l, fov = 60) => page.evaluate(([e, l, fov]) => { window.__cb.qa.pose = { x: e[0], y: e[1], z: e[2], lx: l[0], ly: l[1], lz: l[2], fov }; }, [e, l, fov]);
  const tod = t => page.evaluate(t => window.__cb.store.getState().setTimeOfDay(t), t);
  const info = await page.evaluate(async () => {
    const cb = window.__cb, G = cb.game, c = cb.world.camp; G.getState().setSpeed(0);
    G.setState(s => ({ game: { ...s.game, money: 900_000_000 } }));
    const put = (kind, x, z, r = 4) => { const sp = cb.tool.findSpot(kind, x, z, 0, r); window.__putlog = (window.__putlog ?? []).concat([[kind, x, z, sp]]); if (!sp) return null; G.getState().plan(kind, sp[0], sp[1], 0); return { id: G.getState().game.structures.at(-1).id, x: sp[0], z: sp[1], kind }; };
    const out = {};
    const L = await import('/src/sim/dome/links.ts');
    const finish = () => G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; } g.utilities.lit = ['x']; return { game: g }; });
    const ring = (n, rad) => Array.from({ length: n }, (_, k) => [c.x + Math.cos(k * 2 * Math.PI / n) * rad, c.z + Math.sin(k * 2 * Math.PI / n) * rad]);
    const pair = (kind, gap, what) => {
      for (const rad of [22, 32, 42, 52]) for (const [ax, az] of ring(10, rad)) {
        const n0 = G.getState().game.structures.length;
        const a = put(kind, ax, az, 3); if (!a) continue;
        const b = put(kind, a.x + gap, a.z, 3);
        if (!b) { G.setState(s => ({ game: { ...structuredClone(s.game), structures: s.game.structures.slice(0, n0) } })); continue; }
        finish();
        const why = L.linkProblem(structuredClone(G.getState().game), a.id, b.id, what);
        if (!why) return [a, b];
        G.setState(s => ({ game: { ...structuredClone(s.game), structures: s.game.structures.slice(0, n0) } }));
      }
      return [null, null];
    };
    [out.e1, out.e2] = pair('dome_earthen_3', 7.5, 'walkway');
    [out.e3, out.e4] = pair('dome_earthen_3', 7.5, 'tunnel');
    [out.a1, out.a2] = pair('dome_arcology_24', 15, 'walkway');
    G.setState(s => { const g = structuredClone(s.game); for (const st of g.structures) { st.stage = 99; st.done = 0; st.finishedAt = 0; st.supplied = true; } g.utilities.lit = ['x']; return { game: g }; });
    cb.store.getState().setHudHidden?.(true);
    return out;
  });
  lap(JSON.stringify(info));
  const order = (a, b, kind) => page.evaluate(async ([a, b, kind]) => { const m = await import('/src/sim/dome/links.ts'), G = window.__cb.game; let why = null; G.setState(s => { const g = structuredClone(s.game); why = m.orderLink(g, a, b, kind); return { game: g }; }); return why; }, [a, b, kind]);
  const finishAll = () => page.evaluate(() => { window.__cb.game.setState(s => { const g = structuredClone(s.game); for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; } return { game: g }; }); });
  const geom = (a, b) => page.evaluate(([a, b]) => { const g = window.__cb.game.getState().game, l = g.domeLinks.find(x => (x.ends[0].id === a && x.ends[1].id === b) || (x.ends[0].id === b && x.ends[1].id === a)); return l ? { kind: l.kind, a: [l.ends[0].x, l.ends[0].z], b: [l.ends[1].x, l.ends[1].z] } : null; }, [a, b]);
  const fr = g => { const d = [g.b[0] - g.a[0], g.b[1] - g.a[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L]; return { u, s: [-u[1], u[0]], m: [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2], L }; };
  await page.evaluate(() => { const s = window.__cb.store.getState(); s.setSeasonMode?.('summer'); s.setWeatherMode('clear'); });
  const res = {};
  res.ee = info.e1 && info.e2 ? await order(info.e1.id, info.e2.id, 'walkway') : 'missing'; lap('earthen walkway: ' + res.ee);
  if (info.e3 && info.e4) { res.et = await order(info.e3.id, info.e4.id, 'tunnel'); lap('earthen tunnel: ' + res.et); }
  if (info.a1 && info.a2) { res.aa = await order(info.a1.id, info.a2.id, 'walkway'); lap('arcology walkway: ' + res.aa); }
  await finishAll(); await frames(4);
  const person = (x, z, dy) => page.evaluate(async ([x, z, dy]) => { const m = await import('/src/game/HomesteadWorld.ts'); window.__cb.ws.scene.add(m.scaleFigure(x, z, window.__cb.world.groundAt(x, z) + dy)); }, [x, z, dy]);
  const DECK = 0.085;
  for (const [tag, A, B, big] of [['earthen', info.e1, info.e2, false], ['arcology', info.a1, info.a2, true]]) {
    if (!A || !B || (tag === 'earthen' ? res.ee : res.aa)) { lap('skip ' + tag + ' ' + (tag === 'earthen' ? res.ee : res.aa)); continue; }
    const g = await geom(A.id, B.id); if (!g) continue; const F = fr(g), gm = await gd(F.m[0], F.m[1]);
    for (const [dn, t] of [['day', 14], ['night', 22.5]]) {
      await tod(t);
      const up = big ? 26 : 14;
      await poseRaw([F.m[0] + F.s[0] * 2, gm + up * 0.45, F.m[1] + F.s[1] * up], [F.m[0], gm + 0.5, F.m[1]], 55); await shot(`${tag}-${dn}-aerial`);
      await poseRaw([F.m[0] - F.s[0] * 3.4 - F.u[0] * 1.2, gm + 0.4, F.m[1] - F.s[1] * 3.4 - F.u[1] * 1.2], [F.m[0] + F.u[0] * 0.4, gm + 0.35, F.m[1] + F.u[1] * 0.4], 62); await shot(`${tag}-${dn}-eye-outside`);
      await poseRaw([F.m[0] - F.u[0] * 1.8, gm + DECK + 0.24, F.m[1] - F.u[1] * 1.8], [F.m[0] + F.u[0] * 6, gm + DECK + 0.2, F.m[1] + F.u[1] * 6], 66); await shot(`${tag}-${dn}-inside-tube`);
    }
    await tod(14);
    await person(F.m[0] - F.s[0] * 1.5, F.m[1] - F.s[1] * 1.5, 0);
    await person(F.m[0] + F.u[0] * 1.2, F.m[1] + F.u[1] * 1.2, DECK);
    await poseRaw([F.m[0] - F.s[0] * 3.0 - F.u[0] * 1.5, gm + 0.35, F.m[1] - F.s[1] * 3.0 - F.u[1] * 1.5], [F.m[0], gm + 0.3, F.m[1]], 58); await shot(`${tag}-day-eye-person`);
  }
  if (info.e3 && info.e4 && res.et === null) {
    const g = await geom(info.e3.id, info.e4.id);
    if (g) {
      const F = fr(g);
      const pt = (p, k) => [p[0] + F.u[0] * k, p[1] + F.u[1] * k];
      for (const [nm, p, k] of [['portal-a', g.a, -1], ['portal-b', g.b, 1]]) {
        const gy = await gd(p[0], p[1]);
        for (const [dn, t] of [['day', 14], ['night', 22.5]]) { await tod(t);
          await poseRaw([p[0] + F.s[0] * 3 + F.u[0] * k * -3.5, gy + 0.55, p[1] + F.s[1] * 3 + F.u[1] * k * -3.5], [p[0], gy + 0.1, p[1]], 55); await shot(`tunnel-${nm}-${dn}`); }
      }
    }
  }
  console.error(JSON.stringify(res));
} finally { await browser.close(); vite.kill(); }
