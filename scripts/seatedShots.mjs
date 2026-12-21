// Seated people in a finished home (farmhouse kitchen table, log house hearth): the figure kit's BENCH pose at the building's own seats (userData.seats).
//   flock /tmp/cb.lock node scripts/seatedShots.mjs <outDir> [tag=after] [port=5993]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const out = process.argv[2] || '/tmp/claude-0/people8', tag = process.argv[3] || 'after', port = Number(process.argv[4] || 5993);
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(600000);
page.on('pageerror', e => console.error('PAGEERROR', e.message));
const frame = async (n = 2) => { for (let i = 0; i < n; i++) { await page.evaluate(() => window.__cb.qa.renderNow()); await page.waitForTimeout(150); } };
try {
  await page.goto(`http://localhost:${port}/?lowrender=0.9&looktier=medium&clean&seed=7`);
  await page.waitForFunction(() => window.__cb?.qa?.renderNow, null, { timeout: 300000 });
  await page.evaluate(() => { const { game, store } = window.__cb; game.getState().setSpeed(0); store.getState().setQuality('medium'); store.getState().setWeatherMode('clear'); store.getState().setTimeOfDay(17); store.getState().setBuildingView('cutaway'); });
  for (const [kind, views] of [['farmhouse', [['table', -0.2, 0.5, -0.1, -0.1, 0.1, -0.55], ['table-side', 0.62, 0.45, -0.45, -0.12, 0.1, -0.55], ['hearth', -0.9, 0.4, 0.4, -0.45, 0.1, -0.05]]], ['log_house', [['hearth', 0.0, 0.5, 0.2, -0.4, 0.1, -0.7], ['table', 0.8, 0.45, 0.5, 0.35, 0.1, 0.78]]]]) {
    const ok = await page.evaluate(async ([kind, tag]) => {
      const cb = window.__cb, G = cb.game, c = cb.world.camp;
      const K = await import('/src/engine/world/people/figureKit.ts'), R = await import('/src/engine/world/people/roleWear.ts');
      const g = structuredClone(G.getState().game); g.structures = [];
      G.setState({ game: g });
      let best = null;
      for (const r of [0, 1, 2, 3]) { const sp = cb.tool.findSpot(kind, c.x, c.z, r, 40); if (sp) { best = { sp, r }; break; } }
      if (!best) return false;
      const cur = structuredClone(G.getState().game);
      cur.structures.push({ id: 'q1', kind, x: best.sp[0], z: best.sp[1], rot: best.r, stage: 99, done: 0, supplied: true, finishedAt: 0, furnish: ['bed', 'table', 'kitchen', 'hearth'] });
      cur.utilities.lit = ['q1'];
      G.setState({ game: cur });
      return true;
    }, [kind, tag]);
    if (!ok) { console.error('NOSPOT', kind); continue; }
    await frame(4);
    await page.evaluate(async () => {
      const cb = window.__cb, W = cb.world, K = await import('/src/engine/world/people/figureKit.ts'), R = await import('/src/engine/world/people/roleWear.ts');
      const b = [...W._built.values()][0], seats = b.group.userData.seats ?? [];
      if (window.__sl) window.__sl.dispose();
      const layer = window.__sl = new K.FigureLayer(cb.ws.scene, 8, 'seated');
      const roles = [['adult', {}], ['adult', { female: true }], ['elder', { age: 70 }], ['teen', { age: 15, female: true }], ['child', { age: 8 }], ['adult', {}]];
      seats.slice(0, 6).forEach(([x, z, lx, lz], i) => {
        const p = W.localToWorld(b.placed.id, x, 0, z), q = W.localToWorld(b.placed.id, lx, 0, lz);
        const [r, o] = roles[i % roles.length];
        layer.setWear(i, R.wearForRole(500 + i * 37, r, { season: 'fall', climate: 'mild', ...o }));
        layer.setPose(i, { x: p.x, y: p.y, z: p.z, rot: Math.atan2(q.x - p.x, q.z - p.z), scale: r === 'child' ? 0.66 : r === 'teen' ? 0.92 : 1, pose: K.FIG_POSE.BENCH, phase: 0, amp: 0 });
      });
      layer.commit(Math.min(6, seats.length), true); layer.setTime(14.0);
      window.__sn = Math.min(6, seats.length);
    });
    for (const [name, ex, ey, ez, lx, ly, lz] of views) {
      await page.evaluate(([ex, ey, ez, lx, ly, lz]) => {
        const W = window.__cb.world, id = [...W._built.values()][0].placed.id;
        const e = W.localToWorld(id, ex, ey, ez), l = W.localToWorld(id, lx, ly, lz);
        window.__cb.qa.pose = { x: e.x, y: e.y, z: e.z, lx: l.x, ly: l.y, lz: l.z, fov: 62 };
      }, [ex, ey, ez, lx, ly, lz]);
      await frame(3);
      await page.screenshot({ path: `${out}/seated-${tag}-${kind}-${name}.png` });
      console.error('shot', kind, name);
    }
  }
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
